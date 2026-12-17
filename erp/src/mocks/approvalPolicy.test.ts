import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers } from './authMock';
import { createHandlers } from './createHandlers';
import { salesMock } from './salesMock';
import { securityMock } from './securityMock';
import { approvals, quotations } from '../data/chain';
import { suppliers } from '../data/suppliers';
import { deals } from '../data/deals';
import type { Quotation } from '../types/records';
import { salesContract } from '../features/sales/repository';
import { securityContract } from '../features/security/repository';
import { limitChanges } from '../features/security/delegationEngine';
import { approvalChains, stepsFor } from './approvalChainEngine';
import {
  cleanPolicy,
  DEFAULT_POLICY,
  type ApprovalPolicy,
  type PolicyStep,
  type RecordChain
} from '../features/security/approvalPolicy';
import { REAUTH_OPERATIONS } from '../features/auth/reauth';

/** ROL-06 / PRC-04 (backend Core/Tests/Feature/ApprovalPolicyTest.php): approval chains, extra steps, simulation. */
const handlers = [
  ...authHandlers,
  ...createHandlers(securityContract, securityMock, { domain: 'security' }),
  ...createHandlers(salesContract, salesMock, { domain: 'sales' })
];

async function send(method: string, path: string, body?: unknown, token?: string) {
  const request = new Request(new URL(`/api${path}`, location.origin), {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await getResponse(handlers, request);
  if (!response) throw new Error(`No handler for ${path}`);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function call(role: string, method: string, path: string, body?: unknown) {
  const token = String((await send('POST', '/auth/demo/switch', { role })).body.accessToken);
  return send(method, path, body, token);
}

const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

/** In force since yesterday. */
const setPolicy = (policy: Partial<ApprovalPolicy>) =>
  limitChanges.unshift({
    id: 'alc-1',
    limits: {},
    policy: cleanPolicy({ ...DEFAULT_POLICY, ...policy }),
    reason: 'Matrix',
    status: 'approved',
    proposedBy: 'emp-2',
    proposedAt: days(-1),
    decidedBy: 'emp-1',
    decidedAt: days(-1)
  });
const band = (steps: Partial<PolicyStep>[], kind = 'quotation') =>
  ({
    chains: { [kind]: [{ min: 0, max: null, steps: steps.map((s) => ({ roles: [], users: [], mode: 'any', ...s })) }] }
  }) as Partial<ApprovalPolicy>;

const quote = () => {
  quotations.push({
    id: 'q-t',
    code: 'QT-T',
    dealId: deals[0].id,
    clientId: 'c-t',
    ownerId: 'emp-4',
    makers: [],
    total: 5000,
    discount: 0,
    status: 'pendingApproval',
    paymentReview: 'gmPending',
    createdAt: days(-2)
  } as unknown as Quotation);
  approvals.push({
    id: 'ap-gm',
    code: 'AP-GM',
    quotationId: 'q-t',
    stage: 'gm',
    requestedBy: 'emp-4',
    requestedAt: days(-1),
    status: 'pending'
  });
};
const approve = (role: string) => call(role, 'POST', '/sales/quotations/approve', { ids: ['q-t'] });
const gmStage = () => approvals.find((a) => a.id === 'ap-gm')?.status;

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  limitChanges.length = 0;
  approvalChains.length = 0;
  quotations.length = 0;
  approvals.length = 0;
});

describe('ROL-06: approval chains', () => {
  it('with no chain the policy is empty and nothing changes', async () => {
    const review = await call('gm', 'GET', '/security/approval-limits');
    expect(review.body.policy).toEqual(DEFAULT_POLICY);
    const sim = await call('gm', 'POST', '/security/approval-policy/simulate', { kind: 'quotation', amount: 50000 });
    expect(sim.body).toMatchObject({ configured: false, fallback: null });
    expect(
      (await call('salesEngineer', 'POST', '/security/approval-policy/simulate', { kind: 'quotation', amount: 1 }))
        .status
    ).toBe(403);
    quote();
    expect((await call('gm', 'GET', '/security/approval-chains?kind=quotation&ids=q-t')).body).toEqual([]);
    expect((await approve('gm')).status).toBe(200);
    expect(approvalChains).toHaveLength(0);
    expect(REAUTH_OPERATIONS).toContain('security.proposeApprovalLimits');
  });

  it('a sequential chain holds each step, and nobody takes two', async () => {
    setPolicy(band([{ roles: ['gm'] }, { roles: ['ceo'] }]));
    quote();
    expect((await approve('ceo')).body.message).toBe('settings.policy.err.notYourStep');
    const held = await approve('gm');
    expect(held.status).toBe(202);
    expect((held.body.held as { current: number }[])[0].current).toBe(1);
    expect(gmStage()).toBe('pending');
    expect((await approve('gm')).body.message).toBe('security.roles.err.twoSteps');
    const inbox = await call('gm', 'GET', '/security/approval-chains?kind=quotation&ids=q-t');
    const chain = (inbox.body as unknown as { steps: { status: string }[] }[])[0];
    expect(chain.steps.map((s) => s.status)).toEqual(['done', 'current']);
    expect((await approve('ceo')).status).toBe(200);
    expect(gmStage()).toBe('approved');
    expect(approvalChains[0]).toMatchObject({ status: 'approved', version: 'alc-1' });
    expect(approvalChains[0].decisions.map((d) => d.role)).toEqual(['gm', 'ceo']);
  });

  it('a parallel step needs every role; a rejection closes the chain', async () => {
    setPolicy(band([{ roles: ['gm', 'ceo'], mode: 'all' }]));
    quote();
    expect((await approve('ceo')).status).toBe(202);
    expect((await approve('gm')).status).toBe(200);
    expect(gmStage()).toBe('approved');

    approvalChains.length = 0;
    quotations.length = 0;
    approvals.length = 0;
    quote();
    expect((await approve('gm')).status).toBe(202);
    await call('ceo', 'POST', '/sales/quotations/q-t/reject', { comment: 'Margin too low' });
    expect(approvalChains[0].status).toBe('rejected');
    // The chain history: who decided each step, when, and the rejection's note.
    const inbox = await call('gm', 'GET', '/security/approval-chains?kind=quotation&ids=q-t');
    const history = (inbox.body as unknown as RecordChain[])[0].history;
    expect(history[0].status).toBe('rejected');
    expect(
      history[0].decisions.map(({ by, role, approve: yes, step, note }) => ({ by, role, yes, step, note }))
    ).toEqual([
      { by: 'emp-2', role: 'gm', yes: true, step: 0, note: undefined },
      { by: 'emp-1', role: 'ceo', yes: false, step: 0, note: 'Margin too low' }
    ]);
    expect(history[0].decisions.every((d) => !Number.isNaN(Date.parse(d.at)))).toBe(true);
  });

  it('checks the policy and keeps it with the limits', async () => {
    const post = (policy: unknown) =>
      call('gm', 'POST', '/security/approval-limits', { limits: {}, policy, reason: 'Matrix' });
    expect((await post(band([{ roles: ['nobody' as never] }]))).body.message).toBe('settings.policy.err.role');
    expect((await post(band([]))).body.message).toBe('settings.policy.err.step');
    expect(
      (
        await post({
          chains: {
            payment: [
              { min: 0, max: 5000, steps: [{ roles: ['gm'], users: [], mode: 'any' }] },
              { min: 4000, max: null, steps: [{ roles: ['ceo'], users: [], mode: 'any' }] }
            ]
          }
        })
      ).body.message
    ).toBe('settings.policy.err.overlap');
    expect((await post({ advance: { percent: 140, role: 'gm' } })).body.message).toBe('settings.policy.err.advance');
    const made = await post(band([{ roles: ['gm'] }]));
    expect((made.body.pending as { policy: ApprovalPolicy }).policy.chains.quotation?.[0].steps[0].roles).toEqual([
      'gm'
    ]);
  });
});

describe('PRC-04: extra steps on purchase orders', () => {
  const supplier = suppliers[0];
  const before = { highRisk: supplier.highRisk };
  afterEach(() => Object.assign(supplier, before));

  it('adds advance and supplier-risk steps, and a budget step or block', () => {
    supplier.highRisk = true;
    const policy = cleanPolicy({
      ...DEFAULT_POLICY,
      ...band([{ roles: ['procurementManager'] }], 'purchaseOrder'),
      advance: { percent: 30, role: 'ceo' }
    });
    const chain = stepsFor('purchaseOrder', { amount: 1000, supplier: supplier.id, advance: 50 }, policy)!;
    expect(chain.steps.map((s) => s.reason ?? s.roles[0])).toEqual(['procurementManager', 'advance', 'supplierRisk']);
    expect(chain.steps[1].roles).toEqual(['ceo']);
    expect(stepsFor('payment', { amount: 1000 }, policy)).toBeNull();
  });

  it('a fresh install has default PO bands, so the extra steps apply without any setting', async () => {
    expect(DEFAULT_POLICY.chains.purchaseOrder?.map((b) => [b.min, b.max, b.steps[0].roles])).toEqual([
      [0, 50_000, ['procurementManager', 'gm', 'ceo']],
      [50_000, 200_000, ['gm', 'ceo']],
      [200_000, null, ['ceo']]
    ]);
    const simulate = async (amount: number, supplierId?: string) =>
      (await call('gm', 'POST', '/security/approval-policy/simulate', { kind: 'purchaseOrder', amount, supplierId }))
        .body as unknown as { configured: boolean; steps: { roles: string[]; reason?: string }[] };
    expect((await simulate(10_000)).steps.map((s) => s.roles)).toEqual([['procurementManager', 'gm', 'ceo']]);
    expect((await simulate(50_000)).steps.map((s) => s.roles)).toEqual([['gm', 'ceo']]);
    expect((await simulate(250_000)).steps.map((s) => s.roles)).toEqual([['ceo']]);
    supplier.highRisk = true;
    const risky = await simulate(10_000, supplier.id);
    expect(risky.configured).toBe(true);
    expect(risky.steps.map((s) => s.reason ?? 'band')).toEqual(['band', 'supplierRisk']);
    // Still editable: a policy without PO bands puts purchase orders back on the single limit.
    const none = cleanPolicy({ ...DEFAULT_POLICY, chains: {} });
    expect(stepsFor('purchaseOrder', { amount: 10_000, supplier: supplier.id }, none)).toBeNull();
  });

  it('a value no band covers, with no extra step, falls back to the single limit', async () => {
    setPolicy({
      chains: { purchaseOrder: [{ min: 100_000, max: null, steps: [{ roles: ['ceo'], users: [], mode: 'any' }] }] }
    });
    const sim = await call('gm', 'POST', '/security/approval-policy/simulate', { kind: 'purchaseOrder', amount: 1000 });
    expect(sim.body.configured).toBe(false);
  });

  it('the simulation shows the chain without creating anything', async () => {
    setPolicy(band([{ roles: ['gm'] }], 'purchaseOrder'));
    const sim = await call('gm', 'POST', '/security/approval-policy/simulate', {
      kind: 'purchaseOrder',
      amount: 1000,
      supplierId: supplier.id
    });
    expect(sim.body.configured).toBe(true);
    expect((sim.body.steps as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect(approvalChains).toHaveLength(0);
  });
});
