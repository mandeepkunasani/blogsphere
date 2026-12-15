import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { env, cloudinaryEnabled } from '../config/env.ts';
import { badRequest } from './errors.ts';

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: 'image/jpeg', ext: 'jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: 'png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/gif', ext: 'gif', test: (b) => b.subarray(0, 6).toString('ascii').startsWith('GIF8') },
  { mime: 'image/webp', ext: 'webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];

/** Detect the real image type from magic bytes — the client-sent MIME type is not trusted. */
export function detectImage(buffer: Buffer) {
  return SIGNATURES.find((s) => s.test(buffer)) ?? null;
}

export interface StoredImage {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
}

export async function storeImage(buffer: Buffer, folder: 'covers' | 'content' | 'avatars'): Promise<StoredImage> {
  const kind = detectImage(buffer);
  if (!kind) throw badRequest('Only JPEG, PNG, GIF and WebP images are allowed');

  if (cloudinaryEnabled) {
    const result = await new Promise<{ secure_url: string; public_id: string; width: number; height: number }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `${env.CLOUDINARY_FOLDER}/${folder}`,
            resource_type: 'image',
            allowed_formats: ['jpg', 'png', 'gif', 'webp'],
            transformation: [{ width: 2000, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
          },
          (err, res) => (err || !res ? reject(err ?? new Error('Upload failed')) : resolve(res as never)),
        );
        stream.end(buffer);
      },
    );
    return { url: result.secure_url, publicId: result.public_id, width: result.width, height: result.height };
  }

  // Local fallback for development: random file name, served from /uploads.
  const dir = path.join(UPLOAD_DIR, folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${kind.ext}`;
  await fs.writeFile(path.join(dir, name), buffer);
  return { url: `${env.API_URL}/uploads/${folder}/${name}`, publicId: `local:${folder}/${name}` };
}

export async function deleteImage(publicId?: string | null) {
  if (!publicId) return;
  try {
    if (publicId.startsWith('local:')) {
      const rel = publicId.slice(6);
      if (rel.includes('..')) return;
      await fs.unlink(path.join(UPLOAD_DIR, rel));
    } else if (cloudinaryEnabled) {
      await cloudinary.uploader.destroy(publicId);
    }
  } catch {
    /* already gone */
  }
}
