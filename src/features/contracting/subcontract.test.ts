import { describe, expect, it } from 'vitest';
import type { SubcontractInput, SubcontractorInput } from '../../types/contracting';
import {
  agreementProblem,
  cumulativeOf,
  documentAlert,
  previousOf,
  subcontractFigures,
  subcontractorAlert,
  subcontractorProblem,
  subcontractProblem,
  type SubcontractCalcInput
} from './subcontract';

/** AED 200,000 agreement, 10% retention, 10% advance, after a first certificate of AED 50,000. */
const base: SubcontractCalcInput = {
  agreementValue: 200_000,
  retentionPercent: 10,
  advancePercent: 10,
  vatRate: 5,
  cumulativeAmount: 90_000,
  backCharges: 1_500,
  previous: { amount: 50_000, retention: 5_000, advanceRecovery: 5_000 }
};

describe('subcontractor certificate figures', () => {
  it('values the period as the work to date less the last approved certificate', () => {
    expect(subcontractFigures(base)).toEqual({
      previousAmount: 50_000,
      cumulativeAmount: 90_000,
      thisAmount: 40_000,
      percentComplete: 45,
      retentionCumulative: 9_000,
      retentionThis: 4_000,
      advance: 20_000,
      advanceCumulative: 9_000,
      advanceThis: 4_000,
      backCharges: 1_500,
      // 40,000 − 4,000 retention − 4,000 advance − 1,500 back-charges
      net: 30_500,
      vat: 1_525,
      total: 32_025
    });
  });

  it('recovers the advance in full by completion, never more', () => {
    const done = subcontractFigures({ ...base, cumulativeAmount: 200_000 });
    expect(done.advanceCumulative).toBe(20_000);
    expect(done.advanceThis).toBe(15_000);
    expect(done.percentComplete).toBe(100);
  });

  it('has nothing to recover without an advance, and starts from zero on the first certificate', () => {
    const first = subcontractFigures({
      ...base,
      advancePercent: 0,
      backCharges: 0,
      previous: { amount: 0, retention: 0, advanceRecovery: 0 }
    });
    expect(first).toMatchObject({ thisAmount: 90_000, retentionThis: 9_000, advance: 0, advanceThis: 0, net: 81_000 });
  });

  it('reads the work to date as an amount or a percent of the value', () => {
    expect(cumulativeOf('percent', 45, 200_000)).toBe(90_000);
    expect(cumulativeOf('percent', 33.333, 1_000)).toBe(333.33);
    expect(cumulativeOf('amount', 1_234.567, 200_000)).toBe(1_234.57);
  });

  it('hands the last approved certificate on to the next one', () => {
    expect(previousOf([])).toEqual({ amount: 0, retention: 0, advanceRecovery: 0 });
    const one = { ...base, cumulativeAmount: 50_000, previous: { amount: 0, retention: 0, advanceRecovery: 0 } };
    expect(previousOf([one, base])).toEqual({ amount: 90_000, retention: 9_000, advanceRecovery: 9_000 });
  });
});

describe('subcontractor certificate rules', () => {
  const ok = { ...base, periodEnd: '2026-11-30', backChargeNote: 'Scaffolding hire' };

  it('accepts work between the last certificate and the agreement value', () => {
    expect(subcontractProblem(ok)).toBeUndefined();
    expect(subcontractProblem({ ...ok, cumulativeAmount: 50_000 })).toBeUndefined();
    expect(subcontractProblem({ ...ok, cumulativeAmount: 200_000 })).toBeUndefined();
  });

  it('refuses work below what was certified, past the value, or a bad date', () => {
    expect(subcontractProblem({ ...ok, cumulativeAmount: 49_999 })).toBe('contracting.spc.err.belowPrevious');
    expect(subcontractProblem({ ...ok, cumulativeAmount: 200_000.01 })).toBe('contracting.spc.err.overValue');
    expect(subcontractProblem({ ...ok, cumulativeAmount: NaN })).toBe('contracting.spc.err.belowPrevious');
    expect(subcontractProblem({ ...ok, periodEnd: '2026-11-31' })).toBe('contracting.spc.err.periodEnd');
  });

  it('needs back-charges of zero or more, explained', () => {
    expect(subcontractProblem({ ...ok, backCharges: -1 })).toBe('contracting.spc.err.backCharges');
    expect(subcontractProblem({ ...ok, backChargeNote: ' ' })).toBe('contracting.spc.err.backChargeNote');
    expect(subcontractProblem({ ...ok, backCharges: 0, backChargeNote: undefined })).toBeUndefined();
  });
});

