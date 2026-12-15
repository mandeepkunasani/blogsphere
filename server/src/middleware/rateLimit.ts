import { rateLimit } from 'express-rate-limit';
import { isTest } from '../config/env.ts';

const make = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => isTest,
    message: { error: { code: 'RATE_LIMITED', message } },
  });

export const apiLimiter = make(15 * 60 * 1000, 600, 'Too many requests, please slow down');
export const authLimiter = make(15 * 60 * 1000, 25, 'Too many attempts, please try again in a few minutes');
export const writeLimiter = make(10 * 60 * 1000, 60, 'You are doing that too often');
export const uploadLimiter = make(60 * 60 * 1000, 60, 'Upload limit reached, try again later');
