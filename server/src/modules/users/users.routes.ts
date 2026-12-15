import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate, optionalAuth } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { serializeUser } from '../auth/auth.service.ts';
import { notify } from '../../lib/notify.ts';
import { paginationSchema, paginate, pageMeta } from '../../lib/pagination.ts';
import { articleCardSelect, authorSelect, toCard } from '../articles/article.select.ts';
import { imageUpload } from '../../middleware/upload.ts';
import { uploadLimiter, writeLimiter } from '../../middleware/rateLimit.ts';
import { deleteImage, storeImage } from '../../lib/storage.ts';
import { audit } from '../../lib/audit.ts';

const router = Router();

const optionalUrl = z
  .string()
  .trim()
  .max(200)
  .url('Enter a full URL starting with https://')
  .refine((u) => /^https?:\/\//.test(u), 'Only http(s) links are allowed')
  .or(z.literal(''))
  .optional()
  .transform((v) => (v ? v : null));

const handle = z
  .string()
  .trim()
  .max(40)
  .regex(/^[A-Za-z0-9_.-]*$/, 'Use just the handle, without @ or a URL')
  .optional()
  .transform((v) => (v ? v : null));

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, 'Username: 3–20 letters, numbers or underscores')
    .optional(),
  bio: z.string().trim().max(500).optional().transform((v) => (v ? v : null)),
  website: optionalUrl,
  location: z.string().trim().max(80).optional().transform((v) => (v ? v : null)),
  twitter: handle,
  github: handle,
  emailNotifications: z.boolean().optional(),
});

router.patch(
  '/me',
  authenticate,
  validate({ body: profileSchema }),
  ah(async (req, res) => {
    const { name, username, ...profile } = req.body as z.infer<typeof profileSchema>;
    if (username) {
      const taken = await prisma.user.findFirst({ where: { username, NOT: { id: req.user!.id } }, select: { id: true } });
      if (taken) throw conflict('That username is taken');
    }
    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        name,
        username,
        profile: { upsert: { create: profile, update: profile } },
      },
      include: { profile: true },
    });
    res.json({ user: serializeUser(user) });
  }),
);

router.post(
  '/me/avatar',
  authenticate,
  uploadLimiter,
  imageUpload,
  ah(async (req, res) => {
    if (!req.file) throw badRequest('Choose an image to upload');
    const stored = await storeImage(req.file.buffer, 'avatars');
    const existing = await prisma.userProfile.findUnique({ where: { userId: req.user!.id } });
    await deleteImage(existing?.avatarPublicId);
    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        profile: {
          upsert: {
            create: { avatarUrl: stored.url, avatarPublicId: stored.publicId },
            update: { avatarUrl: stored.url, avatarPublicId: stored.publicId },
          },
        },
      },
      include: { profile: true },
    });
    res.json({ user: serializeUser(user) });
  }),
);

/** Self-service upgrade from reader to author ("Start writing"). */
router.post(
  '/me/become-author',
  authenticate,
  ah(async (req, res) => {
    if (req.user!.role !== 'READER') throw badRequest('You can already write');
    const user = await prisma.user.update({ where: { id: req.user!.id }, data: { role: 'AUTHOR' }, include: { profile: true } });
    await audit(req, 'user.become_author', 'User', user.id);
    res.json({ user: serializeUser(user) });
  }),
);

router.get(
  '/me/bookmarks',
  authenticate,
  validate({ query: paginationSchema }),
  ah(async (req, res) => {
    const { page, limit } = parsedQuery(req, paginationSchema);
    const where = { userId: req.user!.id, article: { status: 'PUBLISHED' as const } };
    const [total, rows] = await Promise.all([
      prisma.bookmark.count({ where }),
      prisma.bookmark.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...paginate({ page, limit }),
        select: { createdAt: true, article: { select: articleCardSelect } },
      }),
    ]);
    res.json({ items: rows.map((r) => ({ ...toCard(r.article), bookmarkedAt: r.createdAt })), meta: pageMeta(total, page, limit) });
  }),
);

