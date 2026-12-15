import { expect, test } from '@playwright/test';
import { signIn } from './helpers';

test('homepage shows the editorial sections', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Latest', 'Trending', 'Most read', 'Popular topics', 'Writers to follow']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('a reader opens an article, likes and bookmarks it', async ({ page }) => {
  await signIn(page, 'reader@blogsphere.dev');
  await page.goto('/article/designing-reading-experiences-people-finish');
  await expect(page.getByRole('heading', { level: 1, name: 'Designing Reading Experiences People Finish' })).toBeVisible();

  const like = page.getByRole('button', { name: /likes/ }).first();
  const before = Number((await like.innerText()).match(/\d+/)![0]);
  const wasLiked = (await like.getAttribute('aria-pressed')) === 'true';
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', wasLiked ? 'false' : 'true');
  await expect(like).toContainText(String(before + (wasLiked ? -1 : 1)));

  const bookmark = page.getByRole('button', { name: /bookmark/i }).first();
  const label = await bookmark.getAttribute('aria-label');
  await bookmark.click();
  await expect(page.getByText(label === 'Bookmark' ? 'Saved to your bookmarks' : 'Removed from bookmarks')).toBeVisible();
});

test('a reader comments on an article', async ({ page }) => {
  await signIn(page, 'reader@blogsphere.dev');
  await page.goto('/article/rate-limiting-without-tears');
  const text = `E2E comment ${Date.now()}`;
  await page.getByLabel('Write a comment').fill(text);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByText(text)).toBeVisible();
});

test('search finds articles and applies filters', async ({ page }) => {
  await page.goto('/search?q=postgres');
  await expect(page.getByRole('heading', { name: 'Postgres Full-Text Search Is Probably Enough' })).toBeVisible();
  await page.getByLabel('Category').selectOption({ label: 'Design' });
  await expect(page.getByText(/0 results|No matching articles/).first()).toBeVisible();
});

test('signed-out visitors are sent to sign in from the dashboard', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
});
