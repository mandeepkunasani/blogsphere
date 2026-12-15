import { Router } from 'express';
import { z } from 'zod';
import { prisma, Prisma } from '../../lib/prisma.ts';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { paginationSchema, pageMeta } from '../../lib/pagination.ts';
import { audit } from '../../lib/audit.ts';
import { notify } from '../../lib/notify.ts';
import { articleCardSelect, authorSelect, toCard } from '../articles/article.select.ts';
import { ensureExcerpt } from '../articles/articles.service.ts';
import { emitToArticle } from '../../lib/socket.ts';

const router = Router();
router.use(authenticate, requireRole('EDITOR'));
const adminOnly = requireRole('ADMIN');

router.get('/stats', ah(async (_req, res) => {
  const [users, byRole, byStatus, comments, openReports, subscribers] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({ by: ['role'], _count: true }),
    prisma.article.groupBy({ by: ['status'], _count: true }),
    prisma.comment.count({ where: { status: 'VISIBLE' } }),
    prisma.articleReport.count({ where: { status: 'OPEN' } }),
    prisma.newsletterSubscriber.count({ where: { status: 'ACTIVE' } }),
  ]);
  const roles = Object.fromEntries(byRole.map((r) => [r.role, r._count]));
  const statuses = Object.fromEntries(byStatus.map((s) => [s.status, s._count]));
  res.json({
    users,
    authors: (roles.AUTHOR ?? 0) + (roles.EDITOR ?? 0) + (roles.ADMIN ?? 0),
    roles,
    articles: Object.values(statuses).reduce((a, b) => a + b, 0),
    published: statuses.PUBLISHED ?? 0,
    pending: statuses.PENDING_REVIEW ?? 0,
    scheduled: statuses.SCHEDULED ?? 0,
    statuses,
    comments,
    openReports,
    subscribers,
  });
}));

// ───────── Users ─────────
const userQuery = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['READER', 'AUTHOR', 'EDITOR', 'ADMIN']).optional(),
  suspended: z.enum(['true', 'false']).optional(),
});

router.get('/users', adminOnly, validate({ query: userQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, userQuery);
  const where: Prisma.UserWhereInput = {
    ...(q.role && { role: q.role }),
    ...(q.suspended && { isSuspended: q.suspended === 'true' }),
    ...(q.q && { OR: [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { username: { contains: q.q, mode: 'insensitive' } }] }),
  };
  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
      select: { id: true, name: true, email: true, username: true, role: true, emailVerified: true, isSuspended: true, createdAt: true, lastLoginAt: true, profile: { select: { avatarUrl: true } }, _count: { select: { articles: true, followers: true } } },
    }),
  ]);
  res.json({ items, meta: pageMeta(total, q.page, q.limit) });
}));

router.patch('/users/:id', adminOnly, validate({ body: z.object({ role: z.enum(['READER', 'AUTHOR', 'EDITOR', 'ADMIN']).optional(), isSuspended: z.boolean().optional() }) }), ah(async (req, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) throw badRequest("You can't change your own role or suspend yourself");
  const before = await prisma.user.findUnique({ where: { id }, select: { role: true, isSuspended: true } });
  if (!before) throw notFound('User not found');
  const user = await prisma.user.update({ where: { id }, data: req.body, select: { id: true, role: true, isSuspended: true } });
  if (req.body.isSuspended) await prisma.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(req, 'user.update', 'User', id, { before, after: req.body });
  res.json({ user });
}));

// ───────── Article moderation ─────────
const articleQuery = paginationSchema.extend({
  status: z.enum(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'SCHEDULED', 'ARCHIVED', 'REJECTED']).optional(),
  q: z.string().trim().max(100).optional(),
});

router.get('/articles', validate({ query: articleQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, articleQuery);
  // Other people's drafts stay private, even from staff.
  const where: Prisma.ArticleWhereInput = {
    ...(q.status ? { status: q.status } : { status: { not: 'DRAFT' } }),
    ...(q.q && { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { author: { name: { contains: q.q, mode: 'insensitive' } } }] }),
  };
  if (q.status === 'DRAFT') where.authorId = req.user!.id;
  const [total, items] = await Promise.all([
    prisma.article.count({ where }),
    prisma.article.findMany({
      where, orderBy: q.status === 'PENDING_REVIEW' ? { submittedAt: 'asc' } : { updatedAt: 'desc' },
      skip: (q.page - 1) * q.limit, take: q.limit,
      select: { ...articleCardSelect, wordCount: true, submittedAt: true, rejectionReason: true, _count: { select: { reports: { where: { status: 'OPEN' } } } } },
    }),
  ]);
  res.json({ items: items.map(toCard), meta: pageMeta(total, q.page, q.limit) });
}));

