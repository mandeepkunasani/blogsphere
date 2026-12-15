import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate, optionalAuth, requireVerified, hasRole } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { badRequest, forbidden, notFound } from '../../lib/errors.ts';
import { writeLimiter } from '../../middleware/rateLimit.ts';
import { sanitizePlainText } from '../../lib/content.ts';
import { notify } from '../../lib/notify.ts';
import { emitToArticle } from '../../lib/socket.ts';
import { audit } from '../../lib/audit.ts';
import { authorSelect } from '../articles/article.select.ts';
import { paginationSchema, pageMeta } from '../../lib/pagination.ts';

const router = Router();
const MAX_DEPTH = 3;

const commentSelect = {
  id: true, articleId: true, parentId: true, content: true, status: true, likeCount: true,
  editedAt: true, createdAt: true, author: { select: authorSelect },
} as const;

type Row = { id: string; parentId: string | null; status: string; content: string; [k: string]: unknown };

/** Build a nested tree; deleted comments keep their place only if someone replied to them. */
function buildTree<T extends Row>(rows: T[], liked: Set<string>) {
  const nodes = new Map<string, T & { replies: unknown[]; isLiked: boolean }>();
  rows.forEach((r) => nodes.set(r.id, { ...r, isLiked: liked.has(r.id), replies: [] }));
  const roots: unknown[] = [];
  for (const node of nodes.values()) {
    if (node.parentId && nodes.has(node.parentId)) nodes.get(node.parentId)!.replies.push(node);
    else if (!node.parentId) roots.push(node);
  }
  const prune = (list: (T & { replies: unknown[] })[]): unknown[] =>
    list
      .map((n) => ({ ...n, replies: prune(n.replies as never) }))
      .filter((n) => n.status === 'VISIBLE' || n.replies.length > 0)
      .map((n) => (n.status === 'VISIBLE' ? n : { ...n, content: n.status === 'HIDDEN' ? '[removed by a moderator]' : '[deleted]', author: null }));
  return prune(roots as never);
}

router.get(
  '/article/:articleId',
  optionalAuth,
  ah(async (req, res) => {
    const articleId = String(req.params.articleId);
    const rows = await prisma.comment.findMany({ where: { articleId }, orderBy: { createdAt: 'asc' }, select: commentSelect, take: 1000 });
    const liked = req.user
      ? new Set((await prisma.commentLike.findMany({ where: { userId: req.user.id, commentId: { in: rows.map((r) => r.id) } }, select: { commentId: true } })).map((l) => l.commentId))
      : new Set<string>();
    const total = rows.filter((r) => r.status === 'VISIBLE').length;
    res.json({ comments: buildTree(rows as unknown as Row[], liked), total });
  }),
);

router.post(
  '/',
  authenticate,
  requireVerified,
  writeLimiter,
  validate({ body: z.object({ articleId: z.string().max(40), parentId: z.string().max(40).nullable().optional(), content: z.string().trim().min(1, 'Write something first').max(2000) }) }),
  ah(async (req, res) => {
    const { articleId, parentId, content } = req.body;
    const article = await prisma.article.findUnique({ where: { id: articleId }, select: { id: true, status: true, authorId: true, title: true, slug: true } });
    if (!article || article.status !== 'PUBLISHED') throw notFound('Article not found');

    let parent = null;
    if (parentId) {
      parent = await prisma.comment.findUnique({ where: { id: parentId }, select: { id: true, articleId: true, authorId: true, status: true, parentId: true } });
      if (!parent || parent.articleId !== articleId || parent.status !== 'VISIBLE') throw badRequest('You can only reply to visible comments on this article');
      let depth = 1;
      let cursor = parent.parentId;
      while (cursor && depth < MAX_DEPTH + 1) {
        depth++;
        cursor = (await prisma.comment.findUnique({ where: { id: cursor }, select: { parentId: true } }))?.parentId ?? null;
      }
      if (depth >= MAX_DEPTH) throw badRequest('This thread is as deep as it goes — reply higher up');
    }

    const comment = await prisma.$transaction(async (tx) => {
      const c = await tx.comment.create({ data: { articleId, parentId: parentId ?? null, authorId: req.user!.id, content: sanitizePlainText(content) }, select: commentSelect });
      await tx.article.update({ where: { id: articleId }, data: { commentCount: { increment: 1 } } });
      return c;
    });

    const me = comment.author.name;
    const link = `/article/${article.slug}#comment-${comment.id}`;
    if (parent) {
      await notify({ userId: parent.authorId, actorId: req.user!.id, type: 'COMMENT_REPLY', articleId, commentId: comment.id, message: `${me} replied to your comment on “${article.title}”`, link });
    }
    if (!parent || parent.authorId !== article.authorId) {
      await notify({ userId: article.authorId, actorId: req.user!.id, type: 'NEW_COMMENT', articleId, commentId: comment.id, message: `${me} commented on “${article.title}”`, link });
    }
    const payload = { ...comment, replies: [], isLiked: false };
    emitToArticle(articleId, 'comment:new', payload);
    res.status(201).json({ comment: payload });
  }),
);

