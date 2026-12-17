import { expect as baseExpect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/** The mock API adds latency on purpose and pages load lazily, so these journeys wait longer. */
const expect = baseExpect.configure({ timeout: 20_000 });

/*
 * The Accountant's books, end to end on the mock API, in one tab (the mock keeps its data in the tab's memory):
 * a manual journal entry is posted and then corrected by a reversal; a bank statement is imported from CSV,
 * matched, the bank fee is posted, and the reconciliation is finalized once the difference is zero.
 */

/** Moves within the app without a reload, which would reset the in-memory mock data. */
async function openPage(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

test('the Accountant posts, reverses and reconciles', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'accountant');

  /* ---------- a manual entry: balanced, posted, then reversed ---------- */
  await openPage(page, '/finance/journal');
  await expect(page.getByRole('heading', { name: 'Journal Entries' })).toBeVisible();
  await page.getByRole('button', { name: 'New entry' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Reference').fill('E2E-RENT');
  await editor.getByLabel('Description').fill('Warehouse rent');
  const accounts = editor.getByLabel('Account');
  await accounts.nth(0).selectOption({ label: '6200 · Rent' });
  await accounts.nth(1).selectOption({ label: '1110 · Bank – main account (AED)' });
  await editor.getByLabel('Debit').nth(0).fill('4000');
  await editor.getByLabel('Credit').nth(1).fill('3500');
  await editor.getByRole('button', { name: 'Save and post' }).click();
  await expect(editor.getByRole('alert')).toContainText('Total debits must equal total credits');
  await editor.getByLabel('Credit').nth(1).fill('4000');
  await expect(editor.getByText('Balanced', { exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Save and post' }).click();

  const entry = page.getByRole('dialog');
  await expect(entry.getByText('Posted', { exact: true })).toBeVisible();
  await expect(entry.getByRole('button', { name: 'Edit draft' })).toHaveCount(0);
  await entry.getByRole('button', { name: 'Reverse' }).click();
  const reverse = page.getByRole('dialog', { name: /^Reverse / });
  await reverse.getByLabel('Reason').fill('Booked to the wrong month');
  await reverse.getByRole('button', { name: 'Reverse' }).click();
  await expect(page.getByRole('button', { name: /^Reversal of JV-/ })).toBeVisible();
  await page.keyboard.press('Escape');

  /* ---------- bank reconciliation from a CSV statement ---------- */
  await openPage(page, '/finance/bank-reconciliation');
  await expect(page.getByRole('heading', { name: 'Bank Reconciliation' })).toBeVisible();
  await expect(page.getByText(/^Unmatched book lines: \d+/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download sample CSV' }).click();
  const csv = await (await download).createReadStream().then(
    (stream) =>
      new Promise<string>((resolve) => {
        let text = '';
        stream.on('data', (chunk) => (text += chunk));
        stream.on('end', () => resolve(text));
      })
  );
  expect(csv).toContain('FEE-ENBD');

  await page.getByRole('button', { name: 'Import statement' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Or paste the CSV text').fill(csv);
  await expect(dialog.getByText(/^Preview · 9 of 9 rows valid$/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 9 rows' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole('button', { name: 'Finalize' })).toBeDisabled();
  await page.getByRole('button', { name: 'Auto-match' }).click();
  await expect(page.getByText('8 lines matched')).toBeVisible();
  await page.getByRole('button', { name: 'Post as bank charge' }).click();
  await expect(page.getByText(/Posted JV-\d{4}-\d{3,} and matched/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalize' })).toBeEnabled();
  await page.getByRole('button', { name: 'Finalize' }).click();
  await expect(page.getByText('Reconciliation finalized')).toBeVisible();

  /* ---------- the books still balance ---------- */
  await openPage(page, '/finance/trial-balance');
  await expect(page.getByRole('status').filter({ hasText: 'Balanced' })).toBeVisible();
});

test('procurement never sees the books', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'procurementOfficer');
  await expect(page.locator('aside').getByRole('link', { name: 'General Ledger' })).toHaveCount(0);
  await openPage(page, '/finance/ledger');
  await expect(page.getByRole('heading', { name: 'General Ledger' })).toHaveCount(0);
  const status = await page.evaluate(async () => (await fetch('/api/accounting/journal')).status);
  expect([401, 403]).toContain(status);
});
