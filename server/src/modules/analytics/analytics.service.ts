import { prisma, Prisma } from '../../lib/prisma.ts';

export interface Scope {
  /** Restrict to one author's articles (author dashboard). Omit for platform-wide. */
  authorId?: string;
  articleId?: string;
  start: Date;
  end: Date;
}

const articleFilter = (s: Scope, alias = 'a') => {
  const parts: Prisma.Sql[] = [];
  if (s.authorId) parts.push(Prisma.sql`${Prisma.raw(`${alias}."authorId"`)} = ${s.authorId}`);
  if (s.articleId) parts.push(Prisma.sql`${Prisma.raw(`${alias}.id`)} = ${s.articleId}`);
  return parts.length ? Prisma.sql`AND ${Prisma.join(parts, ' AND ')}` : Prisma.empty;
};

const n = (v: unknown) => Number(v ?? 0);

/**
 * Every number here comes from the event tables (views, likes, comments, bookmarks) filtered
 * to the date range, so ranges are exact rather than derived from all-time counters.
 */
export async function computeAnalytics(s: Scope) {
  const f = articleFilter(s);
  const [totals] = await prisma.$queryRaw<Record<string, bigint>[]>`
    SELECT
      (SELECT COUNT(*) FROM "ArticleView" v JOIN "Article" a ON a.id = v."articleId" WHERE v."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}) AS views,
      (SELECT COUNT(DISTINCT COALESCE(v."userId", v."visitorHash")) FROM "ArticleView" v JOIN "Article" a ON a.id = v."articleId" WHERE v."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}) AS "uniqueReaders",
      (SELECT COUNT(*) FROM "ArticleLike" l JOIN "Article" a ON a.id = l."articleId" WHERE l."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}) AS likes,
      (SELECT COUNT(*) FROM "Comment" c JOIN "Article" a ON a.id = c."articleId" WHERE c.status = 'VISIBLE' AND c."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}) AS comments,
      (SELECT COUNT(*) FROM "Bookmark" b JOIN "Article" a ON a.id = b."articleId" WHERE b."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}) AS bookmarks`;

  const views = n(totals.views);
  const likes = n(totals.likes);
  const comments = n(totals.comments);
  const bookmarks = n(totals.bookmarks);

  const series = await prisma.$queryRaw<{ day: Date; views: bigint; readers: bigint; likes: bigint; comments: bigint }[]>`
    WITH days AS (SELECT generate_series(date_trunc('day', ${s.start}::timestamp), date_trunc('day', ${s.end}::timestamp), interval '1 day') AS day),
    v AS (SELECT date_trunc('day', v."createdAt") AS day, COUNT(*) AS views, COUNT(DISTINCT COALESCE(v."userId", v."visitorHash")) AS readers
          FROM "ArticleView" v JOIN "Article" a ON a.id = v."articleId" WHERE v."createdAt" BETWEEN ${s.start} AND ${s.end} ${f} GROUP BY 1),
    l AS (SELECT date_trunc('day', l."createdAt") AS day, COUNT(*) AS likes
          FROM "ArticleLike" l JOIN "Article" a ON a.id = l."articleId" WHERE l."createdAt" BETWEEN ${s.start} AND ${s.end} ${f} GROUP BY 1),
    c AS (SELECT date_trunc('day', c."createdAt") AS day, COUNT(*) AS comments
          FROM "Comment" c JOIN "Article" a ON a.id = c."articleId" WHERE c.status = 'VISIBLE' AND c."createdAt" BETWEEN ${s.start} AND ${s.end} ${f} GROUP BY 1)
    SELECT days.day, COALESCE(v.views, 0) AS views, COALESCE(v.readers, 0) AS readers, COALESCE(l.likes, 0) AS likes, COALESCE(c.comments, 0) AS comments
    FROM days LEFT JOIN v ON v.day = days.day LEFT JOIN l ON l.day = days.day LEFT JOIN c ON c.day = days.day
    ORDER BY days.day`;

  const topArticles = await prisma.$queryRaw<{ id: string; title: string; slug: string; views: bigint; likes: bigint; comments: bigint }[]>`
    SELECT a.id, a.title, a.slug,
      (SELECT COUNT(*) FROM "ArticleView" v WHERE v."articleId" = a.id AND v."createdAt" BETWEEN ${s.start} AND ${s.end}) AS views,
      (SELECT COUNT(*) FROM "ArticleLike" l WHERE l."articleId" = a.id AND l."createdAt" BETWEEN ${s.start} AND ${s.end}) AS likes,
      (SELECT COUNT(*) FROM "Comment" c WHERE c."articleId" = a.id AND c.status = 'VISIBLE' AND c."createdAt" BETWEEN ${s.start} AND ${s.end}) AS comments
    FROM "Article" a WHERE a.status = 'PUBLISHED' ${f}
    ORDER BY views DESC, likes DESC LIMIT 10`;

  const referrers = await prisma.$queryRaw<{ source: string; views: bigint }[]>`
    SELECT COALESCE(v.referrer, 'Direct') AS source, COUNT(*) AS views
    FROM "ArticleView" v JOIN "Article" a ON a.id = v."articleId"
    WHERE v."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}
    GROUP BY 1 ORDER BY 2 DESC LIMIT 8`;

  const devices = await prisma.$queryRaw<{ device: string; views: bigint }[]>`
    SELECT v.device::text AS device, COUNT(*) AS views
    FROM "ArticleView" v JOIN "Article" a ON a.id = v."articleId"
    WHERE v."createdAt" BETWEEN ${s.start} AND ${s.end} ${f}
    GROUP BY 1 ORDER BY 2 DESC`;

  return {
    range: { start: s.start, end: s.end },
    totals: {
      views,
      uniqueReaders: n(totals.uniqueReaders),
      likes,
      comments,
      bookmarks,
      /** (likes + comments + bookmarks) per 100 views, in the period. */
      engagementRate: views ? Math.round(((likes + comments + bookmarks) / views) * 1000) / 10 : 0,
    },
    series: series.map((r) => ({ date: r.day.toISOString().slice(0, 10), views: n(r.views), readers: n(r.readers), likes: n(r.likes), comments: n(r.comments) })),
    topArticles: topArticles.map((a) => ({ ...a, views: n(a.views), likes: n(a.likes), comments: n(a.comments) })),
    referrers: referrers.map((r) => ({ source: r.source, views: n(r.views) })),
    devices: devices.map((d) => ({ device: d.device, views: n(d.views) })),
  };
}

