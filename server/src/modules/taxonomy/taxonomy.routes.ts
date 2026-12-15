import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { validate, ah } from '../../middleware/validate.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { toSlug } from '../../lib/slug.ts';
import { audit } from '../../lib/audit.ts';

export const categoriesRouter = Router();
export const tagsRouter = Router();

const categoryBody = z.object({
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(240).optional().nullable(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a hex colour like #6366f1').optional(),
});

categoriesRouter.get('/', ah(async (_req, res) => {
  const items = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    select: { id: true, name: true, slug: true, description: true, color: true, _count: { select: { articles: { where: { status: 'PUBLISHED' } } } } },
  });
  res.json({ items: items.map(({ _count, ...c }) => ({ ...c, articleCount: _count.articles })) });
}));

categoriesRouter.get('/:slug', ah(async (req, res) => {
  const category = await prisma.category.findUnique({ where: { slug: String(req.params.slug) } });
  if (!category) throw notFound('Category not found');
  res.json({ category });
}));

categoriesRouter.post('/', authenticate, requireRole('ADMIN'), validate({ body: categoryBody }), ah(async (req, res) => {
  const category = await prisma.category.create({ data: { ...req.body, slug: toSlug(req.body.name) } });
  await audit(req, 'category.create', 'Category', category.id, { name: category.name });
  res.status(201).json({ category });
}));

categoriesRouter.patch('/:id', authenticate, requireRole('ADMIN'), validate({ body: categoryBody.partial() }), ah(async (req, res) => {
  const data = { ...req.body, ...(req.body.name && { slug: toSlug(req.body.name) }) };
  const category = await prisma.category.update({ where: { id: String(req.params.id) }, data });
  await audit(req, 'category.update', 'Category', category.id, req.body);
  res.json({ category });
}));

categoriesRouter.delete('/:id', authenticate, requireRole('ADMIN'), ah(async (req, res) => {
  const id = String(req.params.id);
  const cat = await prisma.category.findUnique({ where: { id } });
  if (!cat) throw notFound('Category not found');
  // Articles keep existing; their category is cleared (onDelete: SetNull).
  await prisma.category.delete({ where: { id } });
  await audit(req, 'category.delete', 'Category', id, { name: cat.name });
  res.status(204).end();
}));

tagsRouter.get('/', validate({ query: z.object({ q: z.string().trim().max(30).optional(), limit: z.coerce.number().int().min(1).max(200).default(30) }) }), ah(async (req, res) => {
  const { q, limit } = req.query as unknown as { q?: string; limit: number };
  const items = await prisma.tag.findMany({
    where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
    orderBy: { articles: { _count: 'desc' } },
    take: limit,
    select: { id: true, name: true, slug: true, createdAt: true, _count: { select: { articles: true } } },
  });
  res.json({ items: items.map(({ _count, ...t }) => ({ ...t, articleCount: _count.articles })) });
}));

tagsRouter.get('/:slug', ah(async (req, res) => {
  const tag = await prisma.tag.findUnique({ where: { slug: String(req.params.slug) } });
  if (!tag) throw notFound('Tag not found');
  res.json({ tag });
}));

tagsRouter.patch('/:id', authenticate, requireRole('ADMIN'), validate({ body: z.object({ name: z.string().trim().min(1).max(30) }) }), ah(async (req, res) => {
  const tag = await prisma.tag.update({ where: { id: String(req.params.id) }, data: { name: req.body.name, slug: toSlug(req.body.name) } });
  await audit(req, 'tag.update', 'Tag', tag.id, req.body);
  res.json({ tag });
}));

/** Merge one tag into another: articles move over, the source tag is removed. */
tagsRouter.post('/:id/merge', authenticate, requireRole('ADMIN'), validate({ body: z.object({ intoId: z.string().max(40) }) }), ah(async (req, res) => {
  const fromId = String(req.params.id);
  if (fromId === req.body.intoId) throw badRequest('Pick a different tag');
  const [from, into] = await Promise.all([prisma.tag.findUnique({ where: { id: fromId } }), prisma.tag.findUnique({ where: { id: req.body.intoId } })]);
  if (!from || !into) throw notFound('Tag not found');
  const links = await prisma.articleTag.findMany({ where: { tagId: fromId }, select: { articleId: true } });
  await prisma.$transaction([
    prisma.articleTag.createMany({ data: links.map((l) => ({ articleId: l.articleId, tagId: into.id })), skipDuplicates: true }),
    prisma.tag.delete({ where: { id: fromId } }),
  ]);
  await audit(req, 'tag.merge', 'Tag', into.id, { from: from.name, into: into.name });
  res.json({ tag: into });
}));

tagsRouter.delete('/:id', authenticate, requireRole('ADMIN'), ah(async (req, res) => {
  const tag = await prisma.tag.delete({ where: { id: String(req.params.id) } });
  await audit(req, 'tag.delete', 'Tag', tag.id, { name: tag.name });
  res.status(204).end();
}));
