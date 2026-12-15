import { Router } from 'express';
import { z } from 'zod';
import { prisma, Prisma } from '../../lib/prisma.ts';
import { authenticate, optionalAuth } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { pageMeta } from '../../lib/pagination.ts';
import { cardsByIds } from '../articles/articles.service.ts';

const router = Router();

const searchQuery = z.object({
  q: z.string().trim().max(120).default(''),
  category: z.string().max(80).optional(),
  author: z.string().max(40).optional(),
  tag: z.string().max(80).optional(),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  minRead: z.coerce.number().int().min(0).max(120).optional(),
  maxRead: z.coerce.number().int().min(0).max(240).optional(),
  sort: z.enum(['relevance', 'newest', 'oldest', 'popular', 'liked']).default('relevance'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/**
 * Full-text search over the weighted tsvector (title > excerpt > body), plus matches on
 * author name/username, category and tag names. All filters are applied in SQL.
 */
router.get(
  '/',
  optionalAuth,
  validate({ query: searchQuery }),
  ah(async (req, res) => {
    const q = parsedQuery(req, searchQuery);
    const term = q.q;
    const like = `%${term.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    const conditions: Prisma.Sql[] = [Prisma.sql`a.status = 'PUBLISHED'`];

    if (term) {
      conditions.push(Prisma.sql`(
        a."searchVector" @@ websearch_to_tsquery('english', ${term})
        OR a.title ILIKE ${like}
        OR u.name ILIKE ${like} OR u.username ILIKE ${like}
        OR c.name ILIKE ${like}
        OR EXISTS (SELECT 1 FROM "ArticleTag" at2 JOIN "Tag" t2 ON t2.id = at2."tagId" WHERE at2."articleId" = a.id AND t2.name ILIKE ${like})
      )`);
    }
    if (q.category) conditions.push(Prisma.sql`c.slug = ${q.category}`);
    if (q.author) conditions.push(Prisma.sql`u.username = ${q.author}`);
    if (q.tag) conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM "ArticleTag" at3 JOIN "Tag" t3 ON t3.id = at3."tagId" WHERE at3."articleId" = a.id AND t3.slug = ${q.tag})`);
    if (q.from) conditions.push(Prisma.sql`a."publishedAt" >= ${new Date(q.from)}`);
    if (q.to) conditions.push(Prisma.sql`a."publishedAt" < ${new Date(new Date(q.to).getTime() + 86_400_000)}`);
    if (q.minRead !== undefined) conditions.push(Prisma.sql`a."readingTime" >= ${q.minRead}`);
    if (q.maxRead !== undefined) conditions.push(Prisma.sql`a."readingTime" <= ${q.maxRead}`);

    const where = Prisma.join(conditions, ' AND ');
    const rank = term
      ? Prisma.sql`ts_rank(a."searchVector", websearch_to_tsquery('english', ${term})) + CASE WHEN a.title ILIKE ${like} THEN 0.5 ELSE 0 END`
      : Prisma.sql`0`;
    const order = {
      relevance: term ? Prisma.sql`rank DESC, a."publishedAt" DESC` : Prisma.sql`a."publishedAt" DESC`,
      newest: Prisma.sql`a."publishedAt" DESC`,
      oldest: Prisma.sql`a."publishedAt" ASC`,
      popular: Prisma.sql`a."viewCount" DESC, a."publishedAt" DESC`,
      liked: Prisma.sql`a."likeCount" DESC, a."publishedAt" DESC`,
    }[q.sort];

    const base = Prisma.sql`FROM "Article" a JOIN "User" u ON u.id = a."authorId" LEFT JOIN "Category" c ON c.id = a."categoryId" WHERE ${where}`;
    const [countRows, idRows] = await Promise.all([
      prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count ${base}`,
      prisma.$queryRaw<{ id: string }[]>`SELECT a.id, ${rank} AS rank ${base} ORDER BY ${order} LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    ]);
    const total = Number(countRows[0]?.count ?? 0);

    if (req.user && term.length >= 2 && q.page === 1) {
      // Keep a short, de-duplicated history per user.
      await prisma.searchHistory.deleteMany({ where: { userId: req.user.id, query: { equals: term, mode: 'insensitive' } } });
      await prisma.searchHistory.create({ data: { userId: req.user.id, query: term } });
      const stale = await prisma.searchHistory.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, skip: 20, select: { id: true } });
      if (stale.length) await prisma.searchHistory.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
    }

    res.json({ items: await cardsByIds(idRows.map((r) => r.id)), meta: pageMeta(total, q.page, q.limit) });
  }),
);

/** Type-ahead suggestions across articles, writers, categories and tags. */
router.get(
  '/suggest',
  validate({ query: z.object({ q: z.string().trim().min(1).max(60) }) }),
  ah(async (req, res) => {
    const term = String(req.query.q);
    const contains = { contains: term, mode: 'insensitive' as const };
    const [articles, authors, categories, tags] = await Promise.all([
      prisma.article.findMany({ where: { status: 'PUBLISHED', title: contains }, orderBy: { viewCount: 'desc' }, take: 5, select: { id: true, title: true, slug: true } }),
      prisma.user.findMany({ where: { isSuspended: false, articles: { some: { status: 'PUBLISHED' } }, OR: [{ name: contains }, { username: contains }] }, take: 3, select: { id: true, name: true, username: true, profile: { select: { avatarUrl: true } } } }),
      prisma.category.findMany({ where: { name: contains }, take: 3, select: { id: true, name: true, slug: true } }),
      prisma.tag.findMany({ where: { name: contains }, take: 4, select: { id: true, name: true, slug: true } }),
    ]);
    res.json({ articles, authors, categories, tags });
  }),
);

router.get(
  '/history',
  authenticate,
  ah(async (req, res) => {
    const items = await prisma.searchHistory.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 10, select: { id: true, query: true, createdAt: true } });
    res.json({ items });
  }),
);

router.delete(
  '/history',
  authenticate,
  ah(async (req, res) => {
    await prisma.searchHistory.deleteMany({ where: { userId: req.user!.id } });
    res.status(204).end();
  }),
);

router.delete(
  '/history/:id',
  authenticate,
  ah(async (req, res) => {
    await prisma.searchHistory.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } });
    res.status(204).end();
  }),
);

export default router;
