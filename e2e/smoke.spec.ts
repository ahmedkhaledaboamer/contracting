import { expect, test } from '@playwright/test';
import { completeTwoFactor } from './signIn';

test('login opens the dashboard and logout returns to login', async ({ page }) => {
  await page.route(/fonts\.g/, (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true', { timeout: 20_000 });
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel('Email address').fill('ceo@demo.local');
  await page.getByLabel('Password').fill('Demo123!');
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The CEO is a sensitive role: the first sign-in sets up two-factor authentication.
  await completeTwoFactor(page);
  await expect(page.locator('main')).toBeVisible();
  await page.reload();
  // A reload restarts the in-browser mock API and its demo data, like the first load.
  await expect(page.locator('main')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'User menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
});
