import { expect, test } from '@playwright/test';
import { signIn, signOut } from './helpers';

test('author writes, autosaves and submits; editor approves; article goes live', async ({ page }) => {
  const title = `E2E article ${Date.now()}`;
  await signIn(page, 'maya@blogsphere.dev');
  await page.goto('/dashboard/editor');
  await page.getByLabel('Title', { exact: true }).fill(title);
  const body = page.getByRole('textbox', { name: 'Article body' });
  await body.click();
  await page.keyboard.type('This article was written by an automated end-to-end test. '.repeat(5));
  await page.getByRole('button', { name: 'Bold' }).click();
  await page.keyboard.type('Bold words.');

  // Autosave kicks in and the URL gains the new id.
  await expect(page.getByText(/Saved/)).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/dashboard\/editor\/\w+/);
  await expect(page.getByText(/\d+ words, 1 min read/)).toBeVisible();

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();

  await page.getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit for review' }).click();
  await expect(page).toHaveURL(/status=PENDING_REVIEW/);
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await signOut(page);

  await signIn(page, 'editor@blogsphere.dev');
  await page.goto('/admin/moderation');
  const row = page.getByRole('listitem').filter({ hasText: title });
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved and published')).toBeVisible();

  await page.goto('/search?q=' + encodeURIComponent(title));
  await page.getByRole('link', { name: title }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.locator('.article-body strong')).toHaveText('Bold words.');
});

test('readers cannot open the admin panel', async ({ page }) => {
  await signIn(page, 'reader@blogsphere.dev');
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/dashboard$/);
});
