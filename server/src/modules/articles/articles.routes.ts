import { Router } from 'express';
import { z } from 'zod';
import { prisma, Prisma, type ArticleStatus } from '../../lib/prisma.ts';
import { authenticate, optionalAuth, requireRole, requireVerified } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { badRequest, forbidden, notFound } from '../../lib/errors.ts';
import { paginationSchema, pageMeta } from '../../lib/pagination.ts';
import { imageUpload } from '../../middleware/upload.ts';
import { uploadLimiter, writeLimiter } from '../../middleware/rateLimit.ts';
import { deleteImage, storeImage } from '../../lib/storage.ts';
import { audit } from '../../lib/audit.ts';
import { notify } from '../../lib/notify.ts';
import { deviceFromUA, isBot, referrerHost, visitorHash } from '../../lib/analytics.ts';
import { env } from '../../config/env.ts';
import { articleCardSelect, authorSelect, toCard } from './article.select.ts';
import {
  assertCanEdit, assertPublishable, buildArticleData, cardsByIds, ensureExcerpt, getArticleOr404, isOwner, isStaff,
  listPublished, makeArticleSlug, recommendedFor, relatedArticles, resolveTags, snapshotRevision, trendingIds,
} from './articles.service.ts';

const router = Router();

const httpUrl = z
  .string()
  .trim()
  .url()
  .refine((u) => /^https?:\/\//.test(u), 'Only http(s) URLs are allowed');

const articleInput = z.object({
  title: z.string().trim().max(200, 'Title must be 200 characters or fewer').optional(),
  content: z.any().optional(),
  contentHtml: z.string().max(500_000, 'Article is too long').optional(),
  excerpt: z.string().trim().max(400).nullable().optional(),
  categoryId: z.string().max(40).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(5, 'Use at most 5 tags').optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug: lowercase letters, numbers and dashes')
    .max(80)
    .optional(),
  metaTitle: z.string().trim().max(70).nullable().optional(),
  metaDescription: z.string().trim().max(170).nullable().optional(),
  canonicalUrl: httpUrl.nullable().optional().or(z.literal('')),
  scheduledAt: z.string().datetime({ offset: true }).nullable().optional(),
  /** Autosaves update the draft but don't create a revision. */
  autosave: z.boolean().optional(),
});

const idParam = z.object({ id: z.string().min(1).max(40) });

const fullInclude = {
  author: { select: { ...authorSelect, _count: { select: { followers: true } } } },
  category: { select: { id: true, name: true, slug: true, color: true } },
  tags: { select: { tag: { select: { id: true, name: true, slug: true } } } },
} satisfies Prisma.ArticleInclude;

// ───────────── Public reading ─────────────

const listQuery = paginationSchema.extend({
  category: z.string().max(80).optional(),
  tag: z.string().max(80).optional(),
  author: z.string().max(40).optional(),
  sort: z.enum(['latest', 'popular', 'trending']).default('latest'),
});

router.get(
  '/',
  validate({ query: listQuery }),
  ah(async (req, res) => {
    const q = parsedQuery(req, listQuery);
    const { total, items } = await listPublished(q);
    res.json({ items, meta: pageMeta(total, q.page, q.limit) });
  }),
);

/** Everything the homepage needs in one round-trip. */
router.get(
  '/home',
  optionalAuth,
  ah(async (req, res) => {
    const [featured, latest, mostRead, trendingList, recommended, categories, authors] = await Promise.all([
      prisma.article.findMany({ where: { status: 'PUBLISHED', featured: true }, orderBy: { publishedAt: 'desc' }, take: 4, select: articleCardSelect }),
      prisma.article.findMany({ where: { status: 'PUBLISHED' }, orderBy: { publishedAt: 'desc' }, take: 9, select: articleCardSelect }),
      prisma.article.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ viewCount: 'desc' }, { publishedAt: 'desc' }], take: 5, select: articleCardSelect }),
      trendingIds(6).then(cardsByIds),
      recommendedFor(req.user?.id, 6),
      prisma.category.findMany({
        orderBy: { articles: { _count: 'desc' } },
        take: 8,
        select: { id: true, name: true, slug: true, color: true, description: true, _count: { select: { articles: { where: { status: 'PUBLISHED' } } } } },
      }),
      prisma.user.findMany({
        where: { isSuspended: false, articles: { some: { status: 'PUBLISHED' } } },
        orderBy: { followers: { _count: 'desc' } },
        take: 4,
        select: { ...authorSelect, _count: { select: { followers: true, articles: { where: { status: 'PUBLISHED' } } } } },
      }),
    ]);
    // Fall back to the most-read pieces when nothing has been hand-featured yet.
    const featuredCards = featured.length ? featured.map(toCard) : mostRead.slice(0, 3).map(toCard);
    res.json({
      featured: featuredCards,
      trending: trendingList,
      latest: latest.map(toCard),
      recommended,
      mostRead: mostRead.map(toCard),
      categories: categories.map(({ _count, ...c }) => ({ ...c, articleCount: _count.articles })),
      authors: authors.map(({ _count, ...a }) => ({ ...a, followers: _count.followers, articleCount: _count.articles })),
    });
  }),
);

