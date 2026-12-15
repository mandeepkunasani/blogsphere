import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.ts';
import { authenticate, optionalAuth, requireRole } from '../../middleware/auth.ts';
import { validate, ah, parsedQuery } from '../../middleware/validate.ts';
import { authLimiter } from '../../middleware/rateLimit.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { randomToken, sha256 } from '../../lib/crypto.ts';
import { emails, sendMail } from '../../lib/mailer.ts';
import { env } from '../../config/env.ts';
import { paginationSchema, pageMeta } from '../../lib/pagination.ts';
import { sanitizeArticleHtml } from '../../lib/content.ts';
import { audit } from '../../lib/audit.ts';

const router = Router();

/** Double opt-in: subscribing sends a confirmation link; nothing is mailed until it is clicked. */
router.post('/subscribe', authLimiter, optionalAuth, validate({
  body: z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email'), consent: z.literal(true, { errorMap: () => ({ message: 'Please agree to receive the newsletter' }) }) }),
}), ah(async (req, res) => {
  const { email } = req.body;
  const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } });
  if (existing?.status === 'ACTIVE') return res.json({ status: 'ACTIVE', message: "You're already subscribed" });

  const token = randomToken(24);
  const linkedUser = req.user ? await prisma.user.findUnique({ where: { id: req.user.id }, select: { id: true, email: true } }) : null;
  // Link the subscription to the signed-in account when it's for that account's own email.
  let userId: string | undefined;
  if (linkedUser && linkedUser.email === email) {
    const other = await prisma.newsletterSubscriber.findFirst({ where: { userId: linkedUser.id, NOT: { email } } });
    if (!other) userId = linkedUser.id;
  }
  await prisma.newsletterSubscriber.upsert({
    where: { email },
    create: { email, userId, status: 'PENDING', confirmTokenHash: sha256(token), unsubscribeToken: randomToken(24), consentAt: new Date() },
    update: { status: 'PENDING', confirmTokenHash: sha256(token), consentAt: new Date(), unsubscribedAt: null },
  });
  const mail = emails.newsletterConfirm(`${env.CLIENT_URL}/newsletter/confirm?token=${token}`);
  await sendMail({ to: email, ...mail });
  res.status(202).json({ status: 'PENDING', message: 'Check your inbox to confirm your subscription' });
}));

router.post('/confirm', validate({ body: z.object({ token: z.string().min(10).max(200) }) }), ah(async (req, res) => {
  const sub = await prisma.newsletterSubscriber.findUnique({ where: { confirmTokenHash: sha256(req.body.token) } });
  if (!sub) throw badRequest('This confirmation link is invalid or was already used');
  await prisma.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: 'ACTIVE', confirmedAt: new Date(), confirmTokenHash: null } });
  res.json({ message: 'Subscription confirmed' });
}));

router.post('/unsubscribe', validate({ body: z.object({ token: z.string().min(10).max(200) }) }), ah(async (req, res) => {
  const sub = await prisma.newsletterSubscriber.findUnique({ where: { unsubscribeToken: req.body.token } });
  if (!sub) throw notFound('Subscription not found');
  if (sub.status !== 'UNSUBSCRIBED') {
    await prisma.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date(), confirmTokenHash: null } });
  }
  res.json({ message: "You've been unsubscribed" });
}));

router.get('/me', authenticate, ah(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { email: true } });
  const sub = await prisma.newsletterSubscriber.findUnique({ where: { email: user.email }, select: { status: true, unsubscribeToken: true } });
  res.json({ status: sub?.status ?? null, unsubscribeToken: sub?.status === 'ACTIVE' ? sub.unsubscribeToken : null });
}));

// ───────── Admin ─────────
const admin = Router();
admin.use(authenticate, requireRole('ADMIN'));

const subQuery = paginationSchema.extend({ status: z.enum(['PENDING', 'ACTIVE', 'UNSUBSCRIBED']).optional(), q: z.string().trim().max(100).optional() });

admin.get('/subscribers', validate({ query: subQuery }), ah(async (req, res) => {
  const q = parsedQuery(req, subQuery);
  const where = { ...(q.status && { status: q.status }), ...(q.q && { email: { contains: q.q, mode: 'insensitive' as const } }) };
  const [total, items, counts] = await Promise.all([
    prisma.newsletterSubscriber.count({ where }),
    prisma.newsletterSubscriber.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit, select: { id: true, email: true, status: true, consentAt: true, confirmedAt: true, unsubscribedAt: true, createdAt: true } }),
    prisma.newsletterSubscriber.groupBy({ by: ['status'], _count: true }),
  ]);
  res.json({ items, meta: pageMeta(total, q.page, q.limit), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
}));

