import { Router } from 'express';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../../lib/prisma.ts';
import { hashPassword, verifyPassword } from '../../lib/password.ts';
import { validate, ah } from '../../middleware/validate.ts';
import { authenticate } from '../../middleware/auth.ts';
import { authLimiter } from '../../middleware/rateLimit.ts';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../lib/errors.ts';
import { emails, sendMail } from '../../lib/mailer.ts';
import { env } from '../../config/env.ts';
import { audit } from '../../lib/audit.ts';
import {
  clearRefreshCookie, consumeOneTimeToken, createOneTimeToken, generateUsername, issueSession,
  revokeCurrentSession, rotateSession, serializeUser, REFRESH_COOKIE,
} from './auth.service.ts';
import { sha256 } from '../../lib/crypto.ts';

const router = Router();

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[a-z]/i, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, 'Username: 3–20 letters, numbers or underscores')
    .optional(),
  /** Readers can opt in to writing at sign-up. */
  wantsToWrite: z.boolean().optional().default(false),
});

const VERIFY_TTL = 24 * 60 * 60 * 1000;
const RESET_TTL = 60 * 60 * 1000;

async function sendVerification(user: { id: string; name: string; email: string }) {
  const token = await createOneTimeToken(user.id, 'EMAIL_VERIFICATION', VERIFY_TTL);
  const mail = emails.verifyEmail(user.name, `${env.CLIENT_URL}/verify-email?token=${token}`);
  await sendMail({ to: user.email, ...mail });
}

router.post(
  '/register',
  authLimiter,
  validate({ body: registerSchema }),
  ah(async (req, res) => {
    const body = req.body as z.infer<typeof registerSchema>;
    if (await prisma.user.findUnique({ where: { email: body.email } })) throw conflict('An account with this email already exists');
    if (body.username && (await prisma.user.findUnique({ where: { username: body.username } }))) {
      throw conflict('That username is taken');
    }
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        username: body.username ?? (await generateUsername(body.name)),
        passwordHash: await hashPassword(body.password),
        role: body.wantsToWrite ? 'AUTHOR' : 'READER',
        profile: { create: {} },
      },
      include: { profile: true },
    });
    await sendVerification(user);
    const { accessToken } = await issueSession(req, res, user);
    await audit(req, 'user.register', 'User', user.id);
    res.status(201).json({ user: serializeUser(user), accessToken });
  }),
);

router.post(
  '/login',
  authLimiter,
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) }) }),
  ah(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body.email }, include: { profile: true } });
    // Same message for unknown email and wrong password, to avoid account enumeration.
    if (!user?.passwordHash || !(await verifyPassword(req.body.password, user.passwordHash))) {
      throw unauthorized('Incorrect email or password');
    }
    if (user.isSuspended) throw forbidden('This account has been suspended');
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const { accessToken } = await issueSession(req, res, user);
    res.json({ user: serializeUser(user), accessToken });
  }),
);

const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;

router.post(
  '/google',
  authLimiter,
  validate({ body: z.object({ credential: z.string().min(20) }) }),
  ah(async (req, res) => {
    if (!googleClient) throw badRequest('Google sign-in is not configured on this server');
    let payload;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: env.GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    } catch {
      throw unauthorized('Google sign-in failed');
    }
    if (!payload?.email || !payload.sub) throw unauthorized('Google account has no email');
    if (!payload.email_verified) throw unauthorized('Your Google email is not verified');

    const email = payload.email.toLowerCase();
    let user = await prisma.user.findFirst({
      where: { OR: [{ googleId: payload.sub }, { email }] },
      include: { profile: true },
    });
    if (user) {
      if (user.isSuspended) throw forbidden('This account has been suspended');
      user = await prisma.user.update({
        where: { id: user.id },
        data: { googleId: payload.sub, emailVerified: true, lastLoginAt: new Date() },
        include: { profile: true },
      });
    } else {
      user = await prisma.user.create({
        data: {
          email,
          name: payload.name ?? email.split('@')[0],
          username: await generateUsername(payload.name ?? email.split('@')[0]),
          googleId: payload.sub,
          emailVerified: true,
          lastLoginAt: new Date(),
          profile: { create: { avatarUrl: payload.picture ?? null } },
        },
        include: { profile: true },
      });
      await audit(req, 'user.register.google', 'User', user.id);
    }
    const { accessToken } = await issueSession(req, res, user);
    res.json({ user: serializeUser(user), accessToken });
  }),
);