describe('agreements and subcontractors', () => {
  const agreement: SubcontractInput = {
    subcontractorId: 'sbc-1',
    projectId: 'prj-1',
    scope: 'Waterproofing of basement and roof',
    trades: ['waterproofing'],
    value: 85_000,
    retentionPercent: 10,
    advancePercent: 0,
    startDate: '2026-10-01',
    endDate: '2027-01-31'
  };
  const subcontractor: SubcontractorInput = {
    name: { en: 'Gulf Seal Waterproofing', ar: 'الخليج سيل للعزل' },
    trades: ['waterproofing'],
    contactPerson: 'Site manager',
    phone: '+971 50 000 0000',
    email: 'info@example.ae',
    licenceNo: 'CN-1234567',
    licenceExpiry: '2027-06-30',
    insuranceExpiry: '2027-03-31',
    rating: 4,
    status: 'active'
  };

  it('checks an agreement', () => {
    expect(agreementProblem(agreement)).toBeUndefined();
    expect(agreementProblem({ ...agreement, scope: ' ' })).toBe('contracting.sct.err.scope');
    expect(agreementProblem({ ...agreement, trades: [] })).toBe('contracting.sct.err.trades');
    expect(agreementProblem({ ...agreement, value: 0 })).toBe('contracting.sct.err.value');
    expect(agreementProblem({ ...agreement, advancePercent: 101 })).toBe('contracting.sct.err.percent');
    expect(agreementProblem({ ...agreement, endDate: '2026-09-30' })).toBe('contracting.sct.err.dates');
  });

  it("checks a subcontractor's details", () => {
    expect(subcontractorProblem(subcontractor)).toBeUndefined();
    expect(subcontractorProblem({ ...subcontractor, name: { en: 'X', ar: '' } })).toBe('contracting.sub.err.name');
    expect(subcontractorProblem({ ...subcontractor, trades: [] })).toBe('contracting.sub.err.trades');
    expect(subcontractorProblem({ ...subcontractor, licenceNo: '' })).toBe('contracting.sub.err.licence');
    expect(subcontractorProblem({ ...subcontractor, insuranceExpiry: '' })).toBe('contracting.sub.err.dates');
    expect(subcontractorProblem({ ...subcontractor, rating: 6 })).toBe('contracting.sub.err.rating');
    expect(subcontractorProblem({ ...subcontractor, rating: 2.5 })).toBe('contracting.sub.err.rating');
  });

  it('flags a licence or an insurance that expired or expires within 30 days', () => {
    const today = '2026-12-15';
    expect(documentAlert('2026-12-14', today)).toBe('expired');
    expect(documentAlert('2026-12-15', today)).toBe('expiring');
    expect(documentAlert('2027-01-14', today)).toBe('expiring');
    expect(documentAlert('2027-01-15', today)).toBeUndefined();
    expect(subcontractorAlert({ licenceExpiry: '2027-06-30', insuranceExpiry: '2027-01-01' }, today)).toBe('expiring');
    expect(subcontractorAlert({ licenceExpiry: '2026-12-01', insuranceExpiry: '2027-01-01' }, today)).toBe('expired');
    expect(subcontractorAlert({ licenceExpiry: '2027-06-30', insuranceExpiry: '2027-06-30' }, today)).toBeUndefined();
  });
});
