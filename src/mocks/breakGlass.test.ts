import { beforeEach, describe, expect, it } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers } from './authMock';
import { createHandlers } from './createHandlers';
import { securityMock } from './securityMock';
import { financeMock } from './backofficeMock';
import { financeContract } from '../features/finance/repository';
import { securityContract } from '../features/security/repository';
import {
  activeGrantFor,
  BREAK_GLASS_MAX_HOURS,
  decideBreakGlass,
  listBreakGlass,
  requestBreakGlass,
  resetBreakGlassForTests
} from '../features/security/breakGlassEngine';
import { sensitiveAuditLog } from '../features/security/audit';
import { REAUTH_OPERATIONS } from '../features/auth/reauth';

const handlers = [
  ...authHandlers,
  ...createHandlers(securityContract, securityMock, { domain: 'security' }),
  ...createHandlers(financeContract, financeMock, { domain: 'finance' })
];

async function send(method: string, path: string, body?: unknown, token?: string, as?: string) {
  const request = new Request(new URL(`/api${path}`, location.origin), {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(as ? { 'X-Acting-As': as } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await getResponse(handlers, request);
  if (!response) throw new Error(`No handler for ${path}`);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function call(role: string, method: string, path: string, body?: unknown, as?: string) {
  const token = String((await send('POST', '/auth/demo/switch', { role })).body.accessToken);
  return send(method, path, body, token, as);
}

const ADMIN = 'emp-45';
const reason = 'Investigate the failed payment batch';

async function grant(input: object = {}) {
  const made = await call('systemAdmin', 'POST', '/security/break-glass', {
    roles: ['accountant'],
    operations: [],
    reason,
    hours: 2,
    ...input
  });
  expect(made.status).toBe(200);
  const id = String(made.body.id);
  expect((await call('ceo', 'POST', `/security/break-glass/${id}/decide`, { approve: true })).status).toBe(200);
  return id;
}

beforeEach(() => resetBreakGlassForTests());

describe('break-glass access', () => {
  it('is asked for by the System Administrator only, and approved by someone else', async () => {
    expect(
      (
        await call('accountant', 'POST', '/security/break-glass', {
          roles: ['hrManager'],
          operations: [],
          reason,
          hours: 1
        })
      ).status
    ).toBe(403);
    const made = await call('systemAdmin', 'POST', '/security/break-glass', {
      roles: ['accountant'],
      operations: [],
      reason,
      hours: 1
    });
    expect(made.body.status).toBe('pending');
    // Approving is for the CEO / GM only, and never the requester (engine rule, whoever the caller is).
    expect(
      (await call('systemAdmin', 'POST', `/security/break-glass/${String(made.body.id)}/decide`, { approve: true }))
        .status
    ).toBe(403);
    expect(() => decideBreakGlass(String(made.body.id), true, '', ADMIN)).toThrow('security.breakGlass.err.own');
    const rejected = await call('gm', 'POST', `/security/break-glass/${String(made.body.id)}/decide`, {
      approve: false
    });
    expect(rejected.body.message).toBe('security.breakGlass.err.note');
    expect(REAUTH_OPERATIONS).toContain('security.decideBreakGlass');
  });

  it('limits the scope, the reason and the hours', () => {
    const base = { roles: ['accountant' as const], operations: [], reason, hours: 1 };
    expect(() => requestBreakGlass({ ...base, roles: [] }, ADMIN)).toThrow('security.breakGlass.err.scope');
    expect(() => requestBreakGlass({ ...base, roles: ['ceo'] }, ADMIN)).toThrow('security.breakGlass.err.scope');
    expect(() => requestBreakGlass({ ...base, roles: [], operations: ['security.decideBreakGlass'] }, ADMIN)).toThrow(
      'security.breakGlass.err.scope'
    );
    expect(() => requestBreakGlass({ ...base, roles: [], operations: ['finance.nothing'] }, ADMIN)).toThrow(
      'security.breakGlass.err.scope'
    );
    expect(() => requestBreakGlass({ ...base, reason: 'because' }, ADMIN)).toThrow('security.breakGlass.err.reason');
    expect(() => requestBreakGlass({ ...base, hours: BREAK_GLASS_MAX_HOURS + 1 }, ADMIN)).toThrow(
      'security.breakGlass.err.hours'
    );
    requestBreakGlass(base, ADMIN);
    expect(() => requestBreakGlass(base, ADMIN)).toThrow('security.breakGlass.err.open');
  });

  it('expires by itself after its hours', () => {
    const made = requestBreakGlass({ roles: ['accountant'], operations: [], reason, hours: 2 }, ADMIN);
    decideBreakGlass(made.id, true, '', 'emp-1', new Date(Date.now() - 3 * 3_600_000));
    expect(activeGrantFor(ADMIN)).toBeUndefined();
    expect(listBreakGlass(ADMIN)[0]).toMatchObject({ status: 'expired', active: false });
  });

  it('lets the elevated user work in the lent role, and records every call', async () => {
    expect((await call('systemAdmin', 'GET', '/finance/petty-cash')).status).toBe(403);
    const id = await grant();
    const read = await call('systemAdmin', 'GET', '/finance/petty-cash', undefined, 'breakGlass:accountant');
    expect(read.status).toBe(200);
    // A role not lent is refused.
    expect((await call('systemAdmin', 'GET', '/finance/petty-cash', undefined, 'breakGlass:hrManager')).status).toBe(
      403
    );
    const [row] = listBreakGlass(ADMIN);
    expect(row.id).toBe(id);
    expect(row.actions[0]).toMatchObject({ operation: 'finance.listPetty', elevated: true, status: 200 });
    expect(sensitiveAuditLog.some((e) => e.action.includes(`[break-glass ${id}] finance.listPetty`))).toBe(true);
  });

  it('allows a lent operation without switching role', async () => {
    await grant({ roles: [], operations: ['finance.listPetty'] });
    expect((await call('systemAdmin', 'GET', '/finance/petty-cash')).status).toBe(200);
    expect(listBreakGlass(ADMIN)[0].actions[0]).toMatchObject({ operation: 'finance.listPetty', elevated: true });
  });

  it('never opens the second-person approvals of access', async () => {
    await grant();
    // The Accountant decides salary IBAN changes, but never with break-glass access.
    const refused = await call(
      'systemAdmin',
      'POST',
      '/security/changes/chg-x/decide',
      { approve: true },
      'breakGlass:accountant'
    );
    expect(refused.status).toBe(403);
    expect(listBreakGlass(ADMIN)[0].actions[0]).toMatchObject({
      operation: 'security.decideSensitiveChange',
      status: 403,
      elevated: true
    });
  });

  it('stops at once when revoked', async () => {
    const id = await grant();
    expect((await call('gm', 'POST', `/security/break-glass/${id}/revoke`)).body.status).toBe('revoked');
    const ended = await call('systemAdmin', 'GET', '/finance/petty-cash', undefined, 'breakGlass:accountant');
    expect(ended.status).toBe(403);
    expect(ended.body.message).toBe('security.breakGlass.err.ended');
    expect((await call('gm', 'POST', `/security/break-glass/${id}/revoke`)).status).toBe(409);
  });

  it('carries the grant in force with the session', async () => {
    await grant();
    const me = await call('systemAdmin', 'POST', '/auth/demo/switch', { role: 'systemAdmin' });
    expect(me.body.breakGlass).toMatchObject({ requesterId: ADMIN, roles: ['accountant'], active: true });
  });
});