router.post(
  '/refresh',
  ah(async (req, res) => {
    res.json(await rotateSession(req, res));
  }),
);

router.post(
  '/logout',
  ah(async (req, res) => {
    await revokeCurrentSession(req);
    clearRefreshCookie(res);
    res.status(204).end();
  }),
);

router.post(
  '/logout-all',
  authenticate,
  ah(async (req, res) => {
    await prisma.userSession.updateMany({ where: { userId: req.user!.id, revokedAt: null }, data: { revokedAt: new Date() } });
    clearRefreshCookie(res);
    res.status(204).end();
  }),
);

router.get(
  '/me',
  authenticate,
  ah(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, include: { profile: true } });
    res.json({ user: serializeUser(user) });
  }),
);

router.get(
  '/sessions',
  authenticate,
  ah(async (req, res) => {
    const current = req.cookies?.[REFRESH_COOKIE] ? sha256(req.cookies[REFRESH_COOKIE]) : null;
    const sessions = await prisma.userSession.findMany({
      where: { userId: req.user!.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      sessions: sessions.map((s) => ({
        id: s.id,
        userAgent: s.userAgent,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        current: s.refreshTokenHash === current,
      })),
    });
  }),
);

router.delete(
  '/sessions/:id',
  authenticate,
  ah(async (req, res) => {
    const result = await prisma.userSession.updateMany({
      where: { id: req.params.id, userId: req.user!.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw notFound('Session not found');
    res.status(204).end();
  }),
);

router.post(
  '/verify-email',
  validate({ body: z.object({ token: z.string().min(10).max(200) }) }),
  ah(async (req, res) => {
    const record = await consumeOneTimeToken(req.body.token, 'EMAIL_VERIFICATION');
    if (!record) throw badRequest('This verification link is invalid or has expired');
    await prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } });
    await audit(null, 'user.verify_email', 'User', record.userId);
    res.json({ message: 'Email verified' });
  }),
);

router.post(
  '/resend-verification',
  authenticate,
  authLimiter,
  ah(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (user.emailVerified) throw badRequest('Your email is already verified');
    await sendVerification(user);
    res.json({ message: 'Verification email sent' });
  }),
);

router.post(
  '/forgot-password',
  authLimiter,
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email() }) }),
  ah(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { email: req.body.email } });
    if (user && !user.isSuspended) {
      const token = await createOneTimeToken(user.id, 'PASSWORD_RESET', RESET_TTL);
      const mail = emails.resetPassword(user.name, `${env.CLIENT_URL}/reset-password?token=${token}`);
      await sendMail({ to: user.email, ...mail });
    }
    // Always the same answer, whether or not the account exists.
    res.json({ message: 'If an account exists for that email, a reset link is on its way' });
  }),
);

router.post(
  '/reset-password',
  authLimiter,
  validate({ body: z.object({ token: z.string().min(10).max(200), password }) }),
  ah(async (req, res) => {
    const record = await consumeOneTimeToken(req.body.token, 'PASSWORD_RESET');
    if (!record) throw badRequest('This reset link is invalid or has expired');
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        // Reaching the inbox proves ownership of the email.
        data: { passwordHash: await hashPassword(req.body.password), emailVerified: true },
      }),
      prisma.userSession.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await audit(null, 'user.reset_password', 'User', record.userId);
    res.json({ message: 'Password updated, please sign in' });
  }),
);

router.patch(
  '/password',
  authenticate,
  validate({ body: z.object({ currentPassword: z.string().optional(), newPassword: password }) }),
  ah(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (user.passwordHash) {
      if (!req.body.currentPassword || !(await verifyPassword(req.body.currentPassword, user.passwordHash))) {
        throw badRequest('Current password is incorrect');
      }
    }
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(req.body.newPassword) } });
    // Sign out every other device.
    const current = req.cookies?.[REFRESH_COOKIE] ? sha256(req.cookies[REFRESH_COOKIE]) : '';
    await prisma.userSession.updateMany({
      where: { userId: user.id, revokedAt: null, NOT: { refreshTokenHash: current } },
      data: { revokedAt: new Date() },
    });
    await audit(req, 'user.change_password', 'User', user.id);
    res.json({ message: 'Password changed' });
  }),
);

export default router;
