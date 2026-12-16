import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers } from './authMock';
import { createHandlers } from './createHandlers';
import { salesMock } from './salesMock';
import { securityMock } from './securityMock';
import { financeMock, hrMock } from './backofficeMock';
import { hrContract } from '../features/hr/repository';
import { financeContract } from '../features/finance/repository';
import { approvals, quotations } from '../data/chain';
import { cashAdvances, expenseClaims, pettyCash } from '../data/finance';
import type { Quotation } from '../types/records';
import { salesContract } from '../features/sales/repository';
import { securityContract } from '../features/security/repository';
import { areasOfRole, delegations, limitChanges } from '../features/security/delegationEngine';
import { userAccounts } from '../features/security/engine';
import { configureDelegatedAreas, rolesConflict } from '../lib/accessRules';
import { mayCall } from '../lib/accessPolicy';
import { canSeeNav } from '../lib/permissions';
import { actingChanged, authReducer, sessionAuthenticated } from '../store/authSlice';
import { employeeById } from '../data/employees';
import { REAUTH_OPERATIONS } from '../features/auth/reauth';

const handlers = [
  ...authHandlers,
  ...createHandlers(securityContract, securityMock, { domain: 'security' }),
  ...createHandlers(salesContract, salesMock, { domain: 'sales' }),
  ...createHandlers(hrContract, hrMock, { domain: 'hr' }),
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

/** One call as a role's demo person, in another of their roles or a delegation when `as` is given. */
async function call(role: string, method: string, path: string, body?: unknown, as?: string) {
  const token = String((await send('POST', '/auth/demo/switch', { role })).body.accessToken);
  return send(method, path, body, token, as);
}

const GM = 'emp-2';
const SALES_MANAGER = 'emp-3';
const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

async function delegate(input: object = {}) {
  const made = await call('gm', 'POST', '/security/delegations', {
    delegateId: SALES_MANAGER,
    areas: ['quotations'],
    startsAt: days(-1),
    endsAt: days(3),
    reason: 'Annual leave',
    ...input
  });
  expect(made.status).toBe(200);
  const id = String(made.body.id);
  await call('ceo', 'POST', `/security/delegations/${id}/decide`, { approve: true });
  return `delegation:${id}`;
}

const quote = (over: object = {}) => {
  quotations.push({
    id: 'q-t',
    code: 'QT-T',
    dealId: 'd-t',
    clientId: 'c-t',
    ownerId: 'emp-4',
    makers: [],
    total: 5000,
    discount: 0,
    status: 'pendingApproval',
    paymentReview: 'gmPending',
    createdAt: days(-2),
    ...over
  } as unknown as Quotation);
};
const approve = (role: string, as?: string) => call(role, 'POST', '/sales/quotations/approve', { ids: ['q-t'] }, as);

const accountOf = (id: string) => userAccounts.find((a) => a.employeeId === id)!;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  delegations.length = 0;
  limitChanges.length = 0;
  quotations.length = 0;
  approvals.length = 0;
  userAccounts.forEach((a) => {
    a.extraRoles = undefined;
    a.active = true;
  });
  configureDelegatedAreas(() => null);
  vi.useRealTimers();
});