/** All-time headline figures for an author's dashboard. */
export async function authorOverview(authorId: string) {
  const [byStatus, sums, followers, recentComments, recentLikes, recentFollows] = await Promise.all([
    prisma.article.groupBy({ by: ['status'], where: { authorId }, _count: true }),
    prisma.article.aggregate({ where: { authorId }, _sum: { viewCount: true, likeCount: true, commentCount: true, bookmarkCount: true } }),
    prisma.follow.count({ where: { followingId: authorId } }),
    prisma.comment.findMany({ where: { article: { authorId }, status: 'VISIBLE', authorId: { not: authorId } }, orderBy: { createdAt: 'desc' }, take: 6, select: { id: true, content: true, createdAt: true, author: { select: { name: true, username: true } }, article: { select: { title: true, slug: true } } } }),
    prisma.articleLike.findMany({ where: { article: { authorId } }, orderBy: { createdAt: 'desc' }, take: 6, select: { createdAt: true, user: { select: { name: true, username: true } }, article: { select: { title: true, slug: true } } } }),
    prisma.follow.findMany({ where: { followingId: authorId }, orderBy: { createdAt: 'desc' }, take: 6, select: { createdAt: true, follower: { select: { name: true, username: true } } } }),
  ]);
  const counts = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));
  const activity = [
    ...recentComments.map((c) => ({ type: 'comment' as const, at: c.createdAt, actor: c.author, article: c.article, text: c.content.slice(0, 140) })),
    ...recentLikes.map((l) => ({ type: 'like' as const, at: l.createdAt, actor: l.user, article: l.article })),
    ...recentFollows.map((f) => ({ type: 'follow' as const, at: f.createdAt, actor: f.follower })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 10);

  return {
    published: counts.PUBLISHED ?? 0,
    drafts: counts.DRAFT ?? 0,
    pending: counts.PENDING_REVIEW ?? 0,
    scheduled: counts.SCHEDULED ?? 0,
    rejected: counts.REJECTED ?? 0,
    archived: counts.ARCHIVED ?? 0,
    views: sums._sum.viewCount ?? 0,
    likes: sums._sum.likeCount ?? 0,
    comments: sums._sum.commentCount ?? 0,
    bookmarks: sums._sum.bookmarkCount ?? 0,
    followers,
    activity,
  };
}