router.get(
  '/slug/:slug',
  optionalAuth,
  ah(async (req, res) => {
    const article = await prisma.article.findUnique({ where: { slug: String(req.params.slug) }, include: fullInclude });
    if (!article) throw notFound('Article not found');
    // Unpublished articles are visible only to their author and to editors (preview).
    const canPreview = req.user && (article.authorId === req.user.id || isStaff(req.user));
    if (article.status !== 'PUBLISHED' && !canPreview) throw notFound('Article not found');

    const [liked, bookmarked, following] = req.user
      ? await Promise.all([
          prisma.articleLike.findUnique({ where: { userId_articleId: { userId: req.user.id, articleId: article.id } } }),
          prisma.bookmark.findUnique({ where: { userId_articleId: { userId: req.user.id, articleId: article.id } } }),
          prisma.follow.findUnique({ where: { followerId_followingId: { followerId: req.user.id, followingId: article.authorId } } }),
        ])
      : [null, null, null];

    const { content: _content, contentText: _text, searchVector: _sv, author, ...rest } = article as typeof article & { searchVector?: unknown };
    res.json({
      article: {
        ...rest,
        tags: article.tags.map((t) => t.tag),
        author: { ...author, followers: author._count.followers, _count: undefined },
        isLiked: Boolean(liked),
        isBookmarked: Boolean(bookmarked),
        isFollowingAuthor: Boolean(following),
        isPreview: article.status !== 'PUBLISHED',
      },
    });
  }),
);

router.get(
  '/:id/related',
  validate({ params: idParam }),
  ah(async (req, res) => {
    res.json({ items: await relatedArticles(req.params.id, 4) });
  }),
);

/**
 * Records a read. Bots and the author's own visits are ignored, and the same visitor is
 * counted at most once per article every 30 minutes.
 */
router.post(
  '/:id/view',
  optionalAuth,
  validate({ params: idParam, body: z.object({ referrer: z.string().max(500).optional() }) }),
  ah(async (req, res) => {
    const ua = req.get('user-agent') ?? '';
    const article = await prisma.article.findUnique({ where: { id: req.params.id }, select: { id: true, status: true, authorId: true } });
    if (!article || article.status !== 'PUBLISHED') throw notFound('Article not found');
    if (isBot(ua) || req.user?.id === article.authorId) return res.json({ counted: false });

    const hash = visitorHash(req.ip ?? '', ua);
    const recent = await prisma.articleView.findFirst({
      where: { articleId: article.id, visitorHash: hash, createdAt: { gte: new Date(Date.now() - 30 * 60_000) } },
      select: { id: true },
    });
    if (recent) return res.json({ counted: false });

    const ownHosts = [env.CLIENT_URL, env.API_URL].map((u) => {
      try {
        return new URL(u).hostname.replace(/^www\./, '');
      } catch {
        return '';
      }
    });
    await prisma.$transaction([
      prisma.articleView.create({
        data: {
          articleId: article.id,
          userId: req.user?.id ?? null,
          visitorHash: hash,
          device: deviceFromUA(ua),
          referrer: referrerHost(req.body.referrer, ownHosts),
        },
      }),
      prisma.article.update({ where: { id: article.id }, data: { viewCount: { increment: 1 } } }),
    ]);
    res.json({ counted: true });
  }),
);

// ───────────── Likes & bookmarks (idempotent; composite keys prevent duplicates) ─────────────

async function requirePublished(id: string) {
  const article = await prisma.article.findUnique({ where: { id }, select: { id: true, status: true, authorId: true, title: true, slug: true } });
  if (!article || article.status !== 'PUBLISHED') throw notFound('Article not found');
  return article;
}

