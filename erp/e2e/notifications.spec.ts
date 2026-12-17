import { expect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/*
 * Every notification a role sees opens the record it is about: clicking it closes the popover, lands on the
 * notification's own link (path and query) and shows that record's details (a details dialog, or the record's own
 * page) with the record's code. The page stays there: no request is refused for the role. A role only sees
 * notifications it may open.
 */

const ROLES = ['ceo', 'accountant', 'hrManager', 'maintenanceManager', 'projectManager'];
const MAX_ITEMS = 8;
const NO_ACCESS = 'You don’t have access to this page';
/** A record code in a notification title, such as INV-2026-014, PAY-003, TKT-012 or LR-001. */
// The item's text runs title and body together, so the code ends where its digits end, not at a word break.
const CODE = /[A-Z]{2,4}(?:-[A-Z0-9]+)*-\d+(?!\d)/;

/** The router may quote string search values; compare the decoded path and each query value of the link. */
function landedOn(actual: string, href: string): boolean {
  // Before the first page loads (about:blank) there is no origin to resolve the link against.
  if (!/^https?:/.test(actual)) return false;
  const now = new URL(actual);
  const want = new URL(href, now.origin);
  if (decodeURIComponent(now.pathname) !== decodeURIComponent(want.pathname)) return false;
  return [...want.searchParams].every(([key, value]) => now.searchParams.get(key)?.replace(/^"|"$/g, '') === value);
}

/** A link with a query names one record on a list page, which opens it in a dialog; without one it is a detail page. */
const opensDialog = (href: string) => href.includes('?') && !/^\/projects\/[^/?]+\?/.test(href);

const notificationList = (page: Page) => page.getByRole('list', { name: 'Notifications' });

/** Closes the popover and any record dialog the last link opened (Escape closes both). */
async function closeOverlays(page: Page) {
  const overlays = page.locator('[aria-modal="true"], [role="menu"]');
  while ((await overlays.count()) > 0) {
    await page.keyboard.press('Escape');
    await expect(overlays.first()).toBeHidden();
  }
}

async function openList(page: Page) {
  await page.getByRole('button', { name: 'Notifications' }).click();
  const list = notificationList(page);
  // Until the feed arrives the list says it is loading, not that there is nothing to see.
  await expect(list).toHaveAttribute('aria-busy', 'false', { timeout: 20_000 });
  return list;
}

for (const role of ROLES) {
  test(`${role}: every notification opens its record's details`, async ({ page }) => {
    await signIn(page, role);
    const list = await openList(page);
    const items = list.locator('button[data-href]');
    await expect(items.first()).toBeVisible();
    const entries = (
      await items.evaluateAll((els) =>
        els.map((el) => ({
          href: el.getAttribute('data-href') ?? '',
          // innerText keeps the title and body apart, so a code at the end of the title stays whole.
          title: (el as HTMLElement).innerText ?? ''
        }))
      )
    ).slice(0, MAX_ITEMS);

    for (const { href, title } of entries) {
      const before = page.url();
      // Close the last record's details first, then open the next notification.
      await expect(async () => {
        await closeOverlays(page);
        // By its link, not its place: the list keeps unread notifications first, so an opened one moves down.
        const item = (await openList(page)).locator(`button[data-href=${JSON.stringify(href)}]`).first();
        await item.click({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });

      await expect(notificationList(page), `popover closes after "${href}"`).toBeHidden();
      await expect
        .poll(() => landedOn(page.url(), href) || page.url() !== before, { message: `navigates to ${href}` })
        .toBe(true);
      await expect
        .poll(() => landedOn(page.url(), href), { message: `lands on ${href} (at ${page.url()})` })
        .toBe(true);

      // The record itself is shown, with its code: a details dialog, or the record's own page.
      const code = title.match(CODE)?.[0];
      const shown = opensDialog(href) ? page.getByRole('dialog') : page.locator('main');
      await expect(shown.first(), `details of "${title}" open from ${href}`).toBeVisible({ timeout: 15_000 });
      if (code) await expect(shown.filter({ hasText: code }).first(), `shows ${code}`).toBeVisible();

      // Once the page has loaded its data it is still there: no request was refused for this role.
      await page.waitForLoadState('networkidle');
      expect(landedOn(page.url(), href), `stays on ${href} (at ${page.url()})`).toBe(true);
      await expect(page.getByRole('heading', { name: NO_ACCESS })).toHaveCount(0);
    }
  });
}
