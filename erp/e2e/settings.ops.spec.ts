import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Settings as the CEO: approvals, automation, service & SLA, finance & tax and integrations each open at their own
 * address. A new default payment schedule is used by the next quotation, and an automation timing saves.
 */

/** Moves within the app without a reload, which would reset the in-memory mock data. */
async function openPage(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

/** Opens a settings section in the app (no reload: a reload rebuilds all demo data and is slow in long runs). */
const open = async (page: Page, section: string) => {
  if (!page.url().includes('/insights/settings')) await page.goto('/insights/settings');
  else await openPage(page, `/insights/settings/${section}`);
  if (!page.url().endsWith(`/insights/settings/${section}`)) await openPage(page, `/insights/settings/${section}`);
  await expect(page.locator('main[data-route-ready="true"]')).toBeVisible({ timeout: 20_000 });
};

test.describe('Settings: approvals, automation, service, finance, integrations (CEO)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'ceo');
  });

  test('each section opens at its own address', async ({ page }) => {
    const sections: [string, string][] = [
      ['approvals', 'Approval chains'],
      ['automation', 'Expiry alerts'],
      ['service', 'UAE public holidays'],
      ['finance', 'Document numbering'],
      ['integrations', 'Email sending domain']
    ];
    for (const [section, heading] of sections) {
      await open(page, section);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
    await open(page, 'approvals');
    await expect(page.getByText('Defined by the approved proposal')).toBeVisible();
    await expect(page.getByText('Outgoing payments')).toBeVisible();
    await open(page, 'service');
    await expect(page.getByText('UAE working week: Monday to Friday.')).toBeVisible();
    await open(page, 'finance');
    await expect(page.getByText('Fixed by UAE law')).toBeVisible();
  });

  test('a new default payment schedule is used by the next quotation', async ({ page }) => {
    // Three pages (Settings, BOQ, Quotations) on the unbundled dev server: close to the default 60 s on a cold start.
    test.slow();
    await open(page, 'approvals');
    const save = page.getByRole('button', { name: 'Save' });
    await page.getByLabel('Share of installment 1').fill('30');
    await page.getByLabel('Share of installment 2').fill('40');
    // 30 + 40 + 20 is not 100%: the save is refused with the reason.
    await expect(page.getByRole('alert').filter({ hasText: 'The installments must total 100%.' })).toBeVisible();
    await expect(save).toBeDisabled();
    await page.getByLabel('Share of installment 2').fill('50');
    await expect(page.getByTestId('schedule-total')).toHaveText('100%');
    await save.click();
    await expect(page.getByText('Default payment schedule saved')).toBeVisible();

    // The Technical Manager's approval (the CEO may give it) lets the BOQ be quoted.
    await openPage(page, '/presales/boq');
    await page.getByRole('row').filter({ hasText: 'Submitted' }).first().click();
    await page.getByRole('button', { name: 'Approve BOQ' }).click();
    await expect(page.getByText('BOQ approved')).toBeVisible();
    await page.getByRole('button', { name: 'Generate quotation' }).click();
    const toast = page.getByText(/^Quotation \S+ created$/);
    await expect(toast).toBeVisible();
    const code = (await toast.textContent())?.split(' ')[1] ?? '';

    await openPage(page, `/sales/quotations?open=${encodeURIComponent(code)}`);
    const schedule = page.getByRole('region', { name: 'Payment schedule' });
    await expect(schedule).toContainText('Advance payment · 30%');
    await expect(schedule).toContainText('Progress payment · 50%');
    await expect(schedule).toContainText('Final handover · 20%');
  });

  test('an automation timing is saved', async ({ page }) => {
    await open(page, 'automation');
    const field = page.getByLabel('Remind before an installment is due');
    await expect(field).toHaveValue('3');
    await field.fill('5');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByText('Automation timings saved')).toBeVisible();
    // The form reloads from the saved settings: the new value stays and there is nothing left to save.
    await expect(page.getByLabel('Remind before an installment is due')).toHaveValue('5');
    await expect(page.getByRole('button', { name: 'Save' }).first()).toBeDisabled();
    // Out of range is refused before anything is sent.
    await page.getByLabel('Escalate a delayed task after').fill('0');
    await expect(page.getByRole('alert').filter({ hasText: 'Enter a whole number of days' })).toBeVisible();
  });
});
