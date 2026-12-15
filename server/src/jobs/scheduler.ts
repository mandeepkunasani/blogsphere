import cron from 'node-cron';
import { prisma } from '../lib/prisma.ts';
import { notify } from '../lib/notify.ts';
import { audit } from '../lib/audit.ts';

/** Publishes every SCHEDULED article whose time has come. Safe to run concurrently. */
export async function publishDueArticles(now = new Date()) {
  const due = await prisma.article.findMany({
    where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
    select: { id: true, title: true, slug: true, authorId: true, scheduledAt: true },
  });
  let published = 0;
  for (const a of due) {
    // Conditional update, so two instances never publish (and notify) the same article twice.
    const { count } = await prisma.article.updateMany({
      where: { id: a.id, status: 'SCHEDULED' },
      data: { status: 'PUBLISHED', publishedAt: a.scheduledAt ?? now },
    });
    if (!count) continue;
    published++;
    await audit(null, 'article.scheduled_publish', 'Article', a.id);
    await notify({ userId: a.authorId, type: 'ARTICLE_PUBLISHED', articleId: a.id, message: `Your scheduled article “${a.title}” is now live`, link: `/article/${a.slug}` });
  }
  return published;
}

/** Removes expired sessions and one-time tokens. */
export async function cleanupExpired() {
  const cutoff = new Date(Date.now() - 7 * 86_400_000);
  await prisma.userSession.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: cutoff } }] } });
  await prisma.verificationToken.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { usedAt: { lt: cutoff } }] } });
}

export function startScheduler() {
  cron.schedule('* * * * *', () => {
    publishDueArticles().catch((err) => console.error('scheduler: publish failed', err));
  });
  cron.schedule('17 3 * * *', () => {
    cleanupExpired().catch((err) => console.error('scheduler: cleanup failed', err));
  });
  console.info('⏱  Scheduler running (publishes scheduled articles every minute)');
}
