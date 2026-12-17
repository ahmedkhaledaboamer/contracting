import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Back office (finance, accounting, HR, service): clicking a row opens that record's details with its code, and the
 * page's `?open=<id>` link opens the same details directly (from a notification or a shared link).
 */

/** A record code as the tables print it: INV-2026-014, PAY-003, JV-2026-001, TKT-012, LR-001… */
// Row text runs the cells together ("AJ-2026-335Oct 31"): the code ends where its digits end, not at a word break.
const CODE = /[A-Z]{2,4}(?:-[A-Z0-9]+)*-\d+(?!\d)/;

async function opensFirstRow(page: Page, path: string) {
  await page.goto(path);
  const row = page.locator('tbody tr').filter({ hasText: CODE }).first();
  await expect(row, `${path} lists records`).toBeVisible({ timeout: 30_000 });
  const code = (await row.innerText()).match(CODE)?.[0] ?? '';
  // Click the code itself: checkboxes and action buttons in the row keep their own action.
  await row.getByText(code, { exact: true }).first().click();

  const dialog = page.getByRole('dialog');
  // Generous waits: under a busy machine the in-browser data takes a while to seed after each reload.
  await expect(dialog, `${path}: the row opens its details`).toBeVisible({ timeout: 30_000 });
  await expect(dialog.filter({ hasText: code }), `${path}: details show ${code}`).toBeVisible({ timeout: 30_000 });
  const open = new URL(page.url()).searchParams.get('open');
  expect(open, `${path}: the open record is in the URL`).toBeTruthy();

  // The link opens the same record directly.
  await page.goto(`${path}?open=${encodeURIComponent(open ?? '')}`);
  await expect(page.getByRole('dialog').filter({ hasText: code }), `${path}?open=${open}`).toBeVisible({
    timeout: 40_000
  });
  await page.keyboard.press('Escape');
  await expect(page.locator('[aria-modal="true"]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('open'), `${path}: closing clears ?open`).toBeNull();
}

const tables: Record<string, string[]> = {
  accountant: [
    '/finance/invoices',
    '/finance/payments',
    '/finance/payables',
    '/finance/petty-cash',
    '/finance/journal',
    '/finance/fixed-assets'
  ],
  ceo: ['/service/tickets', '/service/amc', '/finance/budget'],
  hrManager: ['/hr/leave', '/hr/assets']
};

for (const [role, paths] of Object.entries(tables)) {
  test(`${role}: rows open their details, and ?open= opens them directly`, async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page, role);
    for (const path of paths) await opensFirstRow(page, path);
  });
}

test('accountant: a client row of receivables lists its open installments, each linked to its invoice', async ({
  page
}) => {
  await signIn(page, 'accountant');
  await page.goto('/finance/receivables');
  // A loaded client row (not a loading placeholder).
  const row = page.locator('tbody tr').filter({ hasText: 'AED' }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  // The open-invoice count (the client name links to the client).
  await row.locator('td').nth(2).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Open installments' })).toBeVisible({ timeout: 15_000 });
  const invoice = dialog.getByRole('link', { name: /^INV-/ }).first();
  const code = (await invoice.innerText()).trim();
  await invoice.click();
  await expect(page).toHaveURL(/\/finance\/invoices\?open=/);
  await expect(page.getByRole('dialog').filter({ hasText: code })).toBeVisible();
});

test('accountant: a payment notification link opens the payment', async ({ page }) => {
  await signIn(page, 'accountant');
  // The older `?payment=<code>` link still opens the payment (and keeps its filter).
  await page.goto('/finance/payments');
  const row = page.locator('tbody tr').filter({ hasText: CODE }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  const code = (await row.innerText()).match(CODE)?.[0] ?? '';
  await page.goto(`/finance/payments?payment=${encodeURIComponent(code)}`);
  await expect(page.getByRole('dialog').filter({ hasText: code })).toBeVisible({ timeout: 30_000 });
});
