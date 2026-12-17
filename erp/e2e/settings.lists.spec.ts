import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Settings › Fixed lists, Templates and Targets, as the CEO: each section opens at its own address, a list item is
 * reordered and switched off, a template edit shows in the live preview, and an engineer's own target shows on the
 * Sales Targets page.
 */

/** Moves within the app without a reload, which would reset the in-memory mock data. */
async function openPage(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

test('fixed lists, templates and targets', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'ceo');

  /* ---------- each section at its own address ---------- */
  for (const [section, title] of [
    ['lists', 'Fixed lists'],
    ['templates', 'Live preview'],
    ['targets', 'Default monthly targets']
  ] as const) {
    await openPage(page, `/insights/settings/${section}`);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible({ timeout: 20_000 });
  }

  /* ---------- fixed lists: reorder and switch off a pipeline stage ---------- */
  await openPage(page, '/insights/settings/lists');
  const rows = page.locator('tbody tr[data-testid^="list-item-"]');
  await expect(rows.first()).toHaveAttribute('data-testid', 'list-item-new', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Move Contacted' }).press('ArrowUp');
  await expect(rows.first()).toHaveAttribute('data-testid', 'list-item-contacted');
  await expect(rows.nth(1)).toHaveAttribute('data-testid', 'list-item-new');

  const meeting = page.getByRole('switch', { name: 'Meeting Scheduled active' });
  await expect(meeting).toHaveAttribute('aria-checked', 'true');
  await meeting.click();
  await expect(meeting).toHaveAttribute('aria-checked', 'false');
  // A stage the workflow needs stays on.
  await expect(page.getByRole('switch', { name: 'Lost active' })).toBeDisabled();

  // The order and the switch are kept by the API, not only on screen.
  await page.getByRole('tab', { name: /Loss reasons/ }).click();
  await page.getByRole('tab', { name: /Pipeline stages/ }).click();
  await expect(rows.first()).toHaveAttribute('data-testid', 'list-item-contacted');
  await expect(page.getByRole('switch', { name: 'Meeting Scheduled active' })).toHaveAttribute('aria-checked', 'false');

  /* ---------- templates: an edit shows in the live preview ---------- */
  await openPage(page, '/insights/settings/templates');
  await page.getByRole('tab', { name: /SMS/ }).click();
  await page.getByRole('button', { name: /Payment link – first installment/ }).click();
  await expect(page.locator('#tpl-name')).toHaveValue('Payment link – first installment');
  const body = page.locator('#tpl-body');
  await body.fill('Hello {{client.firstName}}, pay {{contract.number}} here: {{link}}');
  const preview = page.getByTestId('template-preview');
  await expect(preview).toContainText('Hello Ahmed, pay CTR-001 here:');
  await expect(page.getByTestId('template-count')).toContainText('1 SMS');
  // A variable without a value is flagged: the newest contract has no maintenance contract yet.
  await body.fill('Renew {{amc.code}}');
  const records = page.getByLabel('Preview with');
  await records.selectOption({ index: 1 });
  await expect(page.getByText('AMC number not set for this record')).toBeVisible();
  await records.selectOption({ index: 0 });
  await body.fill('Hello {{client.firstName}}, pay {{contract.number}} here: {{link}}');
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Payment link – first installment saved')).toBeVisible();

  /* ---------- targets: an engineer's own target reaches the Sales Targets page ---------- */
  await openPage(page, '/insights/settings/targets');
  const row = page.getByTestId('targets-row-emp-5');
  await expect(row).toContainText('Defaults', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Edit targets of Mariam Khaled' }).click();
  const won = page.getByLabel('Mariam Khaled · Won value (AED)');
  await won.click();
  await won.press('Control+a');
  await won.pressSequentially('345000');
  await expect(won).toHaveValue('345000');
  await page.getByRole('button', { name: 'Save targets of Mariam Khaled' }).click();
  await expect(row).toContainText('Own targets');
  await expect(page.getByTestId('targets-summary')).toContainText('4 of 6 engineers have their own targets');

  await openPage(page, '/sales/targets');
  const target = page.getByRole('row', { name: /Mariam Khaled/ });
  await expect(target).toContainText('AED 345K', { timeout: 20_000 });
  await expect(target).toContainText('Own targets');
});
