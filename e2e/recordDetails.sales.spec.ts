import { expect as baseExpect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/** The mock API adds latency on purpose and pages load lazily, so these checks wait longer. */
const expect = baseExpect.configure({ timeout: 20_000 });

/*
 * Clicking a row in the Sales, Pre-Sales and Marketing lists opens that record's details, and the open record is
 * kept in the URL (`?open=<id>`), so the same link (from a notification, for example) opens it directly.
 */

/** Moves within the app without a reload, which would reset the in-memory mock data. */
async function openPage(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, '', to);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

const TABLES = [
  { name: 'Leads', path: '/sales/leads' },
  { name: 'Quotations', path: '/sales/quotations' },
  { name: 'Contracts', path: '/sales/contracts' },
  { name: 'Client Follow-up', path: '/sales/follow-ups' },
  { name: 'Site Surveys', path: '/presales/surveys' },
  { name: 'Campaigns', path: '/marketing/campaigns' }
];

test('CEO opens record details from Sales, Pre-Sales and Marketing tables and by link', async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page, 'ceo');

  for (const table of TABLES) {
    await test.step(table.name, async () => {
      await openPage(page, table.path);
      const row = page.locator('tbody tr[tabindex="0"]').first();
      await expect(page.getByRole('heading', { level: 1, name: table.name, exact: true })).toBeVisible();
      await expect(row).toBeVisible();
      // The record's code (a mono cell), or its name when the list has no codes.
      const codeCell = row.locator('td span.font-mono').first();
      const label = ((await codeCell.count()) ? await codeCell.innerText() : await row.locator('td').nth(1).innerText())
        .trim()
        .split('\n')[0];
      expect(label).not.toBe('');

      await row.click({ position: { x: 60, y: 20 } });
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(label);
      await expect(page).toHaveURL(/[?&]open=/);
      const id = new URL(page.url()).searchParams.get('open') ?? '';
      expect(id).not.toBe('');

      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page).not.toHaveURL(/[?&]open=/);

      // The link alone opens the same record.
      await openPage(page, `${table.path}?open=${encodeURIComponent(id)}`);
      await expect(page.getByRole('dialog')).toContainText(label);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    });
  }

  await test.step('a deal card on the pipeline', async () => {
    await openPage(page, '/sales/pipeline');
    const code = page.locator('article button[aria-label^="Open "]').first();
    await expect(code).toBeVisible();
    const label = (await code.innerText()).trim();
    await code.click();
    await expect(page.getByRole('dialog')).toContainText(label);
    await expect(page).toHaveURL(/[?&]open=/);
    await page.keyboard.press('Escape');
  });

  await test.step('a related-record link opens that record', async () => {
    await openPage(page, '/sales/leads');
    await page
      .locator('tbody tr[tabindex="0"]')
      .first()
      .click({ position: { x: 60, y: 20 } });
    await page.getByRole('dialog').getByRole('link', { name: 'Deal in pipeline' }).click();
    await expect(page).toHaveURL(/\/sales\/pipeline\?open=/);
    await expect(page.getByRole('dialog')).toContainText(/OP-\d{4}-\d{3}/);
    await page.keyboard.press('Escape');
  });

  await test.step('an unknown record says so', async () => {
    await openPage(page, '/sales/leads?open=does-not-exist');
    await expect(page.getByText('This record no longer exists or you cannot open it.')).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]open=/);
  });
});
