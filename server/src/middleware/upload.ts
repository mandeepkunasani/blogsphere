import multer from 'multer';
import { MAX_UPLOAD_BYTES } from '../lib/storage.ts';
import { badRequest } from '../lib/errors.ts';

const ALLOWED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/** In-memory upload; the bytes are re-checked by magic number in storeImage(). */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(badRequest('Only JPEG, PNG, GIF and WebP images are allowed'));
  },
}).single('image');
