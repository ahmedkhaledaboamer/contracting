import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers, DEMO_PASSWORD, DEMO_SIGN_IN_CODE, setPasswordChangedAtForTests } from './authMock';
import { getRole } from '../lib/permissions';
import { securitySettings } from '../data/systemSettings';
import { createHandlers } from './createHandlers';
import { securityMock } from './securityMock';
import { securityContract } from '../features/security/repository';
import { DEMO_TOTP_SECRET, resetTwoFactorForTests } from '../features/security/twoFactor';
import { totp } from '../features/security/totp';

const handlers = [...authHandlers, ...createHandlers(securityContract, securityMock, { domain: 'security' })];

async function call(path: string, body?: unknown, token?: string) {
  const request = new Request(new URL(`/api${path}`, location.origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await getResponse(handlers, request);
  if (!response) throw new Error(`No handler for ${path}`);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const login = (role: string) => call('/auth/login', { email: `${role}@demo.local`, password: DEMO_PASSWORD });
const codeIn = (steps: number) => totp(DEMO_TOTP_SECRET, Date.now() + steps * 30_000);

/** Signs a sensitive role in through forced enrolment and returns the access token. */
async function enrol(role: string) {
  const { body } = await login(role);
  expect(body).toMatchObject({ requiresEnrolment: true, secret: DEMO_TOTP_SECRET });
  const result = await call('/auth/2fa/enrol', { challengeId: body.challengeId, code: await codeIn(0) });
  expect(result.status).toBe(200);
  return (result.body.session as { accessToken: string }).accessToken;
}

describe('mock sign-in with mandatory 2FA', () => {
  beforeEach(() => {
    resetTwoFactorForTests();
    sessionStorage.clear();
    // A fixed clock in the middle of a 30-second step, so no test crosses a step boundary.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-17T08:00:10Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('gives a sensitive role no session until it enrols, and issues recovery codes once', async () => {
    const first = await login('ceo');
    expect(first.status).toBe(200);
    expect(first.body).not.toHaveProperty('accessToken');
    expect(first.body).toMatchObject({ requiresEnrolment: true });
    expect(String(first.body.otpauthUri)).toContain(`secret=${DEMO_TOTP_SECRET}`);

    const wrong = await call('/auth/2fa/enrol', { challengeId: first.body.challengeId, code: '111111' });
    expect(wrong.status).toBe(401);
    const ok = await call('/auth/2fa/enrol', { challengeId: first.body.challengeId, code: await codeIn(0) });
    expect(ok.status).toBe(200);
    expect(ok.body.recoveryCodes).toHaveLength(8);
    expect(ok.body.session).toMatchObject({ role: 'ceo' });
    // The challenge is spent.
    expect((await call('/auth/2fa/enrol', { challengeId: first.body.challengeId, code: await codeIn(0) })).status).toBe(
      401
    );
  });

  it('accepts the demo code 000000 to enrol and to sign in (mock API only)', async () => {
    const first = await login('gm');
    const enrolled = await call('/auth/2fa/enrol', { challengeId: first.body.challengeId, code: DEMO_SIGN_IN_CODE });
    expect(enrolled.status).toBe(200);
    const second = await login('gm');
    const ok = await call('/auth/2fa/verify', { challengeId: second.body.challengeId, code: DEMO_SIGN_IN_CODE });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ role: 'gm' });
  });

  it('asks an enrolled user for a code, refuses 123456 and replays, and accepts the next code', async () => {
    await enrol('accountant');
    const second = await login('accountant');
    expect(second.body).toEqual({ requiresTwoFactor: true, challengeId: expect.any(String) });
    const current = await codeIn(0);
    if (current !== '123456')
      expect((await call('/auth/2fa/verify', { challengeId: second.body.challengeId, code: '123456' })).status).toBe(
        401
      );
    // The code used to enrol cannot be used again.
    expect((await call('/auth/2fa/verify', { challengeId: second.body.challengeId, code: current })).status).toBe(401);
    const ok = await call('/auth/2fa/verify', { challengeId: second.body.challengeId, code: await codeIn(1) });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ role: 'accountant' });
  });

  it('signs a role outside the sensitive list straight in', async () => {
    const result = await login('salesEngineer');
    expect(result.body).toMatchObject({ role: 'salesEngineer', accessToken: expect.any(String) });
  });

  it('lets only the System Administrator list enrolments and reset a user, after which the user enrols again', async () => {
    await enrol('ceo');
    const accountantToken = await enrol('accountant');
    expect((await call('/security/2fa/users/emp-1/reset', {}, accountantToken)).status).toBe(403);

    const adminToken = await enrol('systemAdmin');
    const list = await getResponse(
      handlers,
      new Request(new URL('/api/security/2fa/users', location.origin), {
        headers: { Authorization: `Bearer ${adminToken}` }
      })
    );
    const rows = (await list?.json()) as { userId: string; enrolled: boolean; required: boolean }[];
    expect(rows.find((row) => row.userId === 'emp-1')).toMatchObject({ enrolled: true, required: true });

    expect((await call('/security/2fa/users/emp-1/reset', {}, adminToken)).status).toBe(200);
    expect((await login('ceo')).body).toMatchObject({ requiresEnrolment: true });
  });

  it('asks for a new password before signing in once the password has expired (S-14)', async () => {
    await call('/auth/2fa/enrol', { challengeId: (await login('gm')).body.challengeId, code: DEMO_SIGN_IN_CODE });
    setPasswordChangedAtForTests(
      getRole('gm').userId,
      Date.now() - (securitySettings.passwordExpiryDays + 1) * 86_400_000
    );
    const expired = await call('/auth/2fa/verify', {
      challengeId: (await login('gm')).body.challengeId,
      code: DEMO_SIGN_IN_CODE
    });
    expect(expired.body).toMatchObject({ passwordExpired: true, resetToken: expect.any(String) });
    expect(expired.body).not.toHaveProperty('accessToken');
    expect(
      (await call('/auth/reset-password', { token: expired.body.resetToken, password: 'A-new-passw0rd!' })).status
    ).toBe(200);
    const after = await call('/auth/2fa/verify', {
      challengeId: (await login('gm')).body.challengeId,
      code: DEMO_SIGN_IN_CODE
    });
    expect(after.body).toMatchObject({ role: 'gm' });
  });

  it('shows the recovery codes and still asks for a new password when enrolment meets an expired one (S-14)', async () => {
    setPasswordChangedAtForTests(
      getRole('ceo').userId,
      Date.now() - (securitySettings.passwordExpiryDays + 1) * 86_400_000
    );
    const first = await login('ceo');
    const enrolled = await call('/auth/2fa/enrol', { challengeId: first.body.challengeId, code: DEMO_SIGN_IN_CODE });
    expect(enrolled.body).toMatchObject({ passwordExpired: true, resetToken: expect.any(String) });
    expect(enrolled.body.recoveryCodes).toHaveLength(8);
    expect(enrolled.body).not.toHaveProperty('session');
  });
});
