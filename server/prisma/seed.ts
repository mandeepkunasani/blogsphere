/**
 * Seeds a demo BlogSphere: demo accounts, categories, articles in every status, and
 * engagement events (views, likes, comments, follows) spread over the last 90 days so
 * the analytics dashboards have real rows to aggregate.
 *
 * Run: npm run db:seed   (wipes existing data first)
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type DeviceType, type Role } from '../src/generated/prisma/client.ts';
import { makeExcerpt, processArticleContent } from '../src/lib/content.ts';
import { toSlug } from '../src/lib/slug.ts';
import { articles, categories, commentPool, replyPool } from './seed-data.ts';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

export const DEMO_PASSWORD = 'Password123';

// Deterministic pseudo-random numbers, so every seed produces the same demo.
let state = 42;
const rand = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const daysAgo = (d: number, jitterHours = 0) => new Date(Date.now() - d * 86_400_000 - Math.floor(rand() * jitterHours * 3_600_000));

async function wipe() {
  // Order matters only where cascades don't cover it.
  await prisma.$transaction([
    prisma.auditLog.deleteMany(), prisma.notification.deleteMany(), prisma.articleReport.deleteMany(),
    prisma.newsletterCampaign.deleteMany(), prisma.newsletterSubscriber.deleteMany(), prisma.searchHistory.deleteMany(),
    prisma.commentLike.deleteMany(), prisma.comment.deleteMany(), prisma.articleView.deleteMany(),
    prisma.articleLike.deleteMany(), prisma.bookmark.deleteMany(), prisma.articleTag.deleteMany(),
    prisma.articleRevision.deleteMany(), prisma.article.deleteMany(), prisma.tag.deleteMany(), prisma.category.deleteMany(),
    prisma.follow.deleteMany(), prisma.userSession.deleteMany(), prisma.verificationToken.deleteMany(),
    prisma.userProfile.deleteMany(), prisma.user.deleteMany(),
  ]);
}

async function main() {
  console.log('🌱 Seeding BlogSphere…');
  await wipe();
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const people: { key: string; name: string; email: string; username: string; role: Role; bio: string; avatar: string }[] = [
    { key: 'admin', name: 'Ava Admin', email: 'admin@blogsphere.dev', username: 'admin', role: 'ADMIN', bio: 'Keeps the lights on at BlogSphere.', avatar: 'https://i.pravatar.cc/240?img=47' },
    { key: 'editor', name: 'Ethan Editor', email: 'editor@blogsphere.dev', username: 'ethan', role: 'EDITOR', bio: 'Managing editor. Reviews every submission with a red pen and a kind heart.', avatar: 'https://i.pravatar.cc/240?img=12' },
    { key: 'maya', name: 'Maya Chen', email: 'maya@blogsphere.dev', username: 'mayachen', role: 'AUTHOR', bio: 'Product designer writing about typography, interfaces and focus.', avatar: 'https://i.pravatar.cc/240?img=32' },
    { key: 'arjun', name: 'Arjun Rao', email: 'arjun@blogsphere.dev', username: 'arjunrao', role: 'AUTHOR', bio: 'Backend engineer. Postgres enthusiast. Prefers boring technology.', avatar: 'https://i.pravatar.cc/240?img=68' },
    { key: 'lena', name: 'Lena Ortiz', email: 'lena@blogsphere.dev', username: 'lenaortiz', role: 'AUTHOR', bio: 'ML engineer and student mentor. Writes about shipping models.', avatar: 'https://i.pravatar.cc/240?img=45' },
    { key: 'reader', name: 'Riya Reader', email: 'reader@blogsphere.dev', username: 'riya', role: 'READER', bio: 'Reading everything about design and code.', avatar: 'https://i.pravatar.cc/240?img=5' },
  ];
  const readerNames = ['Noah Kim', 'Priya Nair', 'Lucas Silva', 'Emma Novak', 'Kenji Sato', 'Zara Ahmed', 'Omar Haddad', 'Sofia Rossi', 'Daniel Park', 'Aisha Bello', 'Leo Martin', 'Hana Ito'];
  readerNames.forEach((name, i) =>
    people.push({ key: `r${i}`, name, email: `${toSlug(name).replace(/-/g, '.')}@example.com`, username: toSlug(name).replace(/-/g, ''), role: 'READER', bio: '', avatar: `https://i.pravatar.cc/240?img=${i + 13}` }),
  );

  const users: Record<string, { id: string }> = {};
  for (const [i, u] of people.entries()) {
    users[u.key] = await prisma.user.create({
      data: {
        name: u.name, email: u.email, username: u.username, role: u.role, passwordHash, emailVerified: true,
        createdAt: daysAgo(120 - i * 6),
        profile: { create: { bio: u.bio || null, avatarUrl: u.avatar, website: u.role === 'AUTHOR' ? `https://${u.username}.dev` : null } },
      },
      select: { id: true },
    });
  }
  const readers = people.filter((p) => p.role === 'READER').map((p) => users[p.key].id);
  const everyone = Object.values(users).map((u) => u.id);

  const cats: Record<string, string> = {};
  for (const c of categories) cats[c.name] = (await prisma.category.create({ data: { ...c, slug: toSlug(c.name) } })).id;

  const tagIds = new Map<string, string>();
  const tagId = async (name: string) => {
    if (!tagIds.has(name)) tagIds.set(name, (await prisma.tag.create({ data: { name, slug: toSlug(name) } })).id);
    return tagIds.get(name)!;
  };

  const published: { id: string; authorId: string; publishedAt: Date; slug: string; title: string; popularity: number }[] = [];
  for (const a of articles) {
    const status = a.status ?? 'PUBLISHED';
    const computed = processArticleContent(a.body);
    const authorId = users[a.author].id;
    const publishedAt = status === 'PUBLISHED' ? daysAgo(a.daysAgo, 6) : null;
    const created = await prisma.article.create({
      data: {
        title: a.title, slug: toSlug(a.title), excerpt: a.excerpt || makeExcerpt(computed.contentText), ...computed,
        content: undefined, coverImageUrl: a.cover, status, authorId, categoryId: cats[a.category], featured: Boolean(a.featured),
        publishedAt, createdAt: daysAgo(Math.max(a.daysAgo, 0) + 2),
        submittedAt: status === 'DRAFT' ? null : daysAgo(Math.max(a.daysAgo, 0) + 1),
        scheduledAt: status === 'SCHEDULED' ? new Date(Date.now() + 3 * 86_400_000) : null,
        rejectionReason: status === 'REJECTED' ? 'Each tip needs an example or a source. Please expand and resubmit.' : null,
        metaDescription: a.excerpt.slice(0, 160),
        tags: { create: await Promise.all(a.tags.map(async (t) => ({ tagId: await tagId(t) }))) },
        revisions: { create: { version: 1, title: a.title, excerpt: a.excerpt, contentHtml: computed.contentHtml, createdById: authorId } },
      },
    });
    if (status === 'PUBLISHED') published.push({ id: created.id, authorId, publishedAt: publishedAt!, slug: created.slug, title: created.title, popularity: a.featured ? 3 : 1 + rand() * 1.5 });
  }

  // ── Views: realistic, decaying with article age; no raw IPs, hashed visitor ids. ──
  const devices: DeviceType[] = ['DESKTOP', 'DESKTOP', 'DESKTOP', 'MOBILE', 'MOBILE', 'TABLET'];
  const referrers = [null, null, null, 'google.com', 'google.com', 'twitter.com', 'linkedin.com', 'news.ycombinator.com', 'reddit.com', 'dev.to'];
  let totalViews = 0;
  for (const art of published) {
    const ageDays = Math.max(1, Math.floor((Date.now() - art.publishedAt.getTime()) / 86_400_000));
    const views: { articleId: string; userId: string | null; visitorHash: string; device: DeviceType; referrer: string | null; createdAt: Date }[] = [];
    for (let d = 0; d <= ageDays; d++) {
      const daily = Math.round((art.popularity * 28) / (1 + d * 0.35) + rand() * 4);
      for (let i = 0; i < daily; i++) {
        const createdAt = new Date(art.publishedAt.getTime() + d * 86_400_000 + Math.floor(rand() * 86_400_000));
        if (createdAt > new Date()) continue;
        const signedIn = rand() < 0.2;
        views.push({
          articleId: art.id,
          userId: signedIn ? pick(readers) : null,
          visitorHash: crypto.createHash('sha256').update(`seed:${art.id}:${d}:${Math.floor(rand() * 400)}`).digest('hex'),
          device: pick(devices), referrer: pick(referrers), createdAt,
        });
      }
    }
    await prisma.articleView.createMany({ data: views });
    await prisma.article.update({ where: { id: art.id }, data: { viewCount: views.length } });
    totalViews += views.length;
  }

  // ── Likes, bookmarks, comments (with replies), comment likes ──
  for (const art of published) {
    const likers = readers.filter(() => rand() < 0.35 * art.popularity);
    const bookmarkers = readers.filter(() => rand() < 0.2 * art.popularity);
    const sinceDays = (Date.now() - art.publishedAt.getTime()) / 86_400_000;
    const when = () => new Date(art.publishedAt.getTime() + rand() * sinceDays * 86_400_000);
    await prisma.articleLike.createMany({ data: likers.map((userId) => ({ userId, articleId: art.id, createdAt: when() })) });
    await prisma.bookmark.createMany({ data: bookmarkers.map((userId) => ({ userId, articleId: art.id, createdAt: when() })) });

    let commentCount = 0;
    const nComments = Math.floor(rand() * 4 * art.popularity);
    for (let i = 0; i < nComments; i++) {
      const author = pick(readers);
      const c = await prisma.comment.create({ data: { articleId: art.id, authorId: author, content: pick(commentPool), createdAt: when(), likeCount: 0 } });
      commentCount++;
      if (rand() < 0.5) {
        await prisma.comment.create({ data: { articleId: art.id, authorId: art.authorId, parentId: c.id, content: pick(replyPool), createdAt: new Date(c.createdAt.getTime() + 3_600_000) } });
        commentCount++;
      }
      const cl = readers.filter((r) => r !== author && rand() < 0.25);
      if (cl.length) {
        await prisma.commentLike.createMany({ data: cl.map((userId) => ({ userId, commentId: c.id })) });
        await prisma.comment.update({ where: { id: c.id }, data: { likeCount: cl.length } });
      }
    }
    await prisma.article.update({ where: { id: art.id }, data: { likeCount: likers.length, bookmarkCount: bookmarkers.length, commentCount } });
  }

  // ── Follows ──
  const authorIds = [users.maya.id, users.arjun.id, users.lena.id, users.editor.id];
  const follows: { followerId: string; followingId: string; createdAt: Date }[] = [];
  for (const follower of everyone) {
    for (const following of authorIds) {
      if (follower !== following && rand() < 0.55) follows.push({ followerId: follower, followingId: following, createdAt: daysAgo(Math.floor(rand() * 80)) });
    }
  }
  await prisma.follow.createMany({ data: follows, skipDuplicates: true });

  // ── Notifications for the demo author so the bell isn't empty ──
  const maya = users.maya.id;
  const mayaArticle = published.find((a) => a.authorId === maya)!;
  await prisma.notification.createMany({
    data: [
      { userId: maya, type: 'NEW_FOLLOWER', actorId: users.reader.id, message: 'Riya Reader started following you', createdAt: daysAgo(0, 3) },
      { userId: maya, type: 'ARTICLE_LIKE', actorId: users.r0.id, articleId: mayaArticle.id, message: `Noah Kim liked “${mayaArticle.title}”`, createdAt: daysAgo(0, 8) },
      { userId: maya, type: 'NEW_COMMENT', actorId: users.r1.id, articleId: mayaArticle.id, message: `Priya Nair commented on “${mayaArticle.title}”`, createdAt: daysAgo(1, 5) },
      { userId: maya, type: 'ARTICLE_APPROVED', actorId: users.editor.id, articleId: mayaArticle.id, message: `“${mayaArticle.title}” was approved and is now live`, createdAt: daysAgo(4), readAt: daysAgo(3) },
    ],
  });

  // ── Newsletter, a report and a few audit entries ──
  await prisma.newsletterSubscriber.createMany({
    data: readers.slice(0, 9).map((_, i) => ({
      email: `subscriber${i + 1}@example.com`, status: i < 7 ? 'ACTIVE' : 'PENDING', unsubscribeToken: crypto.randomBytes(18).toString('base64url'),
      consentAt: daysAgo(30 - i), confirmedAt: i < 7 ? daysAgo(29 - i) : null,
    })),
  });
  const spamTarget = published[published.length - 1];
  const spam = await prisma.comment.create({ data: { articleId: spamTarget.id, authorId: users.r11.id, content: 'Buy followers cheap!!! visit my profile', createdAt: daysAgo(1) } });
  await prisma.article.update({ where: { id: spamTarget.id }, data: { commentCount: { increment: 1 } } });
  await prisma.articleReport.create({ data: { articleId: spamTarget.id, commentId: spam.id, reporterId: users.reader.id, reason: 'SPAM', details: 'Obvious spam link', createdAt: daysAgo(0, 10) } });
  await prisma.auditLog.createMany({
    data: [
      { actorId: users.editor.id, action: 'article.approve', entityType: 'Article', entityId: mayaArticle.id, createdAt: daysAgo(4) },
      { actorId: users.admin.id, action: 'category.create', entityType: 'Category', entityId: cats.Engineering, metadata: { name: 'Engineering' }, createdAt: daysAgo(100) },
    ],
  });

  console.log(`✅ Seeded ${people.length} users, ${articles.length} articles (${published.length} published), ${totalViews} views.`);
  console.log(`\n   Demo accounts (password: ${DEMO_PASSWORD})`);
  for (const p of people.slice(0, 6)) console.log(`   • ${p.role.padEnd(7)} ${p.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
