import { beforeAll, describe, expect, it } from 'vitest';
import { app, auth, createArticle, createUser, prisma, request, resetDb } from './helpers.ts';

const words = (n: number) => '<p>' + Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '</p>';
let reader: Awaited<ReturnType<typeof createUser>>;

describe('search', () => {
  beforeAll(async () => {
    await resetDb();
    const alice = await createUser('AUTHOR', { name: 'Alice Kernel' });
    const bob = await createUser('AUTHOR', { name: 'Bob Pixel' });
    const editor = await createUser('EDITOR');
    reader = await createUser('READER');
    const eng = await prisma.category.create({ data: { name: 'Engineering', slug: 'engineering' } });
    const design = await prisma.category.create({ data: { name: 'Design', slug: 'design' } });
    await createArticle(alice.token, { title: 'Postgres indexing explained', contentHtml: `<p>GIN indexes make full text search fast.</p>${words(60)}`, categoryId: eng.id, tags: ['databases'] }, editor.token);
    await createArticle(alice.token, { title: 'Scaling queues', contentHtml: `<p>Background jobs and retries.</p>${words(1500)}`, categoryId: eng.id }, editor.token);
    await createArticle(bob.token, { title: 'Colour in interfaces', contentHtml: `<p>Contrast matters for postgres dashboards too.</p>${words(60)}`, categoryId: design.id, tags: ['ui'] }, editor.token);
    await createArticle(bob.token, { title: 'Unpublished postgres draft', contentHtml: words(60) });
    // Backdate one article for the date filter.
    await prisma.article.updateMany({ where: { title: 'Scaling queues' }, data: { publishedAt: new Date('2025-01-15') } });
  });

  const search = (q: Record<string, string | number>) => request(app).get('/api/search').query(q);

  it('matches title and body with full-text search, ranking title matches first', async () => {
    const res = await search({ q: 'postgres' });
    expect(res.body.items.map((a: { title: string }) => a.title)).toEqual(['Postgres indexing explained', 'Colour in interfaces']);
    expect((await search({ q: 'retries' })).body.items[0].title).toBe('Scaling queues'); // body-only match
  });

  it('never returns unpublished articles', async () => {
    const res = await search({ q: 'unpublished' });
    expect(res.body.meta.total).toBe(0);
  });

  it('searches author names, categories and tags', async () => {
    expect((await search({ q: 'Pixel' })).body.meta.total).toBe(1);
    expect((await search({ q: 'Engineering' })).body.meta.total).toBe(2);
    expect((await search({ q: 'databases' })).body.items[0].title).toBe('Postgres indexing explained');
  });

  it('filters by category, author, reading time and date', async () => {
    expect((await search({ category: 'design' })).body.meta.total).toBe(1);
    const author = await prisma.user.findFirstOrThrow({ where: { name: 'Alice Kernel' } });
    expect((await search({ author: author.username })).body.meta.total).toBe(2);
    expect((await search({ minRead: 5 })).body.items.map((a: { title: string }) => a.title)).toEqual(['Scaling queues']);
    expect((await search({ maxRead: 2 })).body.meta.total).toBe(2);
    expect((await search({ to: '2025-12-31' })).body.meta.total).toBe(1);
    expect((await search({ from: '2026-01-01', category: 'engineering' })).body.meta.total).toBe(1);
  });

  it('sorts and paginates', async () => {
    const page1 = await search({ sort: 'oldest', limit: 2, page: 1 });
    const page2 = await search({ sort: 'oldest', limit: 2, page: 2 });
    expect(page1.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    expect(page1.body.items[0].title).toBe('Scaling queues');
    expect(page2.body.items).toHaveLength(1);
  });

  it('suggests titles, writers and topics', async () => {
    const res = await request(app).get('/api/search/suggest').query({ q: 'pos' });
    expect(res.body.articles[0].title).toBe('Postgres indexing explained');
  });

  it('keeps a de-duplicated search history for signed-in readers', async () => {
    await request(app).get('/api/search').set(auth(reader.token)).query({ q: 'postgres' });
    await request(app).get('/api/search').set(auth(reader.token)).query({ q: 'queues' });
    await request(app).get('/api/search').set(auth(reader.token)).query({ q: 'Postgres' });
    const history = await request(app).get('/api/search/history').set(auth(reader.token));
    expect(history.body.items.map((h: { query: string }) => h.query)).toEqual(['Postgres', 'queues']);
    await request(app).delete('/api/search/history').set(auth(reader.token));
    expect((await request(app).get('/api/search/history').set(auth(reader.token))).body.items).toHaveLength(0);
  });

  it('treats special characters as plain text', async () => {
    const res = await search({ q: "100% ' OR 1=1 --" });
    expect(res.status).toBe(200);
  });
});
