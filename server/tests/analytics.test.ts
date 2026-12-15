import { beforeEach, describe, expect, it } from 'vitest';
import { app, auth, createArticle, createUser, prisma, request, resetDb } from './helpers.ts';
import { computeAnalytics } from '../src/modules/analytics/analytics.service.ts';
import { deviceFromUA, referrerHost, visitorHash } from '../src/lib/analytics.ts';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';

describe('analytics', () => {
  beforeEach(resetDb);

  it('counts views once per visitor per 30 minutes, ignoring bots and the author', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const a = await createArticle(author.token, {}, editor.token);
    const view = (ua: string, extra: Record<string, string> = {}) => request(app).post(`/api/articles/${a.id}/view`).set('User-Agent', ua).set(extra).send({ referrer: 'https://www.google.com/search?q=x' });

    expect((await view(CHROME)).body.counted).toBe(true);
    expect((await view(CHROME)).body.counted).toBe(false); // same visitor, too soon
    expect((await view(IPHONE)).body.counted).toBe(true);
    expect((await view('Googlebot/2.1')).body.counted).toBe(false);
    expect((await view(CHROME, auth(author.token))).body.counted).toBe(false);

    const stored = await prisma.articleView.findMany();
    expect(stored).toHaveLength(2);
    expect(stored.map((v) => v.device).sort()).toEqual(['DESKTOP', 'MOBILE']);
    expect(stored[0].referrer).toBe('google.com');
    expect(JSON.stringify(stored)).not.toMatch(/127\.0\.0\.1|::1|::ffff/); // no raw IPs stored
    expect((await prisma.article.findUniqueOrThrow({ where: { id: a.id } })).viewCount).toBe(2);
  });

  it('computes range totals, unique readers, engagement and daily series from events', async () => {
    const author = await createUser('AUTHOR');
    const editor = await createUser('EDITOR');
    const reader = await createUser('READER');
    const mine = await createArticle(author.token, { title: 'Mine' }, editor.token);
    const theirs = await createArticle(editor.token, { title: 'Theirs' }, editor.token);
    const day = (d: number) => new Date(Date.now() - d * 86_400_000);
    await prisma.articleView.createMany({
      data: [
        { articleId: mine.id, visitorHash: 'v1', createdAt: day(1), device: 'DESKTOP', referrer: 'google.com' },
        { articleId: mine.id, visitorHash: 'v1', createdAt: day(2), device: 'DESKTOP' },
        { articleId: mine.id, visitorHash: 'v2', createdAt: day(2), device: 'MOBILE' },
        { articleId: mine.id, visitorHash: 'v3', userId: reader.user.id, createdAt: day(20), device: 'TABLET' },
        { articleId: mine.id, visitorHash: 'old', createdAt: day(100) },
        { articleId: theirs.id, visitorHash: 'v9', createdAt: day(1) },
      ],
    });
    await prisma.articleLike.create({ data: { userId: reader.user.id, articleId: mine.id, createdAt: day(1) } });
    await prisma.bookmark.create({ data: { userId: reader.user.id, articleId: mine.id, createdAt: day(1) } });

    const end = new Date();
    const week = await computeAnalytics({ authorId: author.user.id, start: day(6), end });
    expect(week.totals).toMatchObject({ views: 3, uniqueReaders: 2, likes: 1, bookmarks: 1, comments: 0 });
    expect(week.totals.engagementRate).toBeCloseTo(66.7, 1);
    expect(week.series).toHaveLength(7);
    expect(week.series.reduce((s, d) => s + d.views, 0)).toBe(3);
    expect(week.referrers).toEqual(expect.arrayContaining([{ source: 'google.com', views: 1 }, { source: 'Direct', views: 2 }]));

    const month = await computeAnalytics({ authorId: author.user.id, start: day(29), end });
    expect(month.totals.views).toBe(4); // the 100-day-old view is outside the range
    const platform = await computeAnalytics({ start: day(29), end });
    expect(platform.totals.views).toBe(5);
  });

  it('serves range filters over HTTP and validates custom ranges', async () => {
    const author = await createUser('AUTHOR');
    for (const range of ['today', '7d', '30d', '90d']) {
      expect((await request(app).get('/api/analytics/author').set(auth(author.token)).query({ range })).status).toBe(200);
    }
    const ok = await request(app).get('/api/analytics/author').set(auth(author.token)).query({ range: 'custom', from: '2026-01-01', to: '2026-01-31' });
    expect(ok.body.series).toHaveLength(31);
    expect((await request(app).get('/api/analytics/author').set(auth(author.token)).query({ range: 'custom', from: '2026-02-01', to: '2026-01-01' })).status).toBe(400);
    const reader = await createUser('READER');
    expect((await request(app).get('/api/analytics/author').set(auth(reader.token))).status).toBe(403);
    expect((await request(app).get('/api/analytics/platform').set(auth(author.token))).status).toBe(403);
  });

  it('classifies devices and referrers, and rotates visitor ids daily', () => {
    expect(deviceFromUA(IPHONE)).toBe('MOBILE');
    expect(deviceFromUA('Mozilla/5.0 (iPad; CPU OS 17_0)')).toBe('TABLET');
    expect(deviceFromUA(CHROME)).toBe('DESKTOP');
    expect(referrerHost('https://news.ycombinator.com/item', ['localhost'])).toBe('news.ycombinator.com');
    expect(referrerHost('http://localhost:5173/x', ['localhost'])).toBeNull();
    expect(visitorHash('1.2.3.4', 'ua', new Date('2026-01-01'))).not.toBe(visitorHash('1.2.3.4', 'ua', new Date('2026-01-02')));
  });
});
