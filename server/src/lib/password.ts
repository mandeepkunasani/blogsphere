import bcrypt from 'bcryptjs';
import { isTest } from '../config/env.ts';

const ROUNDS = isTest ? 4 : 12;

export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);