router.post('/articles/:id/approve', ah(async (req, res) => {
  const a = await prisma.article.findUnique({ where: { id: String(req.params.id) } });
  if (!a) throw notFound('Article not found');
  if (a.status !== 'PENDING_REVIEW') throw badRequest('Only articles pending review can be approved');
  const schedule = a.scheduledAt && a.scheduledAt > new Date();
  const now = new Date();
  const article = await prisma.article.update({
    where: { id: a.id },
    data: { status: schedule ? 'SCHEDULED' : 'PUBLISHED', publishedAt: schedule ? null : a.publishedAt ?? now, rejectionReason: null, excerpt: ensureExcerpt(a) },
    select: { id: true, status: true, slug: true, title: true, scheduledAt: true, publishedAt: true },
  });
  await audit(req, 'article.approve', 'Article', a.id, { status: article.status });
  await notify({
    userId: a.authorId, actorId: req.user!.id, type: 'ARTICLE_APPROVED', articleId: a.id,
    message: schedule ? `“${a.title}” was approved and is scheduled for ${a.scheduledAt!.toUTCString()}` : `“${a.title}” was approved and is now live`,
    link: schedule ? '/dashboard/articles?status=SCHEDULED' : `/article/${a.slug}`,
  });
  res.json({ article });
}));

router.post('/articles/:id/reject', validate({ body: z.object({ reason: z.string().trim().min(5, 'Tell the author why (at least 5 characters)').max(1000) }) }), ah(async (req, res) => {
  const a = await prisma.article.findUnique({ where: { id: String(req.params.id) } });
  if (!a) throw notFound('Article not found');
  if (a.status !== 'PENDING_REVIEW') throw badRequest('Only articles pending review can be rejected');
  const article = await prisma.article.update({ where: { id: a.id }, data: { status: 'REJECTED', rejectionReason: req.body.reason }, select: { id: true, status: true, rejectionReason: true } });
  await audit(req, 'article.reject', 'Article', a.id, { reason: req.body.reason });
  await notify({ userId: a.authorId, actorId: req.user!.id, type: 'ARTICLE_REJECTED', articleId: a.id, message: `“${a.title}” needs changes: ${req.body.reason}`, link: `/dashboard/editor/${a.id}` });
  res.json({ article });
}));

router.post('/articles/:id/feature', validate({ body: z.object({ featured: z.boolean() }) }), ah(async (req, res) => {
  const a = await prisma.article.findUnique({ where: { id: String(req.params.id) }, select: { status: true } });
  if (!a) throw notFound('Article not found');
  if (req.body.featured && a.status !== 'PUBLISHED') throw badRequest('Only published articles can be featured');
  const article = await prisma.article.update({ where: { id: String(req.params.id) }, data: { featured: req.body.featured }, select: { id: true, featured: true } });
  await audit(req, req.body.featured ? 'article.feature' : 'article.unfeature', 'Article', article.id);
  res.json({ article });
}));

// ───────── Comment moderation ─────────
const commentQuery = paginationSchema.extend({ status: z.enum(['VISIBLE', 'HIDDEN']).default('VISIBLE'), q: z.string().trim().max(100).optional() });

router.get('/comments', validate({ query: commentQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, commentQuery);
  const where: Prisma.CommentWhereInput = { status: q.status, ...(q.q && { content: { contains: q.q, mode: 'insensitive' } }) };
  const [total, items] = await Promise.all([
    prisma.comment.count({ where }),
    prisma.comment.findMany({
      where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
      select: { id: true, content: true, status: true, createdAt: true, likeCount: true, author: { select: authorSelect }, article: { select: { id: true, title: true, slug: true } }, _count: { select: { reports: { where: { status: 'OPEN' } } } } },
    }),
  ]);
  res.json({ items, meta: pageMeta(total, q.page, q.limit) });
}));

