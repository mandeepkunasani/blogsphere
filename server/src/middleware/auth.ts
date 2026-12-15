import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../lib/jwt.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';
import { prisma, type Role } from '../lib/prisma.ts';

export interface AuthUser {
  id: string;
  role: Role;
  emailVerified: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const ROLE_RANK: Record<Role, number> = { READER: 0, AUTHOR: 1, EDITOR: 2, ADMIN: 3 };
export const hasRole = (role: Role, min: Role) => ROLE_RANK[role] >= ROLE_RANK[min];

function readToken(req: Request) {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
}

/**
 * Verifies the access token and re-reads role / suspension from the database, so a role change
 * or suspension takes effect immediately instead of when the token expires.
 */
async function resolveUser(token: string): Promise<AuthUser> {
  let sub: string;
  try {
    sub = verifyAccessToken(token).sub;
  } catch {
    throw unauthorized('Session expired, please sign in again');
  }
  const user = await prisma.user.findUnique({
    where: { id: sub },
    select: { id: true, role: true, emailVerified: true, isSuspended: true },
  });
  if (!user) throw unauthorized('Account not found');
  if (user.isSuspended) throw forbidden('This account has been suspended');
  return { id: user.id, role: user.role, emailVerified: user.emailVerified };
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = readToken(req);
    if (!token) throw unauthorized();
    req.user = await resolveUser(token);
    next();
  } catch (err) {
    next(err);
  }
}

/** Attaches req.user when a valid token is present; never rejects. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readToken(req);
  if (token) {
    try {
      req.user = await resolveUser(token);
    } catch {
      /* treat as anonymous */
    }
  }
  next();
}

export const requireRole =
  (min: Role) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!hasRole(req.user.role, min)) return next(forbidden());
    next();
  };

export function requireVerified(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (!req.user.emailVerified) return next(forbidden('Please verify your email address first'));
  next();
}
