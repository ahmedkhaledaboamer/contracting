import { describe, expect, it } from 'vitest';
import type { GuaranteeInput } from '../../types/contracting';
import {
  claimProblem,
  extensionProblem,
  guaranteeProblem,
  guaranteeState,
  guaranteeTotals,
  releaseProblem
} from './guarantee';

const today = '2026-12-15';

const performance: GuaranteeInput = {
  kind: 'performance',
  bankName: 'Gulf Crescent Bank',
  bankReference: 'GCB-LG-26-0001',
  beneficiary: 'The client',
  projectId: 'prj-1',
  amount: 250_000,
  issueDate: '2026-03-01',
  expiryDate: '2027-09-30',
  marginPercent: 10
};
const live = { ...performance, status: 'active' as const };

describe('where a guarantee stands', () => {
  it('counts the days to its expiry and works out the margin the bank holds', () => {
    expect(guaranteeState(live, today)).toEqual({
      effectiveStatus: 'active',
      daysToExpiry: 289,
      expiringSoon: false,
      margin: 25_000
    });
  });

  it('is expiring soon within 30 days of its expiry, the expiry day included', () => {
    expect(guaranteeState({ ...live, expiryDate: '2027-01-14' }, today)).toMatchObject({
      daysToExpiry: 30,
      expiringSoon: true
    });
    expect(guaranteeState({ ...live, expiryDate: '2027-01-15' }, today).expiringSoon).toBe(false);
    expect(guaranteeState({ ...live, expiryDate: today }, today)).toMatchObject({
      effectiveStatus: 'active',
      daysToExpiry: 0,
      expiringSoon: true
    });
  });

  it('shows an active guarantee past its expiry as expired, and leaves the final statuses alone', () => {
    expect(guaranteeState({ ...live, expiryDate: '2026-12-14' }, today)).toMatchObject({
      effectiveStatus: 'expired',
      daysToExpiry: -1,
      expiringSoon: false
    });
    for (const status of ['released', 'claimed', 'cancelled'] as const)
      expect(guaranteeState({ ...live, status, expiryDate: '2026-01-01' }, today).effectiveStatus).toBe(status);
  });

  it('totals the exposure on the live ones and the margin on every one not released', () => {
    const totals = guaranteeTotals(
      [
        live,
        { ...live, amount: 100_000, expiryDate: '2027-01-05' },
        { ...live, amount: 40_000, marginPercent: 100, expiryDate: '2026-12-01' },
        { ...live, amount: 60_000, status: 'released' }
      ],
      today
    );
    expect(totals).toEqual({
      exposure: 350_000,
      active: 2,
      // 25,000 + 10,000 + 40,000 (the expired one's margin is still with the bank).
      marginHeld: 75_000,
      expiring: 1,
      expiringAmount: 100_000,
      expired: 1
    });
  });
});

describe('registering a guarantee', () => {
  it('accepts a complete one', () => {
    expect(guaranteeProblem(performance, today)).toBeUndefined();
    expect(guaranteeProblem({ ...performance, marginPercent: 0 }, today)).toBeUndefined();
  });

  it('needs the bank, its reference and the beneficiary', () => {
    expect(guaranteeProblem({ ...performance, bankName: ' ' }, today)).toBe('contracting.lg.err.bank');
    expect(guaranteeProblem({ ...performance, bankReference: '' }, today)).toBe('contracting.lg.err.reference');
    expect(guaranteeProblem({ ...performance, beneficiary: '' }, today)).toBe('contracting.lg.err.beneficiary');
  });

  it('ties every kind but a bid bond to a project; only a bid bond may name a tender', () => {
    expect(guaranteeProblem({ ...performance, projectId: undefined }, today)).toBe('contracting.lg.err.project');
    expect(guaranteeProblem({ ...performance, dealId: 'dl-1' }, today)).toBe('contracting.lg.err.deal');
    const bid = { ...performance, kind: 'bidBond' as const, projectId: undefined, dealId: 'dl-6' };
    expect(guaranteeProblem(bid, today)).toBeUndefined();
    expect(guaranteeProblem({ ...bid, dealId: undefined }, today)).toBeUndefined();
  });

  it('checks the amount, the dates and the margin', () => {
    expect(guaranteeProblem({ ...performance, amount: 0 }, today)).toBe('contracting.lg.err.amount');
    expect(guaranteeProblem({ ...performance, issueDate: '2026-12-16' }, today)).toBe('contracting.lg.err.issueDate');
    expect(guaranteeProblem({ ...performance, expiryDate: performance.issueDate }, today)).toBe(
      'contracting.lg.err.expiryDate'
    );
    expect(guaranteeProblem({ ...performance, marginPercent: 101 }, today)).toBe('contracting.lg.err.margin');
    expect(guaranteeProblem({ ...performance, kind: 'surety' as never }, today)).toBe('contracting.lg.err.kind');
  });
});

describe('changing a guarantee', () => {
  it('extends only an active one, to a later expiry', () => {
    expect(extensionProblem(live, '2027-12-31')).toBeUndefined();
    expect(extensionProblem(live, live.expiryDate)).toBe('contracting.lg.err.extension');
    expect(extensionProblem({ ...live, expiryDate: '2026-12-01' }, '2027-03-01')).toBeUndefined();
    expect(extensionProblem({ ...live, status: 'released' }, '2027-12-31')).toBe('contracting.lg.err.notActive');
  });

  it('releases an active one on a day between its issue and today, even past its expiry', () => {
    expect(releaseProblem(live, today, today)).toBeUndefined();
    expect(releaseProblem({ ...live, expiryDate: '2026-12-01' }, '2026-12-10', today)).toBeUndefined();
    expect(releaseProblem(live, '2026-12-16', today)).toBe('contracting.lg.err.releaseDate');
    expect(releaseProblem(live, '2026-02-01', today)).toBe('contracting.lg.err.releaseDate');
    expect(releaseProblem({ ...live, status: 'claimed' }, today, today)).toBe('contracting.lg.err.notActive');
  });

  it('records a claim only while it was valid, for no more than its amount', () => {
    expect(claimProblem(live, 250_000, today, today)).toBeUndefined();
    expect(claimProblem(live, 250_000.01, today, today)).toBe('contracting.lg.err.claimAmount');
    expect(claimProblem(live, 0, today, today)).toBe('contracting.lg.err.claimAmount');
    const lapsed = { ...live, expiryDate: '2026-12-01' };
    expect(claimProblem(lapsed, 1_000, '2026-12-10', today)).toBe('contracting.lg.err.claimExpired');
    expect(claimProblem(lapsed, 1_000, '2026-11-30', today)).toBeUndefined();
    expect(claimProblem(live, 1_000, '2026-12-16', today)).toBe('contracting.lg.err.claimDate');
    expect(claimProblem({ ...live, status: 'cancelled' }, 1_000, today, today)).toBe('contracting.lg.err.notActive');
  });
});
