import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate } from '../../middleware/auth.ts';
import { validate, ah } from '../../middleware/validate.ts';
import { writeLimiter } from '../../middleware/rateLimit.ts';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { sanitizePlainText } from '../../lib/content.ts';

const router = Router();

router.post('/', authenticate, writeLimiter, validate({
  body: z.object({
    articleId: z.string().max(40),
    commentId: z.string().max(40).optional(),
    reason: z.enum(['SPAM', 'HARASSMENT', 'HATE_SPEECH', 'MISINFORMATION', 'PLAGIARISM', 'OTHER']),
    details: z.string().trim().max(1000).optional(),
  }),
}), ah(async (req, res) => {
  const { articleId, commentId, reason, details } = req.body;
  const article = await prisma.article.findUnique({ where: { id: articleId }, select: { status: true, authorId: true } });
  if (!article || article.status !== 'PUBLISHED') throw notFound('Article not found');
  if (commentId) {
    const c = await prisma.comment.findUnique({ where: { id: commentId }, select: { articleId: true, authorId: true } });
    if (!c || c.articleId !== articleId) throw notFound('Comment not found');
    if (c.authorId === req.user!.id) throw badRequest("You can't report your own comment");
  } else if (article.authorId === req.user!.id) {
    throw badRequest("You can't report your own article");
  }
  const duplicate = await prisma.articleReport.findFirst({ where: { reporterId: req.user!.id, articleId, commentId: commentId ?? null, status: 'OPEN' } });
  if (duplicate) throw conflict('You have already reported this — our team will review it');
  if (reason === 'OTHER' && !details) throw badRequest('Please add a few words about the problem');
  await prisma.articleReport.create({ data: { articleId, commentId: commentId ?? null, reporterId: req.user!.id, reason, details: details ? sanitizePlainText(details) : null } });
  res.status(201).json({ message: 'Thanks — a moderator will review this' });
}));

export default router;