router.post(
  '/:id/like',
  authenticate,
  writeLimiter,
  validate({ params: idParam }),
  ah(async (req, res) => {
    const article = await requirePublished(req.params.id);
    const created = await prisma.$transaction(async (tx) => {
      const { count } = await tx.articleLike.createMany({ data: [{ userId: req.user!.id, articleId: article.id }], skipDuplicates: true });
      if (count) await tx.article.update({ where: { id: article.id }, data: { likeCount: { increment: 1 } } });
      return count > 0;
    });
    if (created) {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { name: true } });
      await notify({
        userId: article.authorId,
        actorId: req.user!.id,
        type: 'ARTICLE_LIKE',
        articleId: article.id,
        message: `${me.name} liked “${article.title}”`,
        link: `/article/${article.slug}`,
      });
    }
    const { likeCount } = await prisma.article.findUniqueOrThrow({ where: { id: article.id }, select: { likeCount: true } });
    res.json({ liked: true, likeCount });
  }),
);

router.delete(
  '/:id/like',
  authenticate,
  validate({ params: idParam }),
  ah(async (req, res) => {
    const articleId = req.params.id;
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.articleLike.deleteMany({ where: { userId: req.user!.id, articleId } });
      if (count) await tx.article.update({ where: { id: articleId }, data: { likeCount: { decrement: 1 } } });
    });
    const a = await prisma.article.findUnique({ where: { id: articleId }, select: { likeCount: true } });
    res.json({ liked: false, likeCount: a?.likeCount ?? 0 });
  }),
);

router.post(
  '/:id/bookmark',
  authenticate,
  writeLimiter,
  validate({ params: idParam }),
  ah(async (req, res) => {
    const article = await requirePublished(req.params.id);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.bookmark.createMany({ data: [{ userId: req.user!.id, articleId: article.id }], skipDuplicates: true });
      if (count) await tx.article.update({ where: { id: article.id }, data: { bookmarkCount: { increment: 1 } } });
    });
    res.json({ bookmarked: true });
  }),
);

router.delete(
  '/:id/bookmark',
  authenticate,
  validate({ params: idParam }),
  ah(async (req, res) => {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.bookmark.deleteMany({ where: { userId: req.user!.id, articleId: req.params.id } });
      if (count) await tx.article.update({ where: { id: req.params.id }, data: { bookmarkCount: { decrement: 1 } } });
    });
    res.json({ bookmarked: false });
  }),
);

// ───────────── Author workspace ─────────────

const mineQuery = paginationSchema.extend({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED', 'REJECTED']).optional(),
  q: z.string().trim().max(100).optional(),
});

router.get(
  '/mine',
  authenticate,
  requireRole('AUTHOR'),
  validate({ query: mineQuery }),
  ah(async (req, res) => {
    const q = parsedQuery(req, mineQuery);
    const where: Prisma.ArticleWhereInput = {
      authorId: req.user!.id,
      ...(q.status && { status: q.status }),
      ...(q.q && { title: { contains: q.q, mode: 'insensitive' } }),
    };
    const [total, items, counts] = await Promise.all([
      prisma.article.count({ where }),
      prisma.article.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        select: { ...articleCardSelect, wordCount: true, rejectionReason: true, submittedAt: true },
      }),
      prisma.article.groupBy({ by: ['status'], where: { authorId: req.user!.id }, _count: true }),
    ]);
    res.json({
      items: items.map(toCard),
      meta: pageMeta(total, q.page, q.limit),
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Partial<Record<ArticleStatus, number>>,
    });
  }),
);

router.post(
  '/',
  authenticate,
  requireRole('AUTHOR'),
  writeLimiter,
  validate({ body: articleInput }),
  ah(async (req, res) => {
    const body = req.body as z.infer<typeof articleInput>;
    const data = await buildArticleData({ ...body, canonicalUrl: body.canonicalUrl || null });
    const tagIds = body.tags ? await resolveTags(body.tags) : [];
    const article = await prisma.article.create({
      data: {
        ...(data as Prisma.ArticleUncheckedCreateInput),
        title: body.title || 'Untitled',
        slug: (data.slug as string) ?? (await makeArticleSlug(body.title || 'untitled')),
        authorId: req.user!.id,
        status: 'DRAFT',
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
      },
      include: fullInclude,
    });
    await snapshotRevision(article.id, req.user!.id);
    res.status(201).json({ article: { ...article, tags: article.tags.map((t) => t.tag) } });
  }),
);

