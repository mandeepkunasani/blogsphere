import slugify from 'slugify';
import crypto from 'node:crypto';

export const toSlug = (text: string) =>
  slugify(text, { lower: true, strict: true, trim: true }).slice(0, 80).replace(/-+$/, '') || 'untitled';

/** Returns a slug unique according to `exists`, appending a short suffix when taken. */
export async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>) {
  const root = toSlug(base);
  if (!(await exists(root))) return root;
  for (let i = 0; i < 5; i++) {
    const candidate = `${root}-${crypto.randomBytes(3).toString('hex')}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}
