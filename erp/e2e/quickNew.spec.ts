import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/** Every Quick New item the role can see must open its form straight away. */
async function checkQuickNew(page: Page) {
  await page.getByRole('button', { name: 'Quick create' }).click();
  const labels = await page.getByRole('menuitem').allTextContents();
  await page.keyboard.press('Escape');
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels.map((l) => l.trim())) {
    await page.getByRole('button', { name: 'Quick create' }).click();
    await page.getByRole('menuitem', { name: label, exact: true }).click();
    await expect(page.getByRole('dialog').first(), `"${label}" should open its form`).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
}

for (const role of ['ceo', 'accountant', 'technician']) {
  test(`Quick New opens every form for ${role}`, async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page, role);
    await checkQuickNew(page);
  });
}
