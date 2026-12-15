import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, createArticle, createUser, prisma, request, resetDb } from './helpers.ts';

async function setup() {
  const author = await createUser('AUTHOR');
  const editor = await createUser('EDITOR');
  const reader = await createUser('READER');
  const article = await createArticle(author.token, { title: 'Interactive' }, editor.token);
  return { author, editor, reader, article };
}

describe('likes, bookmarks, follows, comments and reports', () => {
  beforeEach(resetDb);

  it('prevents duplicate likes and keeps the counter right', async () => {
    const { author, reader, article } = await setup();
    const first = await request(app).post(`/api/articles/${article.id}/like`).set(auth(reader.token));
    const second = await request(app).post(`/api/articles/${article.id}/like`).set(auth(reader.token));
    expect(first.body).toEqual({ liked: true, likeCount: 1 });
    expect(second.body.likeCount).toBe(1);
    expect(await prisma.articleLike.count()).toBe(1);
    expect(await prisma.notification.count({ where: { userId: author.user.id, type: 'ARTICLE_LIKE' } })).toBe(1);

    const unlike = await request(app).delete(`/api/articles/${article.id}/like`).set(auth(reader.token));
    expect(unlike.body).toEqual({ liked: false, likeCount: 0 });
    const unlikeAgain = await request(app).delete(`/api/articles/${article.id}/like`).set(auth(reader.token));
    expect(unlikeAgain.body.likeCount).toBe(0); // never negative
  });

  it('handles concurrent likes without duplicates', async () => {
    const { reader, article } = await setup();
    await Promise.all(Array.from({ length: 5 }, () => request(app).post(`/api/articles/${article.id}/like`).set(auth(reader.token))));
    expect(await prisma.articleLike.count()).toBe(1);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).likeCount).toBe(1);
  });

  it('bookmarks once and lists them', async () => {
    const { reader, article } = await setup();
    await request(app).post(`/api/articles/${article.id}/bookmark`).set(auth(reader.token));
    await request(app).post(`/api/articles/${article.id}/bookmark`).set(auth(reader.token));
    expect(await prisma.bookmark.count()).toBe(1);
    const list = await request(app).get('/api/users/me/bookmarks').set(auth(reader.token));
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([article.id]);
    expect((await request(app).get(`/api/articles/slug/${article.slug}`).set(auth(reader.token))).body.article.isBookmarked).toBe(true);
    await request(app).delete(`/api/articles/${article.id}/bookmark`).set(auth(reader.token));
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).bookmarkCount).toBe(0);
  });

  it('requires sign-in to like or bookmark', async () => {
    const { article } = await setup();
    expect((await request(app).post(`/api/articles/${article.id}/like`)).status).toBe(401);
    expect((await request(app).post(`/api/articles/${article.id}/bookmark`)).status).toBe(401);
  });

  it('follows authors idempotently, never yourself', async () => {
    const { author, reader } = await setup();
    await request(app).post(`/api/users/${author.user.id}/follow`).set(auth(reader.token));
    const again = await request(app).post(`/api/users/${author.user.id}/follow`).set(auth(reader.token));
    expect(again.body).toEqual({ following: true, followers: 1 });
    expect(await prisma.notification.count({ where: { type: 'NEW_FOLLOWER' } })).toBe(1);
    expect((await request(app).post(`/api/users/${author.user.id}/follow`).set(auth(author.token))).status).toBe(400);
  });

  it('posts nested comments, notifies, and caps thread depth', async () => {
    const { author, reader, article } = await setup();
    const other = await createUser('READER');
    const c1 = await request(app).post('/api/comments').set(auth(reader.token)).send({ articleId: article.id, content: 'Great <b>post</b>' });
    expect(c1.status).toBe(201);
    expect(c1.body.comment.content).toBe('Great &lt;b&gt;post&lt;/b&gt;'); // stored escaped
    const c2 = await request(app).post('/api/comments').set(auth(other.token)).send({ articleId: article.id, parentId: c1.body.comment.id, content: 'Agreed' });
    const c3 = await request(app).post('/api/comments').set(auth(reader.token)).send({ articleId: article.id, parentId: c2.body.comment.id, content: 'Thanks' });
    expect(c3.status).toBe(201);
    const c4 = await request(app).post('/api/comments').set(auth(other.token)).send({ articleId: article.id, parentId: c3.body.comment.id, content: 'Too deep' });
    expect(c4.status).toBe(400);

    const tree = await request(app).get(`/api/comments/article/${article.id}`);
    expect(tree.body.total).toBe(3);
    expect(tree.body.comments[0].replies[0].replies[0].content).toBe('Thanks');
    expect(await prisma.notification.count({ where: { userId: author.user.id, type: 'NEW_COMMENT' } })).toBe(3);
    expect(await prisma.notification.count({ where: { userId: reader.user.id, type: 'COMMENT_REPLY' } })).toBe(1);
    expect((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).commentCount).toBe(3);
  });

  it('lets the article author remove comments but not strangers', async () => {
    const { author, reader, article } = await setup();
    const stranger = await createUser('READER');
    const c = await request(app).post('/api/comments').set(auth(reader.token)).send({ articleId: article.id, content: 'Hello' });
    expect((await request(app).delete(`/api/comments/${c.body.comment.id}`).set(auth(stranger.token))).status).toBe(403);
    expect((await request(app).delete(`/api/comments/${c.body.comment.id}`).set(auth(author.token))).status).toBe(204);
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: c.body.comment.id } })).status).toBe('HIDDEN');
  });

  it('likes comments once', async () => {
    const { reader, article } = await setup();
    const other = await createUser('READER');
    const c = await request(app).post('/api/comments').set(auth(reader.token)).send({ articleId: article.id, content: 'Like me' });
    await request(app).post(`/api/comments/${c.body.comment.id}/like`).set(auth(other.token));
    const again = await request(app).post(`/api/comments/${c.body.comment.id}/like`).set(auth(other.token));
    expect(again.body.likeCount).toBe(1);
  });

  it('accepts one open report per item from each reader', async () => {
    const { reader, article } = await setup();
    const res = await request(app).post('/api/reports').set(auth(reader.token)).send({ articleId: article.id, reason: 'SPAM' });
    expect(res.status).toBe(201);
    const dup = await request(app).post('/api/reports').set(auth(reader.token)).send({ articleId: article.id, reason: 'SPAM' });
    expect(dup.status).toBe(409);
  });
});