admin.delete('/subscribers/:id', ah(async (req, res) => {
  const sub = await prisma.newsletterSubscriber.delete({ where: { id: String(req.params.id) } });
  await audit(req, 'newsletter.subscriber.delete', 'NewsletterSubscriber', sub.id);
  res.status(204).end();
}));

admin.get('/campaigns', ah(async (_req, res) => {
  const items = await prisma.newsletterCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 50, include: { createdBy: { select: { name: true } } } });
  res.json({ items });
}));

/** Builds a "latest articles" announcement from what was published since the last sent campaign. */
admin.get('/campaigns/latest-draft', ah(async (_req, res) => {
  const last = await prisma.newsletterCampaign.findFirst({ where: { status: 'SENT' }, orderBy: { sentAt: 'desc' } });
  const articles = await prisma.article.findMany({
    where: { status: 'PUBLISHED', ...(last?.sentAt && { publishedAt: { gt: last.sentAt } }) },
    orderBy: { publishedAt: 'desc' }, take: 6,
    select: { title: true, slug: true, excerpt: true, author: { select: { name: true } } },
  });
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const bodyHtml = articles.length
    ? `<p>Here's what's new on BlogSphere:</p>` + articles.map((a) =>
        `<h3><a href="${env.CLIENT_URL}/article/${a.slug}">${esc(a.title)}</a></h3><p>${esc(a.excerpt ?? '')}<br><em>by ${esc(a.author.name)}</em></p>`).join('')
    : '<p>No new articles since the last newsletter.</p>';
  res.json({ subject: `New on BlogSphere: ${articles[0]?.title ?? 'this week'}`, bodyHtml, articleCount: articles.length });
}));

const campaignBody = z.object({ subject: z.string().trim().min(3).max(150), bodyHtml: z.string().min(1).max(100_000) });

admin.post('/campaigns', validate({ body: campaignBody }), ah(async (req, res) => {
  const campaign = await prisma.newsletterCampaign.create({ data: { subject: req.body.subject, bodyHtml: sanitizeArticleHtml(req.body.bodyHtml), createdById: req.user!.id } });
  res.status(201).json({ campaign });
}));

admin.patch('/campaigns/:id', validate({ body: campaignBody.partial() }), ah(async (req, res) => {
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: String(req.params.id) } });
  if (!c) throw notFound('Campaign not found');
  if (c.status !== 'DRAFT') throw badRequest('Sent campaigns cannot be edited');
  const campaign = await prisma.newsletterCampaign.update({ where: { id: c.id }, data: { ...req.body, ...(req.body.bodyHtml && { bodyHtml: sanitizeArticleHtml(req.body.bodyHtml) }) } });
  res.json({ campaign });
}));

admin.delete('/campaigns/:id', ah(async (req, res) => {
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: String(req.params.id) } });
  if (!c) throw notFound('Campaign not found');
  if (c.status !== 'DRAFT') throw badRequest('Sent campaigns are kept for the record');
  await prisma.newsletterCampaign.delete({ where: { id: c.id } });
  res.status(204).end();
}));

/** Sends to ACTIVE subscribers only; every email carries that subscriber's unsubscribe link. */
admin.post('/campaigns/:id/send', ah(async (req, res) => {
  const c = await prisma.newsletterCampaign.findUnique({ where: { id: String(req.params.id) } });
  if (!c) throw notFound('Campaign not found');
  if (c.status !== 'DRAFT') throw badRequest('This campaign was already sent');
  const recipients = await prisma.newsletterSubscriber.findMany({ where: { status: 'ACTIVE' }, select: { email: true, unsubscribeToken: true } });
  if (!recipients.length) throw badRequest('There are no confirmed subscribers yet');
  await prisma.newsletterCampaign.update({ where: { id: c.id }, data: { status: 'SENDING', recipientCount: recipients.length } });
  await audit(req, 'newsletter.campaign.send', 'NewsletterCampaign', c.id, { recipients: recipients.length });

  let sent = 0;
  for (const r of recipients) {
    const mail = emails.campaign(c.subject, c.bodyHtml, `${env.CLIENT_URL}/newsletter/unsubscribe?token=${r.unsubscribeToken}`);
    try {
      await sendMail({ to: r.email, ...mail });
      sent++;
    } catch {
      /* counted as not sent */
    }
  }
  const campaign = await prisma.newsletterCampaign.update({
    where: { id: c.id },
    data: { status: sent ? 'SENT' : 'FAILED', sentCount: sent, sentAt: new Date() },
  });
  res.json({ campaign });
}));

export { admin as newsletterAdminRouter };
export default router;
