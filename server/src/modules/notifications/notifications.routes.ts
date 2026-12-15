import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { paginationSchema, pageMeta } from '../../lib/pagination.ts';

const router = Router();
router.use(authenticate);

const listQuery = paginationSchema.extend({ unread: z.enum(['true', 'false']).optional() });

router.get(
  '/',
  validate({ query: listQuery }),
  ah(async (req, res) => {
    const q = parsedQuery(req, listQuery);
    const where = { userId: req.user!.id, ...(q.unread === 'true' && { readAt: null }) };
    const [total, unread, items] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }),
      prisma.notification.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        include: {
          actor: { select: { id: true, name: true, username: true, profile: { select: { avatarUrl: true } } } },
          article: { select: { id: true, slug: true, title: true } },
        },
      }),
    ]);
    res.json({ items, unread, meta: pageMeta(total, q.page, q.limit) });
  }),
);

router.get('/unread-count', ah(async (req, res) => {
  res.json({ unread: await prisma.notification.count({ where: { userId: req.user!.id, readAt: null } }) });
}));

router.post('/read-all', ah(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ unread: 0 });
}));

router.post('/:id/read', ah(async (req, res) => {
  await prisma.notification.updateMany({ where: { id: String(req.params.id), userId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
  res.json({ ok: true });
}));

router.delete('/:id', ah(async (req, res) => {
  await prisma.notification.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } });
  res.status(204).end();
}));

export default router;
