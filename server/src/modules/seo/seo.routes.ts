import { Router } from 'express';
import { prisma } from '../../lib/prisma.ts';
import { ah } from '../../middleware/validate.ts';
import { env } from '../../config/env.ts';

const router = Router();
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

router.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    ['User-agent: *', 'Allow: /', 'Disallow: /dashboard', 'Disallow: /admin', 'Disallow: /api/', '', `Sitemap: ${env.CLIENT_URL}/sitemap.xml`, ''].join('\n'),
  );
});

router.get('/sitemap.xml', ah(async (_req, res) => {
  const [articles, categories, authors, tags] = await Promise.all([
    prisma.article.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, updatedAt: true }, orderBy: { publishedAt: 'desc' }, take: 45_000 }),
    prisma.category.findMany({ select: { slug: true, updatedAt: true } }),
    prisma.user.findMany({ where: { isSuspended: false, articles: { some: { status: 'PUBLISHED' } } }, select: { username: true, updatedAt: true } }),
    prisma.tag.findMany({ where: { articles: { some: { article: { status: 'PUBLISHED' } } } }, select: { slug: true } }),
  ]);
  const base = env.CLIENT_URL.replace(/\/$/, '');
  const url = (loc: string, lastmod?: Date, priority = '0.5', freq = 'weekly') =>
    `<url><loc>${esc(base + loc)}</loc>${lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : ''}<changefreq>${freq}</changefreq><priority>${priority}</priority></url>`;
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url('/', undefined, '1.0', 'daily'),
    ...articles.map((a) => url(`/article/${a.slug}`, a.updatedAt, '0.8')),
    ...categories.map((c) => url(`/category/${c.slug}`, c.updatedAt, '0.6', 'daily')),
    ...tags.map((t) => url(`/tag/${t.slug}`, undefined, '0.4')),
    ...authors.map((u) => url(`/u/${u.username}`, u.updatedAt, '0.5')),
    '</urlset>',
  ].join('\n');
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
}));

/**
 * Server-rendered metadata for social crawlers (which don't run JavaScript). Vercel rewrites
 * bot requests for /article/:slug here; people are redirected to the SPA page.
 */
router.get('/share/article/:slug', ah(async (req, res) => {
  const a = await prisma.article.findUnique({
    where: { slug: String(req.params.slug) },
    select: { title: true, slug: true, excerpt: true, metaTitle: true, metaDescription: true, coverImageUrl: true, canonicalUrl: true, publishedAt: true, updatedAt: true, status: true, readingTime: true, author: { select: { name: true, username: true } }, category: { select: { name: true } }, tags: { select: { tag: { select: { name: true } } } } },
  });
  if (!a || a.status !== 'PUBLISHED') return res.status(404).type('text/html').send('<!doctype html><title>Not found</title>');
  const pageUrl = `${env.CLIENT_URL}/article/${a.slug}`;
  const title = a.metaTitle || a.title;
  const description = a.metaDescription || a.excerpt || '';
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.title, description,
    image: a.coverImageUrl ? [a.coverImageUrl] : undefined, datePublished: a.publishedAt, dateModified: a.updatedAt,
    author: { '@type': 'Person', name: a.author.name, url: `${env.CLIENT_URL}/u/${a.author.username}` },
    publisher: { '@type': 'Organization', name: 'BlogSphere' }, mainEntityOfPage: pageUrl,
    articleSection: a.category?.name, keywords: a.tags.map((t) => t.tag.name).join(', '), timeRequired: `PT${a.readingTime}M`,
  };
  res.type('text/html').set('Cache-Control', 'public, max-age=600').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)} · BlogSphere</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(a.canonicalUrl || pageUrl)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="BlogSphere">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(pageUrl)}">${a.coverImageUrl ? `<meta property="og:image" content="${esc(a.coverImageUrl)}">` : ''}
<meta property="article:published_time" content="${a.publishedAt?.toISOString() ?? ''}"><meta property="article:author" content="${esc(a.author.name)}">
<meta name="twitter:card" content="${a.coverImageUrl ? 'summary_large_image' : 'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">${a.coverImageUrl ? `<meta name="twitter:image" content="${esc(a.coverImageUrl)}">` : ''}
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
<meta http-equiv="refresh" content="0; url=${esc(pageUrl)}"></head>
<body><h1>${esc(a.title)}</h1><p>${esc(description)}</p><a href="${esc(pageUrl)}">Read on BlogSphere</a></body></html>`);
}));

export default router;