describe('ROL-01: several roles per person', () => {
  it('the administrator gives them, never to themselves and never conflicting ones', async () => {
    const put = (role: string, id: string, list: string[]) =>
      call(role, 'PUT', `/security/users/${id}/roles`, { roles: list });
    expect((await put('ceo', 'emp-12', ['salesManager'])).status).toBe(403);
    expect((await put('systemAdmin', 'emp-45', ['accountant'])).body.message).toBe('security.users.blocked.self');
    for (const list of [['accountant'], ['gm'], ['systemAdmin']])
      expect((await put('systemAdmin', 'emp-12', list)).body.message).toBe('security.users.blocked.conflict');
    expect((await put('systemAdmin', 'emp-12', ['salesManager'])).body.extraRoles).toEqual(['salesManager']);
    expect(rolesConflict(['ceo'])).toBe(false);
  });

  it('a person works in one role at a time, and only in one they hold', async () => {
    accountOf('emp-12').extraRoles = ['salesManager'];
    expect((await call('projectManager', 'GET', '/sales/leads')).status).toBe(403);
    expect((await call('projectManager', 'GET', '/sales/leads', undefined, 'role:salesManager')).status).toBe(200);
    for (const as of ['role:gm', 'role:', 'gm', 'delegation:x'])
      expect((await call('projectManager', 'GET', '/security/2fa/me', undefined, as)).status).toBe(403);
  });

  it('one person never takes two steps of an approval', async () => {
    quote();
    approvals.push({
      id: 'a',
      code: 'A',
      quotationId: 'q-t',
      stage: 'accounts',
      requestedBy: 'emp-4',
      requestedAt: days(-1),
      status: 'approved',
      decidedBy: GM
    });
    expect((await approve('gm')).body.message).toBe('security.roles.err.twoSteps');
  });

  it('a renewed session keeps the role in use while it is still held', () => {
    const session = { user: employeeById['emp-12'], role: 'projectManager' as const, permissions: [] };
    let s = authReducer(undefined, sessionAuthenticated({ ...session, roles: ['projectManager', 'salesManager'] }));
    s = authReducer(s, actingChanged({ as: 'role:salesManager', role: 'salesManager' }));
    s = authReducer(s, sessionAuthenticated({ ...session, roles: ['projectManager', 'salesManager'] }));
    expect(s.role).toBe('salesManager');
    expect(authReducer(s, sessionAuthenticated(session)).role).toBe('projectManager');
    expect(authReducer(s, sessionAuthenticated({ ...session, user: employeeById['emp-3'] })).acting).toBeNull();
  });
});

