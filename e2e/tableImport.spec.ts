import path from 'node:path';
import { expect, test } from '@playwright/test';
import { DEMO_PASSWORD, DEMO_TOTP_SECRET, signIn, totp } from './signIn';

/*
 * Every table that takes records from an old system has an Import button beside Columns and Export. The CEO picks a
 * CSV on the Clients table: the preview opens straight away with what would be created, then applies.
 */

test('CEO imports clients from a CSV through the table Import button', async ({ page }) => {
  await signIn(page, 'ceo');
  await page.goto('/clients');
  await expect(page.locator('main[data-route-ready="true"]')).toBeVisible({ timeout: 20_000 });

  // Import sits in the table toolbar, between Columns and Export.
  const toolbar = page.locator('div.ms-auto', { has: page.getByRole('button', { name: 'Export' }) }).first();
  const buttons = toolbar.getByRole('button');
  await expect(buttons.nth(0)).toHaveText('Columns');
  await expect(buttons.nth(1)).toHaveText('Import');
  await expect(buttons.nth(2)).toHaveText('Export');

  // The file picker opens at once; the preview of that file follows.
  const chooser = page.waitForEvent('filechooser');
  await buttons.nth(1).click();
  await (await chooser).setFiles(path.join(import.meta.dirname, 'fixtures', 'clients-import.csv'));

  const dialog = page.getByRole('dialog', { name: /Import · Customers/ });
  await expect(dialog.getByText('2 to create')).toBeVisible();
  await expect(dialog.getByText('0 rejected')).toBeVisible();
  await expect(dialog.getByRole('cell', { name: 'CUS-E2E-01' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Download CSV template' })).toBeVisible();

  await dialog.getByRole('button', { name: 'Confirm and apply' }).click();
  // Applying is a sensitive action: the password is asked for again unless it was given a moment ago.
  const reauth = page.getByRole('dialog', { name: 'Confirm it is you' });
  const applied = page.getByText('Import batch applied and audit-logged');
  await expect(reauth.or(applied)).toBeVisible();
  if (await reauth.isVisible()) {
    await reauth.getByLabel('Password').fill(DEMO_PASSWORD);
    await reauth.getByRole('button', { name: 'Confirm' }).click();
    const code = reauth.getByLabel('Authenticator code');
    await expect(code.or(applied)).toBeVisible();
    if (await code.isVisible()) {
      await code.fill(totp(DEMO_TOTP_SECRET, 1));
      await reauth.getByRole('button', { name: 'Confirm' }).click();
    }
  }
  await expect(applied).toBeVisible();
  await expect(dialog).toBeHidden();

  await page
    .getByPlaceholder(/Search/)
    .first()
    .fill('Example Imports');
  await expect(page.getByText('Example Imports LLC')).toBeVisible();
});
