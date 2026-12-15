import { prisma, Prisma, type Article, type Role } from '../../lib/prisma.ts';
import { badRequest, forbidden, notFound } from '../../lib/errors.ts';
import { hasRole } from '../../middleware/auth.ts';
import { makeExcerpt, processArticleContent } from '../../lib/content.ts';
import { toSlug, uniqueSlug } from '../../lib/slug.ts';
import { articleCardSelect, toCard } from './article.select.ts';

export interface Actor {
  id: string;
  role: Role;
  emailVerified: boolean;
}

export const isOwner = (article: Pick<Article, 'authorId'>, actor: Actor) => article.authorId === actor.id;
export const isStaff = (actor: Actor) => hasRole(actor.role, 'EDITOR');

export async function getArticleOr404(id: string) {
  const article = await prisma.article.findUnique({ where: { id } });
  if (!article) throw notFound('Article not found');
  return article;
}

export function assertCanEdit(article: Article, actor: Actor) {
  if (!isOwner(article, actor) && !isStaff(actor)) throw forbidden('You can only edit your own articles');
  if (article.status === 'ARCHIVED') throw badRequest('Restore this article before editing it');
}

const slugTaken = (excludeId?: string) => async (slug: string) =>
  Boolean(await prisma.article.findFirst({ where: { slug, NOT: excludeId ? { id: excludeId } : undefined }, select: { id: true } }));

export const makeArticleSlug = (title: string, excludeId?: string) => uniqueSlug(title || 'untitled', slugTaken(excludeId));

/** Upserts tags by name and returns their ids. */
export async function resolveTags(names: string[]) {
  // De-duplicate by slug, so "React", "react" and "#react" are one tag.
  const bySlug = new Map<string, string>();
  for (const raw of names) {
    const name = raw.trim().replace(/^#/, '').slice(0, 30);
    const slug = toSlug(name);
    if (name && slug !== 'untitled' && !bySlug.has(slug)) bySlug.set(slug, name);
  }
  const ids: string[] = [];
  for (const [slug, name] of [...bySlug].slice(0, 5)) {
    const tag = await prisma.tag.upsert({ where: { slug }, create: { name, slug }, update: {}, select: { id: true } });
    ids.push(tag.id);
  }
  return ids;
}

export interface ArticleInput {
  title?: string;
  content?: unknown;
  contentHtml?: string;
  excerpt?: string | null;
  categoryId?: string | null;
  tags?: string[];
  slug?: string;
  metaTitle?: string | null;
  metaDescription?: string | null;
  canonicalUrl?: string | null;
  scheduledAt?: string | null;
}

/** Translate validated input into Prisma data, computing sanitized HTML, text, counts and slug. */
export async function buildArticleData(input: ArticleInput, existing?: Article) {
  const data: Prisma.ArticleUncheckedUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.content !== undefined) data.content = (input.content ?? Prisma.JsonNull) as Prisma.InputJsonValue;
  if (input.contentHtml !== undefined) Object.assign(data, processArticleContent(input.contentHtml));
  if (input.excerpt !== undefined) data.excerpt = input.excerpt || null;
  if (input.categoryId !== undefined) {
    if (input.categoryId && !(await prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true } }))) {
      throw badRequest('Unknown category');
    }
    data.categoryId = input.categoryId || null;
  }
  if (input.metaTitle !== undefined) data.metaTitle = input.metaTitle || null;
  if (input.metaDescription !== undefined) data.metaDescription = input.metaDescription || null;
  if (input.canonicalUrl !== undefined) data.canonicalUrl = input.canonicalUrl || null;
  if (input.scheduledAt !== undefined) data.scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;

  if (input.slug !== undefined && input.slug) {
    data.slug = await uniqueSlug(input.slug, slugTaken(existing?.id));
  } else if (!existing || (existing.status === 'DRAFT' && input.title && existing.slug.startsWith('untitled'))) {
    // Drafts that started untitled get a real slug as soon as they have a title.
    data.slug = await makeArticleSlug(input.title ?? existing?.title ?? 'untitled', existing?.id);
  }
  return data;
}