describe('ROL-04: delegation', () => {
  it('is refused outside what the grantor may decide, without dates or a reason, and never approved by its parties', async () => {
    const post = (role: string, input: object) =>
      call(role, 'POST', '/security/delegations', {
        delegateId: SALES_MANAGER,
        areas: ['quotations'],
        startsAt: days(0),
        endsAt: days(3),
        reason: 'Leave',
        ...input
      });
    expect((await post('salesManager', {})).status).toBe(403);
    expect((await post('gm', { delegateId: GM })).body.message).toBe('security.delegation.err.self');
    expect((await post('gm', { delegateId: 'emp-45' })).body.message).toBe('security.delegation.err.account');
    expect((await post('technicalManager', {})).body.message).toBe('security.delegation.err.areas');
    expect((await post('gm', { endsAt: days(200) })).body.message).toBe('security.delegation.err.dates');
    expect((await post('gm', { endsAt: '' })).body.message).toBe('security.delegation.err.dates');
    expect((await post('gm', { reason: 'x' })).body.message).toBe('security.delegation.err.reason');
    const id = String((await post('gm', {})).body.id);
    const own = await call('gm', 'POST', `/security/delegations/${id}/decide`, { approve: true });
    expect(own.body.message).toBe('security.delegation.err.own');
    expect((await call('salesManager', 'GET', '/sales/approvals', undefined, `delegation:${id}`)).status).toBe(403);
    expect(areasOfRole('hrManager')).toEqual([]);
  });

  it('gives only what was delegated, between its dates, until revoked', async () => {
    quote({ ownerId: SALES_MANAGER });
    const as = await delegate();
    expect((await call('salesManager', 'GET', '/sales/quotations', undefined, as)).status).toBe(200);
    expect((await call('salesManager', 'GET', '/security/users', undefined, as)).status).toBe(403);
    expect((await call('salesEngineer', 'GET', '/sales/quotations', undefined, as)).status).toBe(403);
    // Their own quotation, even in the GM's place.
    expect((await approve('salesManager', as)).body.message).toBe('quotes.blocked.ownQuote');
    expect((await approve('salesManager')).status).toBe(403);

    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 4 * 86_400_000);
    const late = await approve('salesManager', as);
    expect([late.status, late.body.message]).toEqual([403, 'security.delegation.err.ended']);
    now.mockRestore();

    await call('gm', 'POST', `/security/delegations/${as.split(':')[1]}/revoke`, {});
    expect((await call('salesManager', 'GET', '/sales/quotations', undefined, as)).status).toBe(403);
  });

  it('never decides what the grantor raised or above the cap, and stops when the grantor is deactivated', async () => {
    quote({ makers: [GM] });
    const as = await delegate({ maxAmount: 10 });
    expect((await approve('salesManager', as)).body.message).toBe('security.delegation.err.grantorOwn');
    quotations[0].makers = [];
    expect((await approve('salesManager', as)).body.message).toBe('security.delegation.err.cap');
    accountOf(GM).active = false;
    expect((await approve('salesManager', as)).status).toBe(403);
  });

  it('reads outside the areas as the delegate themselves, never with what the grantor sees (audit S-1)', async () => {
    // The accountant's invoices, lent to the Technical Manager: the accountant reads every salary, the delegate does not.
    const made = await call('accountant', 'POST', '/security/delegations', {
      delegateId: 'emp-11',
      areas: ['invoices'],
      startsAt: days(-1),
      endsAt: days(3),
      reason: 'Annual leave'
    });
    expect(made.body.message).toBeUndefined();
    await call('ceo', 'POST', `/security/delegations/${String(made.body.id)}/decide`, { approve: true });
    const as = `delegation:${String(made.body.id)}`;
    const paid = (body: unknown) => (body as { basic: number }[]).some((p) => p.basic > 0);
    expect(paid((await call('accountant', 'GET', '/hr/profiles')).body)).toBe(true);
    const own = await call('technicalManager', 'GET', '/hr/profiles');
    const lent = await call('technicalManager', 'GET', '/hr/profiles', undefined, as);
    expect(lent).toEqual(own);
    expect(paid(lent.body)).toBe(false);
    expect((await call('technicalManager', 'GET', '/finance/payroll', undefined, as)).status).toBe(403);
  });

  it('never joins roles that check each other (audit S-9)', async () => {
    const made = await call('procurementManager', 'POST', '/security/delegations', {
      delegateId: 'emp-43',
      areas: ['purchasing'],
      startsAt: days(0),
      endsAt: days(3),
      reason: 'Leave'
    });
    expect(made.body.message).toBe('security.delegation.err.conflict');
  });

  it('passes pending items to the delegate within scope and cap, records each decision and gives them back (ROL-04)', async () => {
    const waitingForGm = (id: string, requestedAt: string, over: object = {}) => {
      quote({ id, code: id.toUpperCase(), ...over });
      approvals.push({
        id: `ap-${id}`,
        code: `AP-${id}`,
        quotationId: id,
        stage: 'gm',
        requestedBy: 'emp-4',
        requestedAt,
        status: 'pending'
      });
    };
    // Waiting before the delegation starts.
    waitingForGm('q-t', days(-2));
    const as = await delegate();
    const id = as.split(':')[1];
    const pending = (role: string, dlg: string, header?: string) =>
      call(role, 'GET', `/security/delegations/${dlg}/pending`, undefined, header);
    const listed = await pending('salesManager', id);
    expect(listed.status).toBe(200);
    expect(listed.body).toMatchObject([
      { kind: 'quotation', id: 'q-t', code: 'Q-T', area: 'quotations', operation: 'sales.approveQuotations' }
    ]);
    expect(((await pending('salesManager', id, as)).body as unknown as unknown[]).length).toBe(1);
    expect(((await pending('gm', id)).body as unknown as unknown[]).length).toBe(1);
    expect((await pending('accountant', id)).status).toBe(403);
    expect((delegations[0] as { includePending: boolean }).includePending).toBe(true);

    // Above the cap, or the delegate's own: not theirs.
    const capped = (await delegate({ delegateId: 'emp-11', maxAmount: 10 })).split(':')[1];
    expect((await pending('technicalManager', capped)).body).toEqual([]);
    quotations[0].ownerId = SALES_MANAGER;
    expect((await pending('salesManager', id)).body).toEqual([]);
    quotations[0].ownerId = 'emp-4';

    // Without "include pending items": only what is raised from its start on.
    const later = await delegate({ delegateId: 'emp-11', includePending: false });
    expect((await pending('technicalManager', later.split(':')[1])).body).toEqual([]);
    expect((await approve('technicalManager', later)).body.message).toBe('security.delegation.err.notIncluded');

    // Decided by the delegate on behalf of the GM, and recorded so.
    pettyCash.push({
      id: 'pc-t',
      code: 'PC-T',
      employeeId: 'emp-4',
      category: { en: 'Taxi', ar: 'تاكسي' },
      description: { en: 'Taxi', ar: 'تاكسي' },
      amount: 50,
      date: days(-1).slice(0, 10),
      status: 'pending'
    });
    const money = await delegate({ areas: ['payments'] });
    const listedPetty = (await pending('salesManager', money.split(':')[1])).body as unknown as { id: string }[];
    expect(listedPetty.map((x) => x.id)).toContain('pc-t');
    // Cash advances and expense claims waiting for the GM are listed too.
    cashAdvances.push({
      id: 'adv-t',
      code: 'ADV-T',
      employeeId: 'emp-4',
      purpose: 'Site consumables',
      amount: 300,
      dueDate: days(3).slice(0, 10),
      status: 'pending',
      requestedBy: 'emp-4',
      createdAt: days(-1),
      settlements: [],
      spent: 0,
      returnedTotal: 0,
      outstanding: 300,
      overdue: false
    });
    expenseClaims.push({
      id: 'clm-t',
      code: 'CLM-T',
      employeeId: 'emp-4',
      purpose: 'Site visit',
      lines: [],
      total: 50,
      vat: 0,
      status: 'pending',
      requestedBy: 'emp-4',
      createdAt: days(-1)
    });
    const listedMoney = (await pending('salesManager', money.split(':')[1])).body as unknown as {
      id: string;
      kind: string;
      operation: string;
    }[];
    expect(listedMoney.filter((x) => ['adv-t', 'clm-t'].includes(x.id))).toMatchObject([
      { id: 'adv-t', kind: 'cashAdvance', operation: 'finance.decideAdvances' },
      { id: 'clm-t', kind: 'expenseClaim', operation: 'finance.decideClaims' }
    ]);
    cashAdvances.splice(
      cashAdvances.findIndex((a) => a.id === 'adv-t'),
      1
    );
    expenseClaims.splice(
      expenseClaims.findIndex((c) => c.id === 'clm-t'),
      1
    );
    const done = await call(
      'salesManager',
      'POST',
      '/finance/petty-cash/decide',
      { ids: ['pc-t'], approve: true },
      money
    );
    expect(done.status).toBe(200);
    expect(delegations.find((d) => d.id === money.split(':')[1])!.decisions[0]).toMatchObject({
      by: SALES_MANAGER,
      onBehalfOf: GM,
      operation: 'finance.decidePetty',
      kind: 'pettyCash',
      subject: 'pc-t',
      approve: true
    });
    pettyCash.splice(
      pettyCash.findIndex((c) => c.id === 'pc-t'),
      1
    );

    // Revoked: nothing is the delegate's any more.
    waitingForGm('q-u', days(0));
    expect(((await pending('salesManager', id)).body as unknown as unknown[]).length).toBe(2);
    await call('gm', 'POST', `/security/delegations/${id}/revoke`, {});
    expect((await pending('salesManager', id)).body).toEqual([]);
  });

  it('shows only the pages and calls of the delegated areas', () => {
    configureDelegatedAreas(() => ['quotations']);
    expect(mayCall('gm', 'sales', 'approveQuotations', false)).toBe(true);
    expect(mayCall('gm', 'finance', 'decidePayments', false)).toBe(false);
    expect(mayCall('gm', 'security', 'myTwoFactor', true)).toBe(true);
    expect(canSeeNav('gm', { id: 'quotations', dept: 'sales' })).toBe(true);
    expect(canSeeNav('gm', { id: 'payments', dept: 'finance' })).toBe(false);
  });
});

