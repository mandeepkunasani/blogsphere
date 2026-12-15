import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, createArticle, createUser, prisma, request, resetDb, PASSWORD } from './helpers.ts';

describe('administration and moderation', () => {
  beforeEach(resetDb);

  it('enforces role boundaries on admin routes', async () => {
    const reader = await createUser('READER');
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const admin = await createUser('ADMIN');
    expect((await request(app).get('/api/admin/stats').set(auth(reader.token))).status).toBe(403);
    expect((await request(app).get('/api/admin/stats').set(auth(author.token))).status).toBe(403);
    expect((await request(app).get('/api/admin/stats').set(auth(editor.token))).status).toBe(200);
    // User management is admin-only.
    expect((await request(app).get('/api/admin/users').set(auth(editor.token))).status).toBe(403);
    expect((await request(app).get('/api/admin/users').set(auth(admin.token))).status).toBe(200);
    expect((await request(app).post('/api/categories').set(auth(editor.token)).send({ name: 'News' })).status).toBe(403);
  });

  it('reports accurate platform statistics', async () => {
    const author = await createUser('AUTHOR');
    const admin = await createUser('ADMIN');
    await createUser('READER');
    const a = await createArticle(author.token);
    await createArticle(author.token, { title: 'Second' }, admin.token);
    await request(app).post(`/api/articles/${a.id}/submit`).set(auth(author.token)).send({});
    const stats = await request(app).get('/api/admin/stats').set(auth(admin.token));
    expect(stats.body).toMatchObject({ users: 3, authors: 2, articles: 2, published: 1, pending: 1 });
  });

  it('changes roles immediately and blocks suspended accounts', async () => {
    const admin = await createUser('ADMIN');
    const target = await createUser('READER');
    const promote = await request(app).patch(`/api/admin/users/${target.user.id}`).set(auth(admin.token)).send({ role: 'AUTHOR' });
    expect(promote.body.user.role).toBe('AUTHOR');
    // The existing token picks up the new role at once (roles are re-read on each request).
    expect((await request(app).post('/api/articles').set(auth(target.token)).send({ title: 'Now I write' })).status).toBe(201);

    await request(app).patch(`/api/admin/users/${target.user.id}`).set(auth(admin.token)).send({ isSuspended: true });
    expect((await request(app).get('/api/auth/me').set(auth(target.token))).status).toBe(403);
    expect((await request(app).post('/api/auth/login').send({ email: target.user.email, password: PASSWORD })).status).toBe(403);
    expect(await prisma.auditLog.count({ where: { action: 'user.update', entityId: target.user.id } })).toBe(2);

    expect((await request(app).patch(`/api/admin/users/${admin.user.id}`).set(auth(admin.token)).send({ role: 'READER' })).status).toBe(400);
  });

  it('keeps other people’s drafts out of the moderation lists', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    await createArticle(author.token, { title: 'Private draft' });
    const res = await request(app).get('/api/admin/articles').set(auth(editor.token)).query({ status: 'DRAFT' });
    expect(res.body.items).toHaveLength(0);
  });

  it('hides and restores comments, and resolves reports', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const reader = await createUser('READER');
    const article = await createArticle(author.token, {}, editor.token);
    const c = await request(app).post('/api/comments').set(auth(reader.token)).send({ articleId: article.id, content: 'spam spam' });
    await request(app).post('/api/reports').set(auth(author.token)).send({ articleId: article.id, commentId: c.body.comment.id, reason: 'SPAM' });

    const reports = await request(app).get('/api/admin/reports').set(auth(editor.token));
    expect(reports.body.items).toHaveLength(1);
    const resolved = await request(app).post(`/api/admin/reports/${reports.body.items[0].id}/resolve`).set(auth(editor.token)).send({ action: 'hide_comment' });
    expect(resolved.body.status).toBe('RESOLVED');
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: c.body.comment.id } })).status).toBe('HIDDEN');
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).commentCount).toBe(0);

    await request(app).post(`/api/admin/comments/${c.body.comment.id}/restore`).set(auth(editor.token));
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).commentCount).toBe(1);
  });

  it('manages categories and merges tags', async () => {
    const admin = await createUser('ADMIN');
    const cat = await request(app).post('/api/categories').set(auth(admin.token)).send({ name: 'Machine Learning', color: '#123456' });
    expect(cat.body.category.slug).toBe('machine-learning');
    const a = await createArticle(admin.token, { tags: ['js'] });
    await createArticle(admin.token, { title: 'Other', tags: ['javascript'] });
    const tags = await prisma.tag.findMany();
    const js = tags.find((t) => t.name === 'js')!;
    const javascript = tags.find((t) => t.name === 'javascript')!;
    await request(app).post(`/api/tags/${js.id}/merge`).set(auth(admin.token)).send({ intoId: javascript.id });
    expect(await prisma.articleTag.count({ where: { tagId: javascript.id } })).toBe(2);
    expect(await prisma.articleTag.findFirst({ where: { articleId: a.id, tagId: javascript.id } })).not.toBeNull();
  });

  it('runs newsletter double opt-in, unsubscribe and campaigns to confirmed readers only', async () => {
    const admin = await createUser('ADMIN');
    const sub = await request(app).post('/api/newsletter/subscribe').send({ email: 'fan@test.dev', consent: true });
    expect(sub.status).toBe(202);
    expect((await request(app).post('/api/newsletter/subscribe').send({ email: 'x@test.dev' })).status).toBe(400); // consent required
    await request(app).post('/api/newsletter/subscribe').send({ email: 'pending@test.dev', consent: true });

    const { sentMail } = await import('../src/lib/mailer.ts');
    const token = sentMail.find((m) => m.to === 'fan@test.dev')!.html.match(/token=([\w-]+)/)![1];
    await request(app).post('/api/newsletter/confirm').send({ token });

    const camp = await request(app).post('/api/admin/newsletter/campaigns').set(auth(admin.token)).send({ subject: 'Hello readers', bodyHtml: '<p>Hi</p><script>x()</script>' });
    expect(camp.body.campaign.bodyHtml).toBe('<p>Hi</p>');
    sentMail.length = 0;
    const sent = await request(app).post(`/api/admin/newsletter/campaigns/${camp.body.campaign.id}/send`).set(auth(admin.token));
    expect(sent.body.campaign).toMatchObject({ status: 'SENT', sentCount: 1 });
    expect(sentMail.map((m) => m.to)).toEqual(['fan@test.dev']);

    const unsubToken = sentMail[0].html.match(/unsubscribe\?token=([\w-]+)/)![1];
    await request(app).post('/api/newsletter/unsubscribe').send({ token: unsubToken });
    expect((await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: 'fan@test.dev' } })).status).toBe('UNSUBSCRIBED');
  });
});
