import { expect as baseExpect, test, type Page } from '@playwright/test';
import { signIn } from './signIn';

/** The mock API adds 400–700 ms per call on purpose and routes load lazily, so this long journey waits longer. */
const expect = baseExpect.configure({ timeout: 20_000 });

/*
 * The full customer journey on the mock API: staff send a signing link, the customer confirms the SMS code,
 * signs every page of the quotation and contract, completes signing and pays; staff then create the project.
 * A repeated gateway webhook must not add a second payment or a second project.
 *
 * Everything runs in one tab: the mock API keeps its data in the tab's memory, so a reload would reset it.
 */

/** Posts a gateway event the way a payment provider would, from outside the app's own client. */
function postWebhook(page: Page, event: Record<string, unknown>) {
  return page.evaluate(async (body) => {
    const res = await fetch('/api/public/webhooks/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { status: res.status, body: (await res.json()) as { duplicateIgnored?: boolean; status?: string } };
  }, event);
}

test('customer signs every page, pays once, and the project is created once', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'ceo');
  // Card payment is off by default; the CEO turns it on, then moves on without a reload, which would reset it.
  await page.goto('/insights/settings/features');
  await page.getByRole('switch', { name: 'Online card payment' }).click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(page.getByRole('switch', { name: 'Online card payment' })).toBeChecked();
  await page.evaluate(() => {
    window.history.pushState({}, '', '/sales/contracts');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const table = page.locator('table').first();
  await expect(table).toBeVisible();

  /* ---------- staff: send the signing link (SMS code on by default) ---------- */
  const row = page.locator('tbody tr', { has: page.getByRole('button', { name: 'Send signing link' }) }).first();
  await row.getByRole('button', { name: 'Send signing link' }).click();
  const sent = page.getByRole('dialog');
  await expect(sent).toContainText('Signing link sent');
  await expect(sent).toContainText(/\/sign\/[0-9a-z-]+/);
  const code = (await sent.innerText()).match(/contract (CTR-[\w-]+)/)?.[1] ?? '';
  expect(code).toMatch(/^CTR-/);
  await sent.getByRole('button', { name: 'Open as customer' }).click();

  /* ---------- customer: SMS code ---------- */
  await expect(page).toHaveURL(/\/sign\//);
  await expect(page.locator('aside')).toHaveCount(0);
  await page.getByRole('button', { name: 'Send the code' }).click();
  const demo = page.getByText(/Your code is \d{6}/);
  await expect(demo).toBeVisible();
  const otp = (await demo.innerText()).match(/(\d{6})/)?.[1] ?? '';
  await page.getByLabel('6-digit code').fill(otp);
  await page.getByRole('button', { name: 'Continue' }).click();

  /* ---------- customer: every page of both documents ---------- */
  const total = Number((await page.getByText(/^Page 1 of \d+$/).innerText()).match(/of (\d+)/)?.[1]);
  expect(total).toBe(8);
  await expect(page.getByRole('button', { name: 'Complete signing' })).toBeDisabled();
  for (let i = 1; i <= total; i += 1) {
    await expect(page.getByText(`Page ${i} of ${total}`, { exact: true })).toBeVisible();
    await page.getByLabel('Full name').fill('Ahmed Salem');
    await page.getByRole('button', { name: 'Type instead' }).click();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: `Sign page ${i} of ${total}` }).click();
    await expect(page.getByText(`${i} of ${total} signed`, { exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Complete signing' }).click();
  await expect(page.getByRole('heading', { name: 'All pages signed' })).toBeVisible();

  /* ---------- customer: pay the first installment ---------- */
  await page.getByRole('link', { name: /Pay the first installment/ }).click();
  await expect(page).toHaveURL(/\/pay\//);
  await page.getByRole('button', { name: /^Pay / }).click();
  await expect(page.getByRole('heading', { name: 'Payment received' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/^Receipt /)).toBeVisible();

  /* ---------- the gateway delivers again: nothing new is recorded ---------- */
  const payToken = page.url().split('/').pop() ?? '';
  const session = await page.evaluate(async (token) => (await fetch(`/api/public/pay/${token}`)).json(), payToken);
  const event = {
    eventId: 'evt-e2e-replay-0001',
    reference: session.checkout.reference,
    amount: session.checkout.amount,
    currency: session.checkout.currency,
    status: 'succeeded'
  };
  const first = await postWebhook(page, event);
  const second = await postWebhook(page, event);
  expect(first).toMatchObject({ status: 200, body: { duplicateIgnored: true, status: 'succeeded' } });
  expect(second).toMatchObject({ status: 200, body: { duplicateIgnored: true } });
  const mismatch = await postWebhook(page, { ...event, eventId: 'evt-e2e-bad-0001', amount: event.amount + 1 });
  expect(mismatch.status).toBe(400);

  /* ---------- staff: the gate is open; create the project once ---------- */
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/sales\/contracts/);
  await expect(table).toBeVisible();
  await page.locator('tbody tr', { hasText: code }).first().click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('Signed pages 8/8');
  await detail.getByRole('button', { name: 'Convert to Project' }).click();
  const confirm = page.getByRole('dialog', { name: 'Convert to project?' });
  await confirm.getByRole('button', { name: 'Convert to Project' }).click();
  await expect(confirm).toBeHidden({ timeout: 15_000 });
  await expect(detail).not.toContainText('Convert to Project', { timeout: 15_000 });

  await postWebhook(page, { ...event, eventId: 'evt-e2e-replay-0002' });
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: /Project hand-offs/ }).click();
  await page.getByPlaceholder('Search contracts…').fill(code);
  await expect(page.locator('tbody tr', { hasText: code })).toHaveCount(1);
});