router.get(
  '/me/followers',
  authenticate,
  validate({ query: paginationSchema }),
  ah(async (req, res) => {
    const { page, limit } = parsedQuery(req, paginationSchema);
    const where = { followingId: req.user!.id };
    const [total, rows] = await Promise.all([
      prisma.follow.count({ where }),
      prisma.follow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...paginate({ page, limit }),
        select: { createdAt: true, follower: { select: authorSelect } },
      }),
    ]);
    const ids = rows.map((r) => r.follower.id);
    const followingBack = new Set(
      (await prisma.follow.findMany({ where: { followerId: req.user!.id, followingId: { in: ids } }, select: { followingId: true } })).map(
        (f) => f.followingId,
      ),
    );
    res.json({
      items: rows.map((r) => ({ ...r.follower, followedAt: r.createdAt, isFollowing: followingBack.has(r.follower.id) })),
      meta: pageMeta(total, page, limit),
    });
  }),
);

router.get(
  '/me/following',
  authenticate,
  validate({ query: paginationSchema }),
  ah(async (req, res) => {
    const { page, limit } = parsedQuery(req, paginationSchema);
    const where = { followerId: req.user!.id };
    const [total, rows] = await Promise.all([
      prisma.follow.count({ where }),
      prisma.follow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...paginate({ page, limit }),
        select: { createdAt: true, following: { select: authorSelect } },
      }),
    ]);
    res.json({ items: rows.map((r) => ({ ...r.following, followedAt: r.createdAt, isFollowing: true })), meta: pageMeta(total, page, limit) });
  }),
);

router.get(
  '/:username',
  optionalAuth,
  ah(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { username: String(req.params.username).toLowerCase() },
      select: {
        ...authorSelect,
        role: true,
        createdAt: true,
        isSuspended: true,
        profile: { select: { avatarUrl: true, bio: true, website: true, location: true, twitter: true, github: true } },
        _count: { select: { followers: true, following: true, articles: { where: { status: 'PUBLISHED' } } } },
      },
    });
    if (!user || user.isSuspended) throw notFound('Writer not found');
    const [isFollowing, totals] = await Promise.all([
      req.user
        ? prisma.follow.findUnique({ where: { followerId_followingId: { followerId: req.user.id, followingId: user.id } } })
        : null,
      prisma.article.aggregate({ where: { authorId: user.id, status: 'PUBLISHED' }, _sum: { viewCount: true, likeCount: true } }),
    ]);
    const { isSuspended: _s, ...rest } = user;
    res.json({
      user: {
        ...rest,
        stats: {
          followers: user._count.followers,
          following: user._count.following,
          articles: user._count.articles,
          views: totals._sum.viewCount ?? 0,
          likes: totals._sum.likeCount ?? 0,
        },
        isFollowing: Boolean(isFollowing),
        isMe: req.user?.id === user.id,
      },
    });
  }),
);

router.get(
  '/:username/articles',
  validate({ query: paginationSchema }),
  ah(async (req, res) => {
    const { page, limit } = parsedQuery(req, paginationSchema);
    const where = { status: 'PUBLISHED' as const, author: { username: String(req.params.username).toLowerCase() } };
    const [total, items] = await Promise.all([
      prisma.article.count({ where }),
      prisma.article.findMany({ where, orderBy: { publishedAt: 'desc' }, ...paginate({ page, limit }), select: articleCardSelect }),
    ]);
    res.json({ items: items.map(toCard), meta: pageMeta(total, page, limit) });
  }),
);

router.post(
  '/:id/follow',
  authenticate,
  writeLimiter,
  ah(async (req, res) => {
    const targetId = String(req.params.id);
    if (targetId === req.user!.id) throw badRequest("You can't follow yourself");
    const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw notFound('User not found');
    // createMany + skipDuplicates makes following idempotent (composite primary key prevents duplicates).
    const { count } = await prisma.follow.createMany({
      data: [{ followerId: req.user!.id, followingId: targetId }],
      skipDuplicates: true,
    });
    if (count) {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { name: true, username: true } });
      await notify({
        userId: targetId,
        actorId: req.user!.id,
        type: 'NEW_FOLLOWER',
        message: `${me.name} started following you`,
        link: `/u/${me.username}`,
      });
    }
    const followers = await prisma.follow.count({ where: { followingId: targetId } });
    res.json({ following: true, followers });
  }),
);

router.delete(
  '/:id/follow',
  authenticate,
  ah(async (req, res) => {
    const targetId = String(req.params.id);
    await prisma.follow.deleteMany({ where: { followerId: req.user!.id, followingId: targetId } });
    const followers = await prisma.follow.count({ where: { followingId: targetId } });
    res.json({ following: false, followers });
  }),
);

export default router;
