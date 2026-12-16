import { expect as baseExpect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/** The mock API adds latency on purpose and pages load lazily, so these journeys wait longer. */
const expect = baseExpect.configure({ timeout: 20_000 });

/* The Accountant bills part of an installment and records a customer advance by cheque, on the mock API. */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};

async function openPage(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

test('the Accountant bills items and records a cheque advance', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'accountant');

  await openPage(page, '/finance/invoices');
  await page.getByRole('button', { name: 'New invoice' }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Choose a project')
    .or(dialog.getByRole('combobox').first())
    .first()
    .selectOption({ index: 1 });
  await dialog.getByLabel('Installment').selectOption({ index: 1 });
  await dialog.getByText('Items', { exact: true }).click();
  await dialog.getByLabel('Description').fill('Gypsum board ceiling');
  await dialog.getByLabel('Unit price').fill('100.25');
  await dialog.getByLabel('Qty').fill('2');
  await expect(dialog.getByText(/Before VAT: .*200\.50/)).toBeVisible();
  await shot(page, 'new-invoice');
  await dialog.getByRole('button', { name: 'Create invoice' }).click();
  await expect(page.getByText(/DRF-\d{4}-\d{3} created/)).toBeVisible();
  await page
    .getByText(/^DRF-\d{4}-\d{3}$/)
    .first()
    .click();
  await expect(page.getByRole('dialog').getByText('Gypsum board ceiling')).toBeVisible();
  await shot(page, 'invoice');
  await page.keyboard.press('Escape');

  await openPage(page, '/finance/payments');
  await page.getByRole('button', { name: 'Customer advance' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Client').selectOption({ index: 1 });
  await form.getByLabel('Amount').fill('1500.75');
  await form.getByLabel('Method').selectOption('cheque');
  await form.getByLabel('Reference').fill('CHQ-REF');
  await form.getByLabel('Payment proof').setInputFiles({
    name: 'cheque.png',
    mimeType: 'image/png',
    buffer: Buffer.from('cheque')
  });
  await form.getByRole('button', { name: 'Record payment' }).click();
  await expect(form.getByText('This field is required').first()).toBeVisible();
  await form.getByLabel('Cheque number').fill('000123');
  await form.getByLabel('Bank', { exact: false }).last().fill('ENBD');
  await form.getByLabel('Cheque date').fill(new Date().toISOString().slice(0, 10));
  await shot(page, 'advance');
  await form.getByRole('button', { name: 'Record payment' }).click();
  await page.getByRole('button', { name: 'Confirm payment' }).click();
  await page.getByText('Cheques', { exact: true }).click();
  await expect(page.getByText(/000123/)).toBeVisible();
  await page.getByRole('button', { name: 'Deposit', exact: true }).click();
  await expect(page.getByText('Cheque deposited')).toBeVisible();
  await shot(page, 'cheques');
  await page.getByText('Upcoming dues', { exact: true }).click();
  await page.getByPlaceholder('Search payments…').fill('000123');
  await expect(page.getByText(/000123/)).toBeVisible();
  await shot(page, 'dues');
});
