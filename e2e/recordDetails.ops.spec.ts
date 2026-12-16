import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Projects, technical, procurement and store: clicking a row opens that record's details (a dialog, or the record's
 * own page), and `?open=<id>` in the address opens the same details directly, as notifications do.
 */

const dialog = (page: Page) => page.getByRole('dialog');

/** Clicks the first row and returns the text of its first data cell (after the selection checkbox). */
async function openFirstRow(page: Page, path: string) {
  await page.goto(path);
  // Clickable rows only: the loading skeleton rows have no tab stop.
  const row = page.locator('main table tbody tr[tabindex="0"]').first();
  const cell = row.locator('td').nth(1);
  await expect(cell).toBeVisible({ timeout: 40_000 });
  const code = (await cell.innerText()).trim();
  await cell.click();
  return code;
}

async function expectOpensDirectly(page: Page, path: string, code: string) {
  await expect(dialog(page)).toBeVisible({ timeout: 30_000 });
  await expect(dialog(page)).toContainText(code);
  const id = new URL(page.url()).searchParams.get('open');
  expect(id).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(new URL(page.url()).searchParams.get('open')).toBeNull();

  await page.goto(`${path}${path.includes('?') ? '&' : '?'}open=${encodeURIComponent(id!)}`);
  await expect(dialog(page)).toBeVisible({ timeout: 40_000 });
  await expect(dialog(page)).toContainText(code);
}

// Sign-in, a table and a reload that re-seeds the in-browser data: slow on a busy machine, so allow time.
test.describe.configure({ timeout: 180_000 });

const store = ['/store/alerts', '/store/inventory', '/store/stock-in', '/store/allocations'];
const ceo = ['/procurement/orders', '/procurement/requests', '/technical/material-requests', '/projects/labour'];

test.describe('store records (Procurement Officer)', () => {
  test.beforeEach(async ({ page }) => signIn(page, 'procurementOfficer'));
  for (const path of store)
    test(`${path}: a row opens its details, and ?open= opens them directly`, async ({ page }) => {
      const code = await openFirstRow(page, path);
      await expectOpensDirectly(page, path, code);
    });

  test('an unknown ?open= id says the record is not found', async ({ page }) => {
    await page.goto('/store/alerts?open=no-such-item');
    await expect(dialog(page)).toContainText('This record no longer exists', { timeout: 20_000 });
  });
});

test.describe('operations records (CEO)', () => {
  test.beforeEach(async ({ page }) => signIn(page, 'ceo'));
  for (const path of ceo)
    test(`${path}: a row opens its details, and ?open= opens them directly`, async ({ page }) => {
      const code = await openFirstRow(page, path);
      await expectOpensDirectly(page, path, code);
    });

  test('a project row opens the project page', async ({ page }) => {
    const code = await openFirstRow(page, '/projects/budget');
    await expect(page).toHaveURL(/\/projects\/[^/?]+/);
    await expect(page.getByRole('main')).toContainText(code);
  });
});
