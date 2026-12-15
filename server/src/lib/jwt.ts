import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.ts';
import type { Role } from '../generated/prisma/client.ts';

export interface AccessPayload {
  sub: string;
  role: Role;
  verified: boolean;
}

export function signAccessToken(payload: AccessPayload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'blogsphere',
    audience: 'blogsphere-api',
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'blogsphere',
    audience: 'blogsphere-api',
    algorithms: ['HS256'],
  }) as AccessPayload;
}