/** Full editable document — owner or editors only. */
router.get(
  '/:id/edit',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const article = await prisma.article.findUnique({ where: { id: req.params.id }, include: fullInclude });
    if (!article) throw notFound('Article not found');
    if (!isOwner(article, req.user!) && !isStaff(req.user!)) throw forbidden();
    const { searchVector: _sv, ...rest } = article as typeof article & { searchVector?: unknown };
    res.json({ article: { ...rest, tags: article.tags.map((t) => t.tag) } });
  }),
);

router.patch(
  '/:id',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam, body: articleInput }),
  ah(async (req, res) => {
    const body = req.body as z.infer<typeof articleInput>;
    const existing = await getArticleOr404(req.params.id);
    assertCanEdit(existing, req.user!);
    if (body.scheduledAt && existing.status === 'SCHEDULED' && new Date(body.scheduledAt) <= new Date()) {
      throw badRequest('Scheduled time must be in the future');
    }

    const data = await buildArticleData({ ...body, canonicalUrl: body.canonicalUrl === '' ? null : body.canonicalUrl }, existing);
    if (body.title !== undefined && !body.title) data.title = 'Untitled';
    const tagIds = body.tags ? await resolveTags(body.tags) : null;

    const article = await prisma.$transaction(async (tx) => {
      if (tagIds) {
        await tx.articleTag.deleteMany({ where: { articleId: existing.id } });
        await tx.articleTag.createMany({ data: tagIds.map((tagId) => ({ articleId: existing.id, tagId })) });
      }
      return tx.article.update({ where: { id: existing.id }, data, include: fullInclude });
    });

    // Live articles keep the excerpt filled in.
    if (article.status === 'PUBLISHED' && !article.excerpt) {
      await prisma.article.update({ where: { id: article.id }, data: { excerpt: ensureExcerpt(article) } });
    }
    if (!body.autosave) await snapshotRevision(article.id, req.user!.id);
    if (!isOwner(existing, req.user!)) await audit(req, 'article.edit_by_staff', 'Article', existing.id);

    const { searchVector: _sv, ...rest } = article as typeof article & { searchVector?: unknown };
    res.json({ article: { ...rest, tags: article.tags.map((t) => t.tag) }, savedAt: new Date().toISOString() });
  }),
);

router.post(
  '/:id/cover',
  authenticate,
  requireRole('AUTHOR'),
  uploadLimiter,
  validate({ params: idParam }),
  imageUpload,
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    assertCanEdit(existing, req.user!);
    if (!req.file) throw badRequest('Choose an image to upload');
    const stored = await storeImage(req.file.buffer, 'covers');
    await deleteImage(existing.coverImagePublicId);
    const article = await prisma.article.update({
      where: { id: existing.id },
      data: { coverImageUrl: stored.url, coverImagePublicId: stored.publicId },
      select: { coverImageUrl: true },
    });
    res.json(article);
  }),
);

router.delete(
  '/:id/cover',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    assertCanEdit(existing, req.user!);
    await deleteImage(existing.coverImagePublicId);
    await prisma.article.update({ where: { id: existing.id }, data: { coverImageUrl: null, coverImagePublicId: null } });
    res.json({ coverImageUrl: null });
  }),
);

/**
 * Submit for publication. Authors' work goes to the review queue; editors and admins publish
 * (or schedule) their own articles directly.
 */
router.post(
  '/:id/submit',
  authenticate,
  requireRole('AUTHOR'),
  requireVerified,
  validate({ params: idParam, body: z.object({ scheduledAt: z.string().datetime({ offset: true }).nullable().optional() }) }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    if (!isOwner(existing, req.user!)) throw forbidden('Only the author can submit this article');
    if (!['DRAFT', 'REJECTED'].includes(existing.status)) throw badRequest(`An article that is ${existing.status.toLowerCase().replace('_', ' ')} can't be submitted`);
    assertPublishable(existing);

    const scheduledAt = req.body.scheduledAt !== undefined ? (req.body.scheduledAt ? new Date(req.body.scheduledAt) : null) : existing.scheduledAt;
    if (scheduledAt && scheduledAt.getTime() < Date.now() + 60_000) throw badRequest('Pick a publication time at least a minute from now');

    const now = new Date();
    const direct = isStaff(req.user!);
    const status: ArticleStatus = direct ? (scheduledAt ? 'SCHEDULED' : 'PUBLISHED') : 'PENDING_REVIEW';
    const article = await prisma.article.update({
      where: { id: existing.id },
      data: {
        status,
        scheduledAt,
        submittedAt: now,
        rejectionReason: null,
        excerpt: ensureExcerpt(existing),
        ...(status === 'PUBLISHED' && { publishedAt: existing.publishedAt ?? now }),
      },
      select: { id: true, slug: true, status: true, scheduledAt: true, publishedAt: true },
    });
    await snapshotRevision(article.id, req.user!.id);
    await audit(req, `article.submit`, 'Article', article.id, { status });
    res.json({ article });
  }),
);

