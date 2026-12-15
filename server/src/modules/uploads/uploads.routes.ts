import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth.ts';
import { ah } from '../../middleware/validate.ts';
import { imageUpload } from '../../middleware/upload.ts';
import { uploadLimiter } from '../../middleware/rateLimit.ts';
import { badRequest } from '../../lib/errors.ts';
import { storeImage } from '../../lib/storage.ts';

const router = Router();

/** Inline images for the article editor. */
router.post('/image', authenticate, requireRole('AUTHOR'), uploadLimiter, imageUpload, ah(async (req, res) => {
  if (!req.file) throw badRequest('Choose an image to upload');
  const stored = await storeImage(req.file.buffer, 'content');
  res.status(201).json({ url: stored.url, width: stored.width, height: stored.height });
}));

export default router;
