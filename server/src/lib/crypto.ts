import crypto from 'node:crypto';

/** URL-safe random token (returned to the user once; only its hash is stored). */
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');
