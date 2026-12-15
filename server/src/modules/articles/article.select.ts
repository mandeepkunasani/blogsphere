import type { Prisma } from '../../lib/prisma.ts';

export const authorSelect = {
  id: true,
  name: true,
  username: true,
  profile: { select: { avatarUrl: true, bio: true } },
} satisfies Prisma.UserSelect;

/** Fields needed to render an article card. */
export const articleCardSelect = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  coverImageUrl: true,
  status: true,
  featured: true,
  readingTime: true,
  viewCount: true,
  likeCount: true,
  commentCount: true,
  bookmarkCount: true,
  publishedAt: true,
  scheduledAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: authorSelect },
  category: { select: { id: true, name: true, slug: true, color: true } },
  tags: { select: { tag: { select: { id: true, name: true, slug: true } } } },
} satisfies Prisma.ArticleSelect;

export type ArticleCardRow = Prisma.ArticleGetPayload<{ select: typeof articleCardSelect }>;

export const toCard = <T extends { tags: { tag: { id: string; name: string; slug: string } }[] }>(a: T) => ({
  ...a,
  tags: a.tags.map((t) => t.tag),
});

export const publishedWhere = { status: 'PUBLISHED' } satisfies Prisma.ArticleWhereInput;
