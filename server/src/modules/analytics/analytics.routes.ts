import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, hasRole } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { badRequest, forbidden } from '../../lib/errors.ts';
import { resolveRange } from '../../lib/analytics.ts';
import { prisma } from '../../lib/prisma.ts';
import { authorOverview, computeAnalytics } from './analytics.service.ts';

const router = Router();
router.use(authenticate);

const rangeQuery = z.object({
  range: z.enum(['today', '7d', '30d', '90d', 'custom']).default('30d'),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  articleId: z.string().max(40).optional(),
});

function range(q: z.infer<typeof rangeQuery>) {
  try {
    const r = resolveRange(q.range, q.from, q.to);
    if (r.end.getTime() - r.start.getTime() > 366 * 86_400_000) throw new Error('INVALID_RANGE');
    return r;
  } catch {
    throw badRequest('Choose a valid date range (up to one year)');
  }
}

router.get('/author/overview', requireRole('AUTHOR'), ah(async (req, res) => {
  res.json(await authorOverview(req.user!.id));
}));

router.get('/author', requireRole('AUTHOR'), validate({ query: rangeQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, rangeQuery);
  if (q.articleId) {
    const a = await prisma.article.findUnique({ where: { id: q.articleId }, select: { authorId: true } });
    if (!a || (a.authorId !== req.user!.id && !hasRole(req.user!.role, 'EDITOR'))) throw forbidden();
  }
  res.json(await computeAnalytics({ authorId: q.articleId ? undefined : req.user!.id, articleId: q.articleId, ...range(q) }));
}));

router.get('/platform', requireRole('EDITOR'), validate({ query: rangeQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, rangeQuery);
  const r = range(q);
  const [analytics, signups] = await Promise.all([
    computeAnalytics({ articleId: q.articleId, ...r }),
    prisma.$queryRaw<{ day: Date; count: bigint }[]>`
      SELECT d.day, COUNT(u.id) AS count
      FROM generate_series(date_trunc('day', ${r.start}::timestamp), date_trunc('day', ${r.end}::timestamp), interval '1 day') d(day)
      LEFT JOIN "User" u ON date_trunc('day', u."createdAt") = d.day
      GROUP BY d.day ORDER BY d.day`,
  ]);
  res.json({ ...analytics, signups: signups.map((s) => ({ date: s.day.toISOString().slice(0, 10), count: Number(s.count) })) });
}));

export default router;
