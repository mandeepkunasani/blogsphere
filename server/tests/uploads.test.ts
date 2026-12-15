import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, auth, createArticle, createUser, request, resetDb } from './helpers.ts';
import { UPLOAD_DIR } from '../src/lib/storage.ts';

// A real 1×1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

describe('image uploads', () => {
  beforeEach(resetDb);
  afterAll(() => fs.rm(UPLOAD_DIR, { recursive: true, force: true }));

  it('uploads a cover image and replaces it', async () => {
    const { token } = await createUser('AUTHOR');
    const a = await createArticle(token);
    const first = await request(app).post(`/api/articles/${a.id}/cover`).set(auth(token)).attach('image', PNG, { filename: 'cover.png', contentType: 'image/png' });
    expect(first.status).toBe(200);
    expect(first.body.coverImageUrl).toMatch(/\/uploads\/covers\/[\w-]+\.png$/);
    const firstFile = path.join(UPLOAD_DIR, 'covers', path.basename(first.body.coverImageUrl));
    await expect(fs.stat(firstFile)).resolves.toBeTruthy();

    const second = await request(app).post(`/api/articles/${a.id}/cover`).set(auth(token)).attach('image', PNG, { filename: 'new.png', contentType: 'image/png' });
    expect(second.body.coverImageUrl).not.toBe(first.body.coverImageUrl);
    await expect(fs.stat(firstFile)).rejects.toThrow(); // old file removed
  });

  it('rejects files that only pretend to be images', async () => {
    const { token } = await createUser('AUTHOR');
    const res = await request(app).post('/api/uploads/image').set(auth(token)).attach('image', Buffer.from('<?php echo 1; ?>'), { filename: 'evil.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    const svg = await request(app).post('/api/uploads/image').set(auth(token)).attach('image', Buffer.from('<svg onload="x()"/>'), { filename: 'x.svg', contentType: 'image/svg+xml' });
    expect(svg.status).toBe(400);
  });

  it('rejects files over 5 MB and uploads from readers', async () => {
    const author = await createUser('AUTHOR');
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await request(app).post('/api/uploads/image').set(auth(author.token)).attach('image', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/5 MB/);
    const reader = await createUser('READER');
    expect((await request(app).post('/api/uploads/image').set(auth(reader.token)).attach('image', PNG, { filename: 'a.png', contentType: 'image/png' })).status).toBe(403);
  });

  it("won't let another author change someone's cover", async () => {
    const owner = await createUser('AUTHOR');
    const other = await createUser('AUTHOR');
    const a = await createArticle(owner.token);
    expect((await request(app).post(`/api/articles/${a.id}/cover`).set(auth(other.token)).attach('image', PNG, { filename: 'c.png', contentType: 'image/png' })).status).toBe(403);
  });
});
