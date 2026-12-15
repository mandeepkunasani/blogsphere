import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import { allowedOrigins, env, isTest } from './config/env.ts';
import { apiLimiter } from './middleware/rateLimit.ts';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.ts';
import { UPLOAD_DIR } from './lib/storage.ts';
import { prisma } from './lib/prisma.ts';
import authRoutes from './modules/auth/auth.routes.ts';
import userRoutes from './modules/users/users.routes.ts';
import articleRoutes from './modules/articles/articles.routes.ts';
import commentRoutes from './modules/comments/comments.routes.ts';
import searchRoutes from './modules/search/search.routes.ts';
import notificationRoutes from './modules/notifications/notifications.routes.ts';
import analyticsRoutes from './modules/analytics/analytics.routes.ts';
import adminRoutes from './modules/admin/admin.routes.ts';
import reportRoutes from './modules/reports/reports.routes.ts';
import newsletterRoutes, { newsletterAdminRouter } from './modules/newsletter/newsletter.routes.ts';
import uploadRoutes from './modules/uploads/uploads.routes.ts';
import seoRoutes from './modules/seo/seo.routes.ts';
import { categoriesRouter, tagsRouter } from './modules/taxonomy/taxonomy.routes.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // uploaded images are shown on the client origin
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], imgSrc: ["'self'"] } },
    }),
  );
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });

  // Local upload fallback (when Cloudinary isn't configured).
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', index: false, dotfiles: 'deny', setHeaders: (res) => res.set('X-Content-Type-Options', 'nosniff') }));
  app.use('/', seoRoutes);

  const api = express.Router();
  if (!isTest) api.use(apiLimiter);
  api.use('/auth', authRoutes);
  api.use('/users', userRoutes);
  api.use('/articles', articleRoutes);
  api.use('/comments', commentRoutes);
  api.use('/search', searchRoutes);
  api.use('/notifications', notificationRoutes);
  api.use('/analytics', analyticsRoutes);
  api.use('/admin/newsletter', newsletterAdminRouter);
  api.use('/admin', adminRoutes);
  api.use('/reports', reportRoutes);
  api.use('/newsletter', newsletterRoutes);
  api.use('/uploads', uploadRoutes);
  api.use('/categories', categoriesRouter);
  api.use('/tags', tagsRouter);
  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