router.patch(
  '/:id',
  authenticate,
  validate({ body: z.object({ content: z.string().trim().min(1).max(2000) }) }),
  ah(async (req, res) => {
    const c = await prisma.comment.findUnique({ where: { id: String(req.params.id) } });
    if (!c || c.status !== 'VISIBLE') throw notFound('Comment not found');
    if (c.authorId !== req.user!.id) throw forbidden('You can only edit your own comments');
    const comment = await prisma.comment.update({ where: { id: c.id }, data: { content: sanitizePlainText(req.body.content), editedAt: new Date() }, select: commentSelect });
    res.json({ comment });
  }),
);

/** Delete: the comment author, the article's author (managing their comments) or staff. */
router.delete(
  '/:id',
  authenticate,
  ah(async (req, res) => {
    const c = await prisma.comment.findUnique({ where: { id: String(req.params.id) }, include: { article: { select: { authorId: true } } } });
    if (!c || c.status === 'DELETED') throw notFound('Comment not found');
    const own = c.authorId === req.user!.id;
    const articleOwner = c.article.authorId === req.user!.id;
    if (!own && !articleOwner && !hasRole(req.user!.role, 'EDITOR')) throw forbidden();
    await prisma.$transaction([
      prisma.comment.update({ where: { id: c.id }, data: { status: own ? 'DELETED' : 'HIDDEN' } }),
      ...(c.status === 'VISIBLE' ? [prisma.article.update({ where: { id: c.articleId }, data: { commentCount: { decrement: 1 } } })] : []),
    ]);
    if (!own) await audit(req, 'comment.remove', 'Comment', c.id, { by: articleOwner ? 'article_author' : 'staff' });
    emitToArticle(c.articleId, 'comment:removed', { id: c.id });
    res.status(204).end();
  }),
);

router.post(
  '/:id/like',
  authenticate,
  writeLimiter,
  ah(async (req, res) => {
    const id = String(req.params.id);
    const c = await prisma.comment.findUnique({ where: { id }, select: { status: true } });
    if (!c || c.status !== 'VISIBLE') throw notFound('Comment not found');
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.commentLike.createMany({ data: [{ userId: req.user!.id, commentId: id }], skipDuplicates: true });
      if (count) await tx.comment.update({ where: { id }, data: { likeCount: { increment: 1 } } });
    });
    const { likeCount } = await prisma.comment.findUniqueOrThrow({ where: { id }, select: { likeCount: true } });
    res.json({ liked: true, likeCount });
  }),
);

router.delete(
  '/:id/like',
  authenticate,
  ah(async (req, res) => {
    const id = String(req.params.id);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.commentLike.deleteMany({ where: { userId: req.user!.id, commentId: id } });
      if (count) await tx.comment.update({ where: { id }, data: { likeCount: { decrement: 1 } } });
    });
    const c = await prisma.comment.findUnique({ where: { id }, select: { likeCount: true } });
    res.json({ liked: false, likeCount: c?.likeCount ?? 0 });
  }),
);

/** Comments on the signed-in author's articles (author dashboard → Comments). */
const mineQuery = paginationSchema.extend({ status: z.enum(['VISIBLE', 'HIDDEN']).optional() });
router.get(
  '/on-my-articles',
  authenticate,
  validate({ query: mineQuery }),
  ah(async (req, res) => {
    const q = parsedQuery(req, mineQuery);
    const where = { article: { authorId: req.user!.id }, status: q.status ?? ('VISIBLE' as const) };
    const [total, items] = await Promise.all([
      prisma.comment.count({ where }),
      prisma.comment.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit,
        select: { ...commentSelect, article: { select: { id: true, title: true, slug: true } } },
      }),
    ]);
    res.json({ items, meta: pageMeta(total, q.page, q.limit) });
  }),
);

export default router;