describe('ROL-06: approval limits', () => {
  const propose = (role: string, limits: object, reason = 'New matrix') =>
    call(role, 'POST', '/security/approval-limits', { limits, reason });

  it('are empty until set and changed by two people', async () => {
    quote({ ownerId: GM }); // refused later by the engine: the limit itself lets it through
    expect((await approve('gm')).body.message).toBe('quotes.blocked.ownQuote');
    expect((await propose('accountant', {})).status).toBe(403);
    expect((await propose('gm', { quotation: { limit: -1, above: 'gm' } })).body.message).toBe(
      'settings.limits.err.amount'
    );
    const made = await propose('gm', { quotation: { limit: 1000, above: 'ceo' } });
    const { id } = made.body.pending as { id: string };
    const decide = (role: string) => call(role, 'POST', `/security/approval-limits/${id}/decide`, { approve: true });
    expect((await decide('gm')).body.message).toBe('settings.limits.err.own');
    expect((await approve('gm')).body.message).toBe('quotes.blocked.ownQuote');
    expect((await decide('ceo')).status).toBe(200);
    expect((await approve('gm')).body.message).toBe('settings.limits.err.ceo');
  });

  it('lifting a limit does not let through a request raised under it', async () => {
    limitChanges.push(
      {
        id: '2',
        limits: {},
        reason: 'Lifted',
        status: 'approved',
        proposedBy: 'emp-1',
        proposedAt: days(-1),
        decidedBy: GM,
        decidedAt: days(-1)
      },
      {
        id: '1',
        limits: { quotation: { limit: 10, above: 'ceo' } },
        reason: 'Set',
        status: 'approved',
        proposedBy: GM,
        proposedAt: days(-9),
        decidedBy: 'emp-1',
        decidedAt: days(-9)
      }
    );
    quote();
    expect((await approve('gm')).body.message).toBe('settings.limits.err.ceo');
    quotations[0].createdAt = days(0);
    expect((await approve('gm')).body.message).not.toBe('settings.limits.err.ceo');
  });
});

