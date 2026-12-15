import request from 'supertest';
import { createApp } from '../src/app.ts';
import { prisma, type Role } from '../src/lib/prisma.ts';
import { hashPassword } from '../src/lib/password.ts';
import { sentMail } from '../src/lib/mailer.ts';

export const app = createApp();
export const PASSWORD = 'Password123';

/** Empty every table (fast, keeps the schema). */
export async function resetDb() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  sentMail.length = 0;
}

let n = 0;
export async function createUser(role: Role = 'AUTHOR', opts: { verified?: boolean; name?: string } = {}) {
  n++;
  const user = await prisma.user.create({
    data: {
      email: `user${n}-${Date.now()}@test.dev`,
      username: `user${n}${Math.floor(Math.random() * 1e6)}`,
      name: opts.name ?? `Test ${role.toLowerCase()} ${n}`,
      role,
      emailVerified: opts.verified ?? true,
      passwordHash: await hashPassword(PASSWORD),
      profile: { create: {} },
    },
  });
  const res = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { user, token: res.body.accessToken as string, cookie: res.headers['set-cookie'] as unknown as string[] };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const BODY = '<p>' + 'This is a sentence of test content for the article body. '.repeat(10) + '</p>';

/** Creates a draft through the API, optionally pushing it all the way to PUBLISHED. */
export async function createArticle(token: string, data: Record<string, unknown> = {}, publishWith?: string) {
  const res = await request(app)
    .post('/api/articles')
    .set(auth(token))
    .send({ title: 'A test article', contentHtml: BODY, content: { type: 'doc' }, ...data });
  if (res.status !== 201) throw new Error(`create failed: ${res.status} ${JSON.stringify(res.body)}`);
  const article = res.body.article;
  if (publishWith) {
    const s = await request(app).post(`/api/articles/${article.id}/submit`).set(auth(token)).send({});
    if (s.body.article.status === 'PENDING_REVIEW') {
      await request(app).post(`/api/admin/articles/${article.id}/approve`).set(auth(publishWith));
    }
  }
  return article as { id: string; slug: string; title: string };
}

export const mailTo = (email: string) => sentMail.filter((m) => m.to === email);
export const tokenFromMail = (html: string) => html.match(/token=([\w-]+)/)?.[1] ?? '';
export { prisma, request };
