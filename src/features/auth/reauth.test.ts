import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResponse } from 'msw';
import { createApiClient } from '../../lib/api/client';
import { ApiError } from '../../lib/api/errors';
import { ruleFor } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import { securitySettingsSchema } from '../settings/rules';
import { securitySettings } from '../../data/systemSettings';
import { authHandlers, DEMO_PASSWORD, DEMO_SIGN_IN_CODE } from '../../mocks/authMock';
import { createHandlers } from '../../mocks/createHandlers';
import { securityMock } from '../../mocks/securityMock';
import { securityContract } from '../security/repository';
import { DEMO_TOTP_SECRET, enrolTwoFactor, resetTwoFactorForTests } from '../security/twoFactor';
import { totp } from '../security/totp';
import {
  finishReauth,
  isReauthOpen,
  REAUTH_MESSAGE,
  REAUTH_OPERATIONS,
  requestReauth,
  signedInRecently
} from './reauth';

const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubFetch(...responses: Response[]) {
  const mock = vi.fn<typeof fetch>();
  responses.forEach((r) => mock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('SEC-04: the client asks for the password again and retries', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the call once more after the user confirmed', async () => {
    const fetchMock = stubFetch(reply(428, { message: REAUTH_MESSAGE }), reply(200, { ok: true }));
    const onReauthRequired = vi.fn(async () => true);
    const client = createApiClient('http://api.test', { onReauthRequired });
    await expect(client.request('PUT', '/security/users/emp-4/active', { body: { active: false } })).resolves.toEqual({
      ok: true
    });
    expect(onReauthRequired).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fails with the reason when the user cancels, and never asks twice for one call', async () => {
    stubFetch(reply(428, { message: REAUTH_MESSAGE }));
    const cancelled = createApiClient('http://api.test', { onReauthRequired: async () => false });
    const error = await cancelled.request('POST', '/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 428, message: REAUTH_MESSAGE });

    const fetchMock = stubFetch(reply(428, { message: REAUTH_MESSAGE }), reply(428, { message: REAUTH_MESSAGE }));
    const onReauthRequired = vi.fn(async () => true);
    const again = createApiClient('http://api.test', { onReauthRequired });
    await expect(again.request('POST', '/x')).rejects.toMatchObject({ status: 428 });
    expect(onReauthRequired).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('opens one prompt for any number of refused calls', async () => {
    const first = requestReauth();
    const second = requestReauth();
    expect(second).toBe(first);
    expect(isReauthOpen()).toBe(true);
    finishReauth(true);
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(isReauthOpen()).toBe(false);
  });

  it('keeps a password check for Settings › Security › reauthMinutes', () => {
    const at = Date.parse('2026-12-09T08:00:00Z');
    expect(signedInRecently(at, 5, at + 5 * 60_000)).toBe(true);
    expect(signedInRecently(at, 5, at + 5 * 60_000 + 1)).toBe(false);
    expect(signedInRecently(null, 5, at)).toBe(false);
    expect(securitySettingsSchema.shape.reauthMinutes.safeParse(0).success).toBe(false);
    expect(securitySettingsSchema.shape.reauthMinutes.safeParse(61).success).toBe(false);
    expect(securitySettingsSchema.shape.reauthMinutes.safeParse(5).success).toBe(true);
  });

  it('lists only write endpoints that exist', () => {
    REAUTH_OPERATIONS.forEach((key) => {
      const [domain, operation] = key.split('.');
      expect(ruleFor(domain, operation, false), key).toBeDefined();
    });
  });
});

const handlers = [...authHandlers, ...createHandlers(securityContract, securityMock, { domain: 'security' })];

async function call(method: string, path: string, body?: unknown, token?: string) {
  const request = new Request(new URL(`/api${path}`, location.origin), {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await getResponse(handlers, request);
  if (!response) throw new Error(`No handler for ${path}`);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const adminId = roles.find((role) => role.id === 'systemAdmin')?.userId ?? '';
const keepActive = (token: string) => call('PUT', `/security/users/${adminId}/active`, { active: true }, token);
const reauth = (token: string, body: Record<string, string>) => call('POST', '/auth/reauth', body, token);

describe('SEC-04: the mock API asks for a recent sign-in before a sensitive call', () => {
  beforeEach(() => {
    resetTwoFactorForTests();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-09T08:00:10Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('allows a sensitive call right after sign-in and asks again once the window has passed', async () => {
    const token = String((await call('POST', '/auth/demo/switch', { role: 'systemAdmin' })).body.accessToken);
    expect((await keepActive(token)).status).toBe(200);

    vi.setSystemTime(Date.now() + (securitySettings.reauthMinutes + 1) * 60_000);
    expect(await keepActive(token)).toMatchObject({ status: 428, body: { message: REAUTH_MESSAGE } });
    // Ordinary calls are not affected.
    expect((await call('GET', '/security/users', undefined, token)).status).toBe(200);

    expect(await reauth(token, { password: 'wrong' })).toMatchObject({
      status: 422,
      body: { fieldErrors: { password: 'auth.reauth.wrongPassword' } }
    });
    expect((await reauth(token, { password: DEMO_PASSWORD })).status).toBe(200);
    expect((await keepActive(token)).status).toBe(200);
  });

  it('asks for the authenticator code too when the account has one', async () => {
    await enrolTwoFactor(adminId, DEMO_TOTP_SECRET, await totp(DEMO_TOTP_SECRET));
    const token = String((await call('POST', '/auth/demo/switch', { role: 'systemAdmin' })).body.accessToken);
    vi.setSystemTime(Date.now() + 10 * 60_000);

    expect(await reauth(token, { password: DEMO_PASSWORD })).toMatchObject({
      status: 422,
      body: { fieldErrors: { code: 'auth.reauth.codeRequired' } }
    });
    expect(await reauth(token, { password: DEMO_PASSWORD, code: '123' })).toMatchObject({
      status: 422,
      body: { fieldErrors: { code: 'auth.reauth.wrongCode' } }
    });
    expect((await reauth(token, { password: DEMO_PASSWORD, code: DEMO_SIGN_IN_CODE })).status).toBe(200);
    expect((await keepActive(token)).status).toBe(200);
  });

  it('a session renewed through the refresh cookie must confirm the password first', async () => {
    await call('POST', '/auth/demo/switch', { role: 'systemAdmin' });
    const renewed = String((await call('POST', '/auth/refresh')).body.accessToken);
    expect((await keepActive(renewed)).status).toBe(428);
  });

  it('ends the session after repeated wrong passwords', async () => {
    const token = String((await call('POST', '/auth/demo/switch', { role: 'systemAdmin' })).body.accessToken);
    let last = 0;
    for (let i = 0; i < securitySettings.lockoutAttempts; i += 1)
      last = (await reauth(token, { password: 'x' })).status;
    expect(last).toBe(429);
    expect((await call('GET', '/security/users', undefined, token)).status).toBe(401);
  });
});