router.post('/comments/:id/:action(hide|restore)', ah(async (req, res) => {
  const c = await prisma.comment.findUnique({ where: { id: String(req.params.id) } });
  if (!c || c.status === 'DELETED') throw notFound('Comment not found');
  const hide = req.params.action === 'hide';
  if ((hide && c.status === 'HIDDEN') || (!hide && c.status === 'VISIBLE')) return res.json({ comment: { id: c.id, status: c.status } });
  await prisma.$transaction([
    prisma.comment.update({ where: { id: c.id }, data: { status: hide ? 'HIDDEN' : 'VISIBLE' } }),
    prisma.article.update({ where: { id: c.articleId }, data: { commentCount: { [hide ? 'decrement' : 'increment']: 1 } } }),
  ]);
  await audit(req, `comment.${hide ? 'hide' : 'restore'}`, 'Comment', c.id);
  if (hide) emitToArticle(c.articleId, 'comment:removed', { id: c.id });
  res.json({ comment: { id: c.id, status: hide ? 'HIDDEN' : 'VISIBLE' } });
}));

// ───────── Reports ─────────
const reportQuery = paginationSchema.extend({ status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).default('OPEN') });

router.get('/reports', validate({ query: reportQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, reportQuery);
  const where = { status: q.status };
  const [total, items] = await Promise.all([
    prisma.articleReport.count({ where }),
    prisma.articleReport.findMany({
      where, orderBy: { createdAt: q.status === 'OPEN' ? 'asc' : 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
      include: {
        reporter: { select: { id: true, name: true, username: true } },
        resolvedBy: { select: { name: true } },
        article: { select: { id: true, title: true, slug: true, status: true, author: { select: { name: true } } } },
        comment: { select: { id: true, content: true, status: true, author: { select: { name: true } } } },
      },
    }),
  ]);
  res.json({ items, meta: pageMeta(total, q.page, q.limit) });
}));

router.post('/reports/:id/resolve', validate({
  body: z.object({ action: z.enum(['dismiss', 'hide_comment', 'archive_article', 'none']), note: z.string().trim().max(500).optional() }),
}), ah(async (req, res) => {
  const r = await prisma.articleReport.findUnique({ where: { id: String(req.params.id) }, include: { comment: true, article: true } });
  if (!r) throw notFound('Report not found');
  if (r.status !== 'OPEN') throw badRequest('This report has already been handled');
  const { action, note } = req.body;

  if (action === 'hide_comment') {
    if (!r.comment) throw badRequest('This report is not about a comment');
    if (r.comment.status === 'VISIBLE') {
      await prisma.$transaction([
        prisma.comment.update({ where: { id: r.comment.id }, data: { status: 'HIDDEN' } }),
        prisma.article.update({ where: { id: r.articleId }, data: { commentCount: { decrement: 1 } } }),
      ]);
      emitToArticle(r.articleId, 'comment:removed', { id: r.comment.id });
    }
  }
  if (action === 'archive_article' && r.article.status !== 'ARCHIVED') {
    await prisma.article.update({ where: { id: r.articleId }, data: { status: 'ARCHIVED', statusBeforeArchive: r.article.status, archivedAt: new Date(), featured: false } });
  }
  const status = action === 'dismiss' ? 'DISMISSED' : 'RESOLVED';
  // Resolve every open report about the same target in one go.
  await prisma.articleReport.updateMany({
    where: { status: 'OPEN', articleId: r.articleId, commentId: r.commentId },
    data: { status, resolution: [action, note].filter(Boolean).join(': '), resolvedById: req.user!.id, resolvedAt: new Date() },
  });
  await audit(req, `report.${action}`, 'ArticleReport', r.id, { articleId: r.articleId, commentId: r.commentId, note });
  res.json({ status });
}));

// ───────── Audit log ─────────
const auditQuery = paginationSchema.extend({ entityType: z.string().max(40).optional(), action: z.string().max(60).optional() });

router.get('/audit-logs', adminOnly, validate({ query: auditQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, auditQuery);
  const where: Prisma.AuditLogWhereInput = { ...(q.entityType && { entityType: q.entityType }), ...(q.action && { action: { startsWith: q.action } }) };
  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit, include: { actor: { select: { name: true, username: true } } } }),
  ]);
  res.json({ items, meta: pageMeta(total, q.page, q.limit) });
}));

export default router;
