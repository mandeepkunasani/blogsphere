import type { Request, Response } from 'express';
import { prisma, type User, type UserProfile, type TokenType } from '../../lib/prisma.ts';
import { randomToken, sha256 } from '../../lib/crypto.ts';
import { signAccessToken } from '../../lib/jwt.ts';
import { env, isProd } from '../../config/env.ts';
import { unauthorized } from '../../lib/errors.ts';
import { toSlug } from '../../lib/slug.ts';

export const REFRESH_COOKIE = 'bs_refresh';
const REFRESH_PATH = '/api/auth';

export function serializeUser(user: User & { profile?: UserProfile | null }) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerified,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
    profile: user.profile
      ? {
          bio: user.profile.bio,
          avatarUrl: user.profile.avatarUrl,
          website: user.profile.website,
          location: user.profile.location,
          twitter: user.profile.twitter,
          github: user.profile.github,
          emailNotifications: user.profile.emailNotifications,
        }
      : null,
  };
}

export async function generateUsername(seed: string) {
  const base = toSlug(seed).replace(/-/g, '').slice(0, 20) || 'writer';
  let candidate = base;
  for (let i = 0; i < 10; i++) {
    if (!(await prisma.user.findUnique({ where: { username: candidate }, select: { id: true } }))) return candidate;
    candidate = `${base}${Math.floor(Math.random() * 10_000)}`;
  }
  return `${base}${Date.now().toString(36)}`;
}

function cookieOptions(expires?: Date) {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE || isProd,
    sameSite: env.COOKIE_SAMESITE,
    path: REFRESH_PATH,
    expires,
  } as const;
}

export const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, cookieOptions());

/** Creates a new session (refresh token) in the given family and sets the cookie. */
export async function issueSession(req: Request, res: Response, user: User, familyId?: string) {
  const refreshToken = randomToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      familyId: familyId ?? randomToken(12),
      refreshTokenHash: sha256(refreshToken),
      userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
      ipAddress: req.ip ?? null,
      expiresAt,
    },
  });
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions(expiresAt));
  const accessToken = signAccessToken({ sub: user.id, role: user.role, verified: user.emailVerified });
  return { accessToken, session };
}

/**
 * Refresh-token rotation with reuse detection. A valid token is revoked and replaced.
 * If an already-revoked token is presented, it was stolen or replayed: the whole family is revoked.
 */
export async function rotateSession(req: Request, res: Response) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) throw unauthorized('No session');

  const session = await prisma.userSession.findUnique({
    where: { refreshTokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session) {
    clearRefreshCookie(res);
    throw unauthorized('Invalid session');
  }
  if (session.revokedAt) {
    await prisma.userSession.updateMany({
      where: { familyId: session.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    clearRefreshCookie(res);
    throw unauthorized('Session reuse detected, please sign in again');
  }
  if (session.expiresAt < new Date() || session.user.isSuspended) {
    await prisma.userSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    clearRefreshCookie(res);
    throw unauthorized('Session expired');
  }

  const { accessToken, session: next } = await issueSession(req, res, session.user, session.familyId);
  await prisma.userSession.update({
    where: { id: session.id },
    data: { revokedAt: new Date(), replacedById: next.id },
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, include: { profile: true } });
  return { accessToken, user: serializeUser(user) };
}

export async function revokeCurrentSession(req: Request) {
  const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) return;
  await prisma.userSession.updateMany({
    where: { refreshTokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function createOneTimeToken(userId: string, type: TokenType, ttlMs: number) {
  const token = randomToken(32);
  // Only one live token of each type per user.
  await prisma.verificationToken.deleteMany({ where: { userId, type, usedAt: null } });
  await prisma.verificationToken.create({
    data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return token;
}

export async function consumeOneTimeToken(token: string, type: TokenType) {
  const record = await prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
  if (!record || record.type !== type || record.usedAt || record.expiresAt < new Date()) return null;
  await prisma.verificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
  return record;
}