/** Snapshot the current state as a new revision (skipped if nothing changed since the last one). */
export async function snapshotRevision(articleId: string, actorId: string) {
  const article = await prisma.article.findUniqueOrThrow({ where: { id: articleId } });
  const last = await prisma.articleRevision.findFirst({ where: { articleId }, orderBy: { version: 'desc' } });
  if (last && last.title === article.title && last.contentHtml === article.contentHtml && last.excerpt === article.excerpt) return last;
  return prisma.articleRevision.create({
    data: {
      articleId,
      version: (last?.version ?? 0) + 1,
      title: article.title,
      excerpt: article.excerpt,
      content: (article.content ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      contentHtml: article.contentHtml,
      createdById: actorId,
    },
  });
}

/** Checks an article is complete enough to be published. */
export function assertPublishable(article: Article) {
  const problems: string[] = [];
  if (!article.title.trim() || article.title === 'Untitled') problems.push('Add a title');
  if (article.wordCount < 20) problems.push('Write at least 20 words');
  if (problems.length) throw badRequest(problems.join('. '), problems);
}

/** Fill the excerpt from the body when the author left it empty. */
export const ensureExcerpt = (article: Article) => article.excerpt || makeExcerpt(article.contentText, 200) || null;

// ───────── Reading-side queries ─────────

export async function listPublished(opts: {
  page: number;
  limit: number;
  category?: string;
  tag?: string;
  author?: string;
  sort: 'latest' | 'popular' | 'trending';
}) {
  const where: Prisma.ArticleWhereInput = {
    status: 'PUBLISHED',
    ...(opts.category && { category: { slug: opts.category } }),
    ...(opts.tag && { tags: { some: { tag: { slug: opts.tag } } } }),
    ...(opts.author && { author: { username: opts.author } }),
  };
  const skip = (opts.page - 1) * opts.limit;

  if (opts.sort === 'trending') {
    const total = await prisma.article.count({ where });
    const ids = await trendingIds(opts.limit, skip, where);
    const rows = await prisma.article.findMany({ where: { id: { in: ids } }, select: articleCardSelect });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return { total, items: ids.map((id) => byId.get(id)).filter(Boolean).map((r) => toCard(r!)) };
  }

  const orderBy: Prisma.ArticleOrderByWithRelationInput[] =
    opts.sort === 'popular' ? [{ viewCount: 'desc' }, { likeCount: 'desc' }] : [{ publishedAt: 'desc' }];
  const [total, items] = await Promise.all([
    prisma.article.count({ where }),
    prisma.article.findMany({ where, orderBy, skip, take: opts.limit, select: articleCardSelect }),
  ]);
  return { total, items: items.map(toCard) };
}

/**
 * Trending = engagement in the last 7 days: views + 3×likes + 4×comments + 2×bookmarks,
 * decayed by age so a fresh article can outrank an old favourite.
 */
export async function trendingIds(limit: number, offset = 0, where?: Prisma.ArticleWhereInput) {
  const scope = where ? (await prisma.article.findMany({ where, select: { id: true } })).map((a) => a.id) : null;
  if (scope && scope.length === 0) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    WITH recent AS (
      SELECT a.id, a."publishedAt",
        (SELECT COUNT(*) FROM "ArticleView" v WHERE v."articleId" = a.id AND v."createdAt" > now() - interval '7 days') AS views,
        (SELECT COUNT(*) FROM "ArticleLike" l WHERE l."articleId" = a.id AND l."createdAt" > now() - interval '7 days') AS likes,
        (SELECT COUNT(*) FROM "Comment" c WHERE c."articleId" = a.id AND c."createdAt" > now() - interval '7 days' AND c.status = 'VISIBLE') AS comments,
        (SELECT COUNT(*) FROM "Bookmark" b WHERE b."articleId" = a.id AND b."createdAt" > now() - interval '7 days') AS bookmarks
      FROM "Article" a
      WHERE a.status = 'PUBLISHED' ${scope ? Prisma.sql`AND a.id IN (${Prisma.join(scope)})` : Prisma.empty}
    )
    SELECT id FROM recent
    ORDER BY (views + 3 * likes + 4 * comments + 2 * bookmarks + 1)
             / power(EXTRACT(EPOCH FROM (now() - COALESCE("publishedAt", now()))) / 3600 + 2, 0.8) DESC,
             "publishedAt" DESC
    LIMIT ${limit} OFFSET ${offset}`;
  return rows.map((r) => r.id);
}

export async function cardsByIds(ids: string[]) {
  if (!ids.length) return [];
  const rows = await prisma.article.findMany({ where: { id: { in: ids }, status: 'PUBLISHED' }, select: articleCardSelect });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter(Boolean).map((r) => toCard(r!));
}

/** Articles sharing tags (weighted ×2) or the category with the given one. */
export async function relatedArticles(articleId: string, limit = 4) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT a.id
    FROM "Article" a
    JOIN "Article" src ON src.id = ${articleId}
    LEFT JOIN "ArticleTag" at ON at."articleId" = a.id
      AND at."tagId" IN (SELECT "tagId" FROM "ArticleTag" WHERE "articleId" = ${articleId})
    WHERE a.status = 'PUBLISHED' AND a.id <> ${articleId}
    GROUP BY a.id, a."categoryId", src."categoryId", a."publishedAt", a."viewCount"
    HAVING COUNT(at."tagId") > 0 OR a."categoryId" = src."categoryId"
    ORDER BY COUNT(at."tagId") * 2 + CASE WHEN a."categoryId" = src."categoryId" THEN 1 ELSE 0 END DESC,
             a."viewCount" DESC, a."publishedAt" DESC
    LIMIT ${limit}`;
  let ids = rows.map((r) => r.id);
  if (ids.length < limit) {
    // Top up with popular articles so the section is never empty on a small site.
    const extra = await prisma.article.findMany({
      where: { status: 'PUBLISHED', id: { notIn: [articleId, ...ids] } },
      orderBy: { viewCount: 'desc' },
      take: limit - ids.length,
      select: { id: true },
    });
    ids = [...ids, ...extra.map((e) => e.id)];
  }
  return cardsByIds(ids);
}

/** Personal picks: followed authors and categories/tags of liked or bookmarked articles. */
export async function recommendedFor(userId: string | undefined, limit = 6) {
  if (userId) {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      WITH interests AS (
        SELECT a."categoryId" FROM "Article" a
        WHERE a.id IN (SELECT "articleId" FROM "ArticleLike" WHERE "userId" = ${userId}
                       UNION SELECT "articleId" FROM "Bookmark" WHERE "userId" = ${userId})
      ), followed AS (
        SELECT "followingId" FROM "Follow" WHERE "followerId" = ${userId}
      )
      SELECT a.id FROM "Article" a
      WHERE a.status = 'PUBLISHED' AND a."authorId" <> ${userId}
        AND (a."authorId" IN (SELECT "followingId" FROM followed)
             OR a."categoryId" IN (SELECT "categoryId" FROM interests WHERE "categoryId" IS NOT NULL))
        AND a.id NOT IN (SELECT "articleId" FROM "ArticleLike" WHERE "userId" = ${userId})
      ORDER BY (a."authorId" IN (SELECT "followingId" FROM followed))::int DESC, a."publishedAt" DESC
      LIMIT ${limit}`;
    if (rows.length >= 3) return cardsByIds(rows.map((r) => r.id));
  }
  // Fallback: best liked articles of the last 60 days.
  const items = await prisma.article.findMany({
    where: { status: 'PUBLISHED', publishedAt: { gte: new Date(Date.now() - 60 * 86_400_000) }, ...(userId && { authorId: { not: userId } }) },
    orderBy: [{ likeCount: 'desc' }, { viewCount: 'desc' }],
    take: limit,
    select: articleCardSelect,
  });
  if (items.length >= 3) return items.map(toCard);
  const any = await prisma.article.findMany({ where: { status: 'PUBLISHED' }, orderBy: { likeCount: 'desc' }, take: limit, select: articleCardSelect });
  return any.map(toCard);
}
