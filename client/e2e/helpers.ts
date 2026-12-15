import type { Page } from '@playwright/test';

export const PASSWORD = 'Password123';

export async function signIn(page: Page, email: string) {
  await page.goto('/login');
  const form = page.locator('main');
  await form.getByLabel('Email', { exact: true }).fill(email);
  await form.getByLabel('Password').fill(PASSWORD);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

/** Signs out from either the public header menu or the dashboard sidebar. */
export async function signOut(page: Page) {
  const menu = page.getByRole('button', { name: 'Account menu' });
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
  } else {
    await page.getByRole('button', { name: 'Sign out' }).first().click();
  }
  await page.waitForURL('/');
}
