import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, createArticle, createUser, prisma, request, resetDb } from './helpers.ts';
import { publishDueArticles } from '../src/jobs/scheduler.ts';

describe('articles: CRUD, permissions and the publishing workflow', () => {
  beforeEach(resetDb);

  it('lets authors create drafts but not readers', async () => {
    const reader = await createUser('READER');
    const denied = await request(app).post('/api/articles').set(auth(reader.token)).send({ title: 'Nope' });
    expect(denied.status).toBe(403);

    const author = await createUser('AUTHOR');
    const cat = await prisma.category.create({ data: { name: 'Tech', slug: 'tech' } });
    const res = await request(app).post('/api/articles').set(auth(author.token)).send({
      title: 'Hello World', contentHtml: '<p>One two three four</p>', categoryId: cat.id, tags: ['React', '#react', 'Node'],
    });
    expect(res.status).toBe(201);
    expect(res.body.article).toMatchObject({ title: 'Hello World', slug: 'hello-world', status: 'DRAFT', wordCount: 4, readingTime: 1 });
    expect(res.body.article.tags.map((t: { name: string }) => t.name).sort()).toEqual(['Node', 'React']); // de-duplicated
  });

  it('sanitizes article HTML on the server', async () => {
    const { token } = await createUser('AUTHOR');
    const res = await request(app).post('/api/articles').set(auth(token)).send({
      title: 'XSS',
      contentHtml: '<p onclick="steal()">Hi<script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">x</a><iframe src="https://evil"></iframe></p>',
    });
    const html: string = res.body.article.contentHtml;
    expect(html).not.toMatch(/script|onerror|onclick|javascript:|iframe/i);
    expect(html).toContain('<p>Hi');
  });

  it('generates unique slugs and honours custom slugs', async () => {
    const { token } = await createUser('AUTHOR');
    const a = await createArticle(token, { title: 'Same Title' });
    const b = await createArticle(token, { title: 'Same Title' });
    expect(a.slug).toBe('same-title');
    expect(b.slug).toMatch(/^same-title-[a-f0-9]{6}$/);
    const custom = await request(app).patch(`/api/articles/${b.id}`).set(auth(token)).send({ slug: 'my-custom-url' });
    expect(custom.body.article.slug).toBe('my-custom-url');
  });

  it('autosaves without a revision; manual saves create one', async () => {
    const { token } = await createUser('AUTHOR');
    const a = await createArticle(token);
    expect(await prisma.articleRevision.count({ where: { articleId: a.id } })).toBe(1);

    const auto = await request(app).patch(`/api/articles/${a.id}`).set(auth(token)).send({ contentHtml: '<p>Autosaved words here</p>', autosave: true });
    expect(auto.status).toBe(200);
    expect(auto.body.savedAt).toBeTruthy();
    expect(await prisma.articleRevision.count({ where: { articleId: a.id } })).toBe(1);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: a.id } })).contentText).toBe('Autosaved words here');

    await request(app).patch(`/api/articles/${a.id}`).set(auth(token)).send({ title: 'Edited title' });
    expect(await prisma.articleRevision.count({ where: { articleId: a.id } })).toBe(2);
  });

  it("forbids editing someone else's article; editors may", async () => {
    const owner = await createUser('AUTHOR');
    const other = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const a = await createArticle(owner.token);
    expect((await request(app).patch(`/api/articles/${a.id}`).set(auth(other.token)).send({ title: 'Hijack' })).status).toBe(403);
    expect((await request(app).get(`/api/articles/${a.id}/edit`).set(auth(other.token))).status).toBe(403);
    expect((await request(app).patch(`/api/articles/${a.id}`).set(auth(editor.token)).send({ title: 'Copy-edited' })).status).toBe(200);
  });

  it('deletes drafts but only archives published articles', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const draft = await createArticle(author.token);
    expect((await request(app).delete(`/api/articles/${draft.id}`).set(auth(author.token))).status).toBe(204);
    expect(await prisma.article.findUnique({ where: { id: draft.id } })).toBeNull();

    const live = await createArticle(author.token, { title: 'Live one' }, editor.token);
    expect((await request(app).delete(`/api/articles/${live.id}`).set(auth(author.token))).status).toBe(400);

    const archived = await request(app).post(`/api/articles/${live.id}/archive`).set(auth(author.token));
    expect(archived.body.article.status).toBe('ARCHIVED');
    expect((await request(app).get(`/api/articles/slug/${live.slug}`)).status).toBe(404);

    const restored = await request(app).post(`/api/articles/${live.id}/restore`).set(auth(author.token));
    expect(restored.body.article.status).toBe('PUBLISHED'); // was approved before, goes straight back
  });

  it('runs the review workflow: submit → approve, with notifications', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const a = await createArticle(author.token);

    const submitted = await request(app).post(`/api/articles/${a.id}/submit`).set(auth(author.token)).send({});
    expect(submitted.body.article.status).toBe('PENDING_REVIEW');
    expect((await request(app).get(`/api/articles/slug/${a.slug}`)).status).toBe(404); // not public yet
    expect((await request(app).get(`/api/articles/slug/${a.slug}`).set(auth(author.token))).body.article.isPreview).toBe(true);

    // Authors can't approve their own work.
    expect((await request(app).post(`/api/admin/articles/${a.id}/approve`).set(auth(author.token))).status).toBe(403);

    const approved = await request(app).post(`/api/admin/articles/${a.id}/approve`).set(auth(editor.token));
    expect(approved.body.article.status).toBe('PUBLISHED');
    expect(approved.body.article.publishedAt).toBeTruthy();
    expect((await request(app).get(`/api/articles/slug/${a.slug}`)).status).toBe(200);
    expect(await prisma.notification.count({ where: { userId: author.user.id, type: 'ARTICLE_APPROVED' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'article.approve', entityId: a.id } })).toBe(1);
  });

  it('rejects with a reason, and the author can revise and resubmit', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const a = await createArticle(author.token);
    await request(app).post(`/api/articles/${a.id}/submit`).set(auth(author.token)).send({});
    expect((await request(app).post(`/api/admin/articles/${a.id}/reject`).set(auth(editor.token)).send({ reason: 'no' })).status).toBe(400);
    const rejected = await request(app).post(`/api/admin/articles/${a.id}/reject`).set(auth(editor.token)).send({ reason: 'Please add sources.' });
    expect(rejected.body.article).toMatchObject({ status: 'REJECTED', rejectionReason: 'Please add sources.' });
    expect(await prisma.notification.count({ where: { userId: author.user.id, type: 'ARTICLE_REJECTED' } })).toBe(1);
    const again = await request(app).post(`/api/articles/${a.id}/submit`).set(auth(author.token)).send({});
    expect(again.body.article.status).toBe('PENDING_REVIEW');
  });

  it('requires a verified email and a complete article to submit', async () => {
    const unverified = await createUser('AUTHOR', { verified: false });
    const a = await createArticle(unverified.token);
    expect((await request(app).post(`/api/articles/${a.id}/submit`).set(auth(unverified.token)).send({})).status).toBe(403);

    const author = await createUser('AUTHOR');
    const thin = await createArticle(author.token, { contentHtml: '<p>Too short</p>' });
    const res = await request(app).post(`/api/articles/${thin.id}/submit`).set(auth(author.token)).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/at least 20 words/);
  });

  it('schedules: editors publish directly, and the scheduler releases articles on time', async () => {
    const editor = await createUser('EDITOR');
    const a = await createArticle(editor.token);
    const when = new Date(Date.now() + 60 * 60_000).toISOString();
    const res = await request(app).post(`/api/articles/${a.id}/submit`).set(auth(editor.token)).send({ scheduledAt: when });
    expect(res.body.article.status).toBe('SCHEDULED');
    expect((await request(app).get(`/api/articles/slug/${a.slug}`)).status).toBe(404);

    expect(await publishDueArticles(new Date())).toBe(0); // not due yet
    expect(await publishDueArticles(new Date(Date.now() + 2 * 60 * 60_000))).toBe(1);
    const stored = await prisma.article.findUniqueOrThrow({ where: { id: a.id } });
    expect(stored.status).toBe('PUBLISHED');
    expect(await prisma.notification.count({ where: { userId: editor.user.id, type: 'ARTICLE_PUBLISHED' } })).toBe(1);
    expect(await publishDueArticles(new Date(Date.now() + 3 * 60 * 60_000))).toBe(0); // idempotent
  });

  it('rejects past schedule times', async () => {
    const editor = await createUser('EDITOR');
    const a = await createArticle(editor.token);
    const res = await request(app).post(`/api/articles/${a.id}/submit`).set(auth(editor.token)).send({ scheduledAt: new Date(Date.now() - 1000).toISOString() });
    expect(res.status).toBe(400);
  });

  it('lists only published articles publicly and returns related articles', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const cat = await prisma.category.create({ data: { name: 'Data', slug: 'data' } });
    const one = await createArticle(author.token, { title: 'First data', categoryId: cat.id, tags: ['sql'] }, editor.token);
    await createArticle(author.token, { title: 'Second data', categoryId: cat.id, tags: ['sql'] }, editor.token);
    await createArticle(author.token, { title: 'Still a draft' });
    const list = await request(app).get('/api/articles').query({ category: 'data' });
    expect(list.body.meta.total).toBe(2);
    const related = await request(app).get(`/api/articles/${one.id}/related`);
    expect(related.body.items[0].title).toBe('Second data');
    const home = await request(app).get('/api/articles/home');
    expect(home.body.latest).toHaveLength(2);
  });
});
