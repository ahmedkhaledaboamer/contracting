import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Settings as the CEO: the company profile, users & roles, security, data import and audit log sections each open at
 * their own address and show their main content; the users table filters and opens a user's details.
 */

const open = async (page: Page, section: string) => {
  await page.goto(`/insights/settings/${section}`);
  await expect(page.locator('main[data-route-ready="true"]')).toBeVisible({ timeout: 20_000 });
};

test.describe('Settings sections (CEO)', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'ceo');
  });

  test('company profile shows the legal entity, bank details and departments', async ({ page }) => {
    await open(page, 'company');
    await expect(page.getByLabel('Legal name (English)')).toHaveValue('Apexaora Contracting');
    await expect(page.getByLabel('Tax Registration Number (TRN)')).toHaveValue(/^\d{15}$/);
    await expect(page.getByLabel('IBAN')).toHaveValue(/^AE\d{2} /);
    // One branch (GEN-02): the branches are listed only once Settings › Features turns several on.
    await expect(page.getByText('Dubai HQ')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Departments' })).toBeVisible();

    // A wrong TRN is refused with its reason, before anything is sent.
    await page.getByLabel('Tax Registration Number (TRN)').fill('12345');
    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect(page.getByText('The TRN has exactly 15 digits')).toBeVisible();
  });

  test('users & roles: KPIs, filters and a user’s details', async ({ page }) => {
    await open(page, 'users');
    await expect(page.getByRole('heading', { name: 'Users & roles' })).toBeVisible();
    await expect(page.getByText('Active users', { exact: true })).toBeVisible();
    await expect(page.getByText('System admins', { exact: true })).toBeVisible();
    await expect(page.getByText('Add a second admin as a backup')).toBeVisible();
    // The CEO sees the accounts but only the System Administrator changes them.
    await expect(page.getByRole('note')).toContainText('only the System Administrator adds users');

    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    const all = await rows.count();
    await page.getByRole('combobox', { name: 'Role' }).selectOption({ label: 'Accountant' });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Accountant');
    await page.getByRole('combobox', { name: 'Role' }).selectOption({ value: '' });
    await page.getByRole('combobox', { name: 'Department' }).selectOption({ label: 'Sales' });
    await expect.poll(() => rows.count()).toBeLessThan(all);
    await page.getByRole('combobox', { name: 'Department' }).selectOption({ value: '' });

    await page.getByPlaceholder('Search by name, email or mobile…').fill('karim@');
    await expect(rows).toHaveCount(1);
    await rows.first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Karim El-Sayed');
    await expect(dialog).toContainText('karim@apexaora.ae');
    await expect(dialog).toContainText('+971');
    await page.keyboard.press('Escape');

    await page.getByRole('tab', { name: 'Roles & permissions' }).click();
    await expect(page.getByRole('heading', { name: 'Access by department' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'API permission matrix' })).toBeVisible();
  });

  test('security shows two-factor, sessions, password policy and backups', async ({ page }) => {
    await open(page, 'security');
    await expect(page.getByText('Two-factor authentication is mandatory for sensitive roles')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Active sessions' })).toBeVisible();
    await expect(page.getByText('This session')).toBeVisible();
    await expect(page.getByLabel('Minimum length')).toHaveValue('8');
    await expect(page.getByRole('heading', { name: 'Backups' })).toBeVisible();
    await page.getByRole('button', { name: 'Run backup now' }).click();
    await expect(page.getByText('Backup completed')).toBeVisible();
    await expect(page.getByText(/Started by Karim El-Sayed/)).toBeVisible();
  });

  test('data import explains it is for the System Administrator', async ({ page }) => {
    await open(page, 'dataImport');
    await expect(page.getByRole('heading', { name: 'Data import' })).toBeVisible();
    await expect(page.getByRole('note')).toContainText('Only the System Administrator imports legacy data');
  });

  test('audit log lists entries with area and user filters', async ({ page }) => {
    await open(page, 'audit');
    await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Area' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'User' })).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
  });
});
