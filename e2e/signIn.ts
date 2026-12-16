import { createHmac } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

/*
 * Signs in through the login form, completing two-factor authentication when the role needs it.
 *
 * Sensitive roles (CEO, GM, Accountant, HR Manager, System Administrator, Procurement Manager) must use 2FA. With
 * the mock API every demo account enrols with the known demo secret below (DEMO_TOTP_SECRET in
 * src/features/security/twoFactor.ts), so the test computes the current code itself. This file deliberately
 * copies the small TOTP function instead of importing app source (see scripts/check-test-imports.mjs).
 */

export const DEMO_TOTP_SECRET = 'APEXAORADEMOTWOFACTORSECRETAAAAA';
export const DEMO_PASSWORD = 'Demo123!';

function base32(text: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text.toUpperCase()) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 TOTP: HMAC-SHA-1, 30-second steps, 6 digits. `steps` shifts the time by whole steps. */
export function totp(secret = DEMO_TOTP_SECRET, steps = 0, at = Date.now()): string {
  const counter = Math.floor(at / 30_000) + steps;
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  message.writeUInt32BE(counter >>> 0, 4);
  const mac = createHmac('sha1', base32(secret)).update(message).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

/** Fills the login form for `<role>@demo.local` and finishes 2FA set-up or the 2FA step if one appears. */
export async function signIn(page: Page, role: string) {
  await page.route(/fonts\.g/, (route) => route.abort());
  await page.goto('/');
  // The first load seeds every demo record in the browser; on a busy machine that alone can take over 20 s.
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', 'true', { timeout: 45_000 });
  await page.getByLabel('Email address').fill(`${role}@demo.local`);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await completeTwoFactor(page);
}

/** After "Sign in": finishes 2FA set-up or the 2FA step when one appears, and waits for the app shell. */
export async function completeTwoFactor(page: Page) {
  const shell = page.getByRole('button', { name: 'User menu' });
  const enrol = page.getByRole('heading', { name: 'Set up two-factor authentication' });
  const verify = page.getByLabel('Verification code');
  await expect(shell.or(enrol).or(verify)).toBeVisible({ timeout: 20_000 });

  if (await enrol.isVisible()) {
    // First sign-in of a sensitive role: add the authenticator, prove it, then acknowledge the recovery codes.
    await page.getByLabel('Authenticator code').fill(totp());
    await page.getByRole('button', { name: 'Verify and turn on' }).click();
    await page.getByRole('button', { name: 'I have saved my recovery codes' }).click();
  } else if (await verify.isVisible()) {
    // Enrolled already in this browser: the code of the next step, since the current one may have been used.
    await verify.fill(totp(DEMO_TOTP_SECRET, 1));
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
  }
  await expect(shell).toBeVisible({ timeout: 20_000 });
}
