import { describe, expect, it } from 'vitest';
import type { ProfitAndLoss } from '../../types/accounting';
import { computeCorporateTax, corporateTaxError, taxPeriods } from './corporateTax';

const name = { en: 'x', ar: 'x' };
const pnl = (revenue: number, rows: [string, number][], to = '2026-12-31'): ProfitAndLoss => {
  const expenses = rows.map(([code, amount]) => ({ accountId: `acc-${code}`, code, name, amount }));
  const total = expenses.reduce((s, r) => s + r.amount, 0);
  return {
    from: to.slice(0, 4) + '-01-01',
    to,
    revenue: { key: 'revenue', rows: [{ accountId: 'acc-4100', code: '4100', name, amount: revenue }], total: revenue },
    costOfSales: { key: 'costOfSales', rows: [], total: 0 },
    grossProfit: revenue,
    expenses: { key: 'expenses', rows: expenses, total },
    netProfit: revenue - total
  };
};
const percents: Record<string, number> = { 'acc-6510': 50, 'acc-6990': 100, 'acc-6999': 100 };
const percentOf = (id: string) => percents[id] ?? 0;

describe('corporate tax computation (UAE-02)', () => {
  it('adds the non-deductible share of each expense back to the accounting profit', () => {
    const ct = computeCorporateTax(
      pnl(5_000_000, [
        ['6200', 1_000_000],
        ['6510', 40_000],
        ['6990', 12_500],
        ['6999', 300_000]
      ]),
      percentOf
    );
    expect(ct.accountingProfit).toBe(3_647_500);
    expect(ct.adjustments.map((a) => [a.code, a.disallowed])).toEqual([
      ['6510', 20_000],
      ['6990', 12_500],
      ['6999', 300_000]
    ]);
    expect(ct.totalDisallowed).toBe(332_500);
    expect(ct.taxableIncome).toBe(3_980_000);
    expect(ct.zeroRateBand).toBe(375_000);
    expect(ct.taxableAtRate).toBe(3_605_000);
    expect(ct.corporateTax).toBe(324_450);
    expect(ct.reliefPossible).toBe(false);
  });

  it('taxes nothing up to the threshold or on a loss', () => {
    const small = computeCorporateTax(pnl(400_000, [['6200', 100_000]]), percentOf);
    expect(small.taxableIncome).toBe(300_000);
    expect(small.corporateTax).toBe(0);
    expect(small.reliefPossible).toBe(true);
    const loss = computeCorporateTax(pnl(100_000, [['6200', 250_000]]), percentOf);
    expect(loss.taxableIncome).toBe(-150_000);
    expect(loss.zeroRateBand).toBe(0);
    expect(loss.corporateTax).toBe(0);
    // Small Business Relief ends with tax periods ending in 2026.
    expect(computeCorporateTax(pnl(400_000, [], '2027-12-31'), percentOf).reliefPossible).toBe(false);
  });

  it('the non-deductible share is 0 to 100%', () => {
    expect(corporateTaxError(0)).toBeNull();
    expect(corporateTaxError(50)).toBeNull();
    expect(corporateTaxError(100)).toBeNull();
    expect(corporateTaxError(101)).toBe('acct.err.ctPercent');
    expect(corporateTaxError(-1)).toBe('acct.err.ctPercent');
  });

  it('tax periods follow the financial year', () => {
    expect(taxPeriods(1, '2026-12-09', 2)).toEqual([
      { id: '2026', from: '2026-01-01', to: '2026-12-31' },
      { id: '2025', from: '2025-01-01', to: '2025-12-31' }
    ]);
    expect(taxPeriods(4, '2026-02-10', 1)).toEqual([{ id: '2025/26', from: '2025-04-01', to: '2026-03-31' }]);
  });
});
