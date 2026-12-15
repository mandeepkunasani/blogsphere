import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, createUser, mailTo, prisma, request, resetDb, tokenFromMail, PASSWORD } from './helpers.ts';

const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('bs_refresh='))!;

describe('authentication', () => {
  beforeEach(resetDb);

  it('registers a user, hashes the password and sends a verification email', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Asha Writer', email: 'Asha@Example.com', password: 'secret123', wantsToWrite: true });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: 'asha@example.com', role: 'AUTHOR', emailVerified: false });
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.passwordHash).toBeUndefined();
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: 'asha@example.com' } });
    expect(stored.passwordHash).not.toBe('secret123');
    expect(mailTo('asha@example.com')).toHaveLength(1);
  });

  it('rejects duplicate emails and weak passwords', async () => {
    await request(app).post('/api/auth/register').send({ name: 'One', email: 'dup@test.dev', password: 'secret123' });
    const dup = await request(app).post('/api/auth/register').send({ name: 'Two', email: 'dup@test.dev', password: 'secret123' });
    expect(dup.status).toBe(409);
    const weak = await request(app).post('/api/auth/register').send({ name: 'Weak', email: 'weak@test.dev', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('verifies email with the emailed token, once', async () => {
    await request(app).post('/api/auth/register').send({ name: 'Ver', email: 'ver@test.dev', password: 'secret123' });
    const token = tokenFromMail(mailTo('ver@test.dev')[0].html);
    expect((await request(app).post('/api/auth/verify-email').send({ token })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'ver@test.dev' } })).emailVerified).toBe(true);
    expect((await request(app).post('/api/auth/verify-email').send({ token })).status).toBe(400);
  });

  it('logs in with correct credentials only, with the same error for unknown emails', async () => {
    const { user } = await createUser('READER');
    const ok = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(cookieOf(ok)).toMatch(/HttpOnly/i);
    const bad = await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrong-pass1' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'wrong-pass1' });
    expect(bad.status).toBe(401);
    expect(unknown.body.error.message).toBe(bad.body.error.message);
  });

  it('rotates refresh tokens and revokes the family when an old token is reused', async () => {
    const { user } = await createUser('READER');
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const first = cookieOf(login).split(';')[0];

    const r1 = await request(app).post('/api/auth/refresh').set('Cookie', first);
    expect(r1.status).toBe(200);
    const second = cookieOf(r1).split(';')[0];
    expect(second).not.toBe(first);

    // Replaying the first (now revoked) token is treated as theft.
    const replay = await request(app).post('/api/auth/refresh').set('Cookie', first);
    expect(replay.status).toBe(401);
    // ...and the legitimate newer token stops working too.
    expect((await request(app).post('/api/auth/refresh').set('Cookie', second)).status).toBe(401);
  });

  it('logs out by revoking the refresh token', async () => {
    const { user } = await createUser('READER');
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const cookie = cookieOf(login).split(';')[0];
    expect((await request(app).post('/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('resets a forgotten password and signs out every session', async () => {
    const { user, cookie } = await createUser('READER');
    const res = await request(app).post('/api/auth/forgot-password').send({ email: user.email });
    expect(res.status).toBe(200);
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'ghost@test.dev' });
    expect(unknown.body.message).toBe(res.body.message); // no account enumeration

    const token = tokenFromMail(mailTo(user.email)[0].html);
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'newpass123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: user.email, password: 'newpass123' })).status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD })).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie[0].split(';')[0])).status).toBe(401);
  });

  it('protects routes and rejects tampered tokens', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const { token } = await createUser('READER');
    expect((await request(app).get('/api/auth/me').set(auth(token))).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(token.slice(0, -2) + 'xx'))).status).toBe(401);
  });

  it('updates the profile and rejects unsafe links', async () => {
    const { token } = await createUser('READER');
    const ok = await request(app).patch('/api/users/me').set(auth(token)).send({ bio: 'Hello', website: 'https://me.dev' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.profile).toMatchObject({ bio: 'Hello', website: 'https://me.dev' });
    const bad = await request(app).patch('/api/users/me').set(auth(token)).send({ website: 'javascript:alert(1)' });
    expect(bad.status).toBe(400);
  });
});
