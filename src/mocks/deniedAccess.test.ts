import { beforeEach, describe, expect, it } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers } from './authMock';
import { createHandlers } from './createHandlers';
import { deniedAccessLog, reviewsDeniedAccess } from './deniedAccess';
import { securityMock } from './securityMock';
import { securityContract } from '../features/security/repository';
import { roles } from '../lib/permissions';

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

const signIn = async (role: string) => String((await call('/auth/demo/switch', { role })).body.accessToken ?? '');

describe('SEC-07 / TC-07: refused calls are logged for security review', () => {
  beforeEach(() => {
    deniedAccessLog.length = 0;
    sessionStorage.clear();
  });

  it('records who was refused which endpoint, and when', async () => {
    const token = await signIn('salesManager');
    const refused = await call('/security/users', undefined, token);
    expect(refused.status).toBe(403);
    expect(deniedAccessLog).toHaveLength(1);
    expect(deniedAccessLog[0]).toMatchObject({
      endpoint: 'security.listUserAccounts',
      method: 'GET',
      path: '/api/security/users'
    });
    expect(deniedAccessLog[0].actorId).toMatch(/^emp-/);
    expect(Number.isNaN(Date.parse(deniedAccessLog[0].at))).toBe(false);
  });

  it('does not log calls that were allowed, or callers with no session', async () => {
    const token = await signIn('systemAdmin');
    expect((await call('/security/users', undefined, token)).status).toBe(200);
    expect((await call('/security/users')).status).toBe(401);
    expect(deniedAccessLog).toHaveLength(0);
  });

  it('shows the record to the CEO, the GM and the system administrator only', () => {
    const reviewers = roles.filter((role) => reviewsDeniedAccess(role.id)).map((role) => role.id);
    expect(reviewers.sort()).toEqual(['ceo', 'gm', 'systemAdmin']);
  });
});