describe('B1/B15: a limit governs only the final approval', () => {
  const ACCOUNTANT = 'emp-13';
  const withAccountsStep = (over: object = {}) => {
    quote({ paymentReview: 'accountsPending', ...over });
    approvals.push({
      id: 'ap-t',
      code: 'AP-T',
      quotationId: 'q-t',
      stage: 'accounts',
      requestedBy: 'emp-4',
      requestedAt: days(-1),
      status: 'pending'
    });
  };
  const limitAboveCeo = () =>
    limitChanges.push({
      id: '1',
      limits: { quotation: { limit: 1, above: 'ceo' } },
      reason: 'Set',
      status: 'approved',
      proposedBy: GM,
      proposedAt: days(-9),
      decidedBy: 'emp-1',
      decidedAt: days(-9)
    });
  const review = () => call('accountant', 'POST', '/sales/quotations/q-t/payment-review', { approve: true });

  it('never blocks the Accounts step and never leaves a request nobody may approve', async () => {
    limitAboveCeo();
    withAccountsStep();
    expect((await review()).status).toBe(200);
    expect((await approve('gm')).body.message).toBe('settings.limits.err.ceo');
    expect((await approve('ceo')).body?.message).not.toBe('settings.limits.err.ceo');
  });

  it('refuses the Accounts review of a quotation the accountant made (B15)', async () => {
    withAccountsStep({ makers: [ACCOUNTANT] });
    expect((await review()).body.message).toBe('quotes.blocked.ownQuote');
  });
});

describe('S-6: the salary bank account needs a recent sign-in', () => {
  afterEach(() => vi.useRealTimers());

  it('asks for the password again once the sign-in is no longer recent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const token = String((await send('POST', '/auth/demo/switch', { role: 'hrManager' })).body.accessToken);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    const answer = await send(
      'PUT',
      '/hr/employees/emp-11/salary-account',
      { bankIban: 'AE630330000010123456789' },
      token
    );
    expect(answer.status).toBe(428);
    // The rest of the employee record does not ask again.
    expect(REAUTH_OPERATIONS).not.toContain('hr.updateEmployee');
  });
});