/** Pull an article back out of the review queue or the schedule, back to draft. */
router.post(
  '/:id/withdraw',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    if (!isOwner(existing, req.user!) && !isStaff(req.user!)) throw forbidden();
    if (!['PENDING_REVIEW', 'SCHEDULED'].includes(existing.status)) throw badRequest('Only pending or scheduled articles can be withdrawn');
    const article = await prisma.article.update({
      where: { id: existing.id },
      data: { status: 'DRAFT', submittedAt: null },
      select: { id: true, status: true },
    });
    res.json({ article });
  }),
);

router.post(
  '/:id/archive',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    if (!isOwner(existing, req.user!) && !isStaff(req.user!)) throw forbidden();
    if (existing.status === 'ARCHIVED') throw badRequest('Article is already archived');
    const article = await prisma.article.update({
      where: { id: existing.id },
      data: { status: 'ARCHIVED', statusBeforeArchive: existing.status, archivedAt: new Date() },
      select: { id: true, status: true },
    });
    await audit(req, 'article.archive', 'Article', existing.id, { from: existing.status });
    res.json({ article });
  }),
);

/**
 * Restore an archived article. Previously published work goes straight back live (it was
 * already approved); anything else returns to draft. Authors may restore their own work.
 */
router.post(
  '/:id/restore',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    if (!isOwner(existing, req.user!) && !isStaff(req.user!)) throw forbidden();
    if (existing.status !== 'ARCHIVED') throw badRequest('Only archived articles can be restored');
    const status: ArticleStatus = existing.statusBeforeArchive === 'PUBLISHED' && existing.publishedAt ? 'PUBLISHED' : 'DRAFT';
    const article = await prisma.article.update({
      where: { id: existing.id },
      data: { status, statusBeforeArchive: null, archivedAt: null },
      select: { id: true, status: true },
    });
    await audit(req, 'article.restore', 'Article', existing.id, { to: status });
    res.json({ article });
  }),
);

/** Authors delete drafts and rejected pieces; administrators can delete anything. */
router.delete(
  '/:id',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const existing = await getArticleOr404(req.params.id);
    const admin = req.user!.role === 'ADMIN';
    if (!admin) {
      if (!isOwner(existing, req.user!)) throw forbidden();
      if (!['DRAFT', 'REJECTED'].includes(existing.status)) {
        throw badRequest('Only drafts can be deleted. Archive published articles instead.');
      }
    }
    await prisma.article.delete({ where: { id: existing.id } });
    await deleteImage(existing.coverImagePublicId);
    await audit(req, 'article.delete', 'Article', existing.id, { title: existing.title, status: existing.status });
    res.status(204).end();
  }),
);

router.get(
  '/:id/revisions',
  authenticate,
  requireRole('AUTHOR'),
  validate({ params: idParam }),
  ah(async (req, res) => {
    const article = await getArticleOr404(req.params.id);
    if (!isOwner(article, req.user!) && !isStaff(req.user!)) throw forbidden();
    const revisions = await prisma.articleRevision.findMany({
      where: { articleId: article.id },
      orderBy: { version: 'desc' },
      take: 50,
      select: { id: true, version: true, title: true, createdAt: true, createdBy: { select: { name: true } } },
    });
    res.json({ revisions });
  }),
);

router.post(
  '/:id/revisions/:revisionId/restore',
  authenticate,
  requireRole('AUTHOR'),
  ah(async (req, res) => {
    const article = await getArticleOr404(String(req.params.id));
    assertCanEdit(article, req.user!);
    const rev = await prisma.articleRevision.findFirst({ where: { id: String(req.params.revisionId), articleId: article.id } });
    if (!rev) throw notFound('Revision not found');
    const data = await buildArticleData({ title: rev.title, excerpt: rev.excerpt, content: rev.content, contentHtml: rev.contentHtml }, article);
    await prisma.article.update({ where: { id: article.id }, data });
    await snapshotRevision(article.id, req.user!.id);
    res.json({ restored: rev.version });
  }),
);

export default router;
