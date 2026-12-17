import { expect, test } from '@playwright/test';

/*
 * The page a tax invoice's QR code opens: no login and no staff shell. A wrong token reads as "not found", the same
 * as an unknown number, and the card switches language.
 */
test('the invoice QR page opens without a login and rejects a wrong token', async ({ page }) => {
  await page.goto('/verify/invoice/INV-2026-001?t=000000000000000000000000');
  await expect(page.getByRole('heading', { name: 'Invoice not found' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('aside')).toHaveCount(0);
  await expect(page).toHaveURL(/\/verify\/invoice\//);
  await page.getByRole('button', { name: 'Switch language' }).click();
  await expect(page.getByRole('heading', { name: 'لم يتم العثور على الفاتورة' })).toBeVisible();
});
