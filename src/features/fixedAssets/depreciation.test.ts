import { beforeEach, describe, expect, it } from 'vitest';
import { journalEntries } from '../../data/accounting';
import { fixedAssets } from '../../data/fixedAssets';
import { mayCall } from '../../lib/accessPolicy';
import type { FixedAsset } from '../../types/fixedAssets';
import {
  accountByKey,
  cashFlow,
  closePeriod,
  resetBooksForTests,
  round2,
  syncLedger,
  today
} from '../accounting/engine';
import {
  chargeFor,
  fixedAssetRegister,
  monthEnd,
  monthlyCharge,
  resetDepreciationForTests,
  runDepreciation,
  setFixedAsset
} from './engine';

const ACCOUNTANT = 'emp-13';

const monthsAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 7);
};

const asset = (over: Partial<FixedAsset> = {}): FixedAsset => ({
  assetId: 'x',
  code: 'AST-X',
  name: 'Test',
  kind: 'tool',
  cost: 12_000,
  residualValue: 0,
  usefulLifeMonths: 48,
  startDate: '2025-01-01',
  openingAccumulated: 0,
  ...over
});

describe('straight-line depreciation', () => {
  it('charges (cost − residual) ÷ useful life each month, capped at what is left', () => {
    expect(monthlyCharge(asset())).toBe(250);
    expect(monthlyCharge(asset({ cost: 23_000, residualValue: 3_000, usefulLifeMonths: 60 }))).toBe(333.33);
    expect(chargeFor(asset(), '2025-06', [])).toBe(250);
    expect(chargeFor(asset({ startDate: '2025-07-01' }), '2025-06', [])).toBe(0);
    expect(chargeFor(asset({ openingAccumulated: 11_900 }), '2025-06', [])).toBe(100);
    expect(chargeFor(asset({ openingAccumulated: 12_000 }), '2025-06', [])).toBe(0);
    expect(monthEnd('2026-02')).toBe('2026-02-28');
  });

  it('starts from a register that adds up to the opening balances', () => {
    expect(round2(fixedAssets.reduce((s, a) => s + a.cost, 0))).toBe(240_000);
    expect(round2(fixedAssets.reduce((s, a) => s + a.openingAccumulated, 0))).toBe(60_000);
  });
});

describe('monthly depreciation run', () => {
  beforeEach(() => {
    resetBooksForTests();
    resetDepreciationForTests();
    syncLedger();
  });

  it('posts one balanced entry, Dr depreciation / Cr accumulated depreciation, for every asset', () => {
    const month = monthsAgo(1);
    const expected = round2(fixedAssets.reduce((s, a) => s + monthlyCharge(a), 0));
    const run = runDepreciation(month, ACCOUNTANT);
    expect(run.total).toBe(expected);
    expect(run.lines).toHaveLength(fixedAssets.length);
    expect(run.date).toBe(monthEnd(month));

    const entry = journalEntries.find((e) => e.id === run.entryId)!;
    expect(entry).toMatchObject({ status: 'posted', source: 'depreciation', postedBy: ACCOUNTANT });
    const debit = round2(entry.lines.reduce((s, l) => s + l.debit, 0));
    const credit = round2(entry.lines.reduce((s, l) => s + l.credit, 0));
    expect(debit).toBe(expected);
    expect(credit).toBe(expected);
    expect(entry.lines.filter((l) => l.debit > 0).every((l) => l.accountId === accountByKey('depreciation').id)).toBe(
      true
    );
    expect(
      entry.lines.filter((l) => l.credit > 0).every((l) => l.accountId === accountByKey('accumulatedDepreciation').id)
    ).toBe(true);

    const row = fixedAssetRegister().assets[0];
    expect(row.accumulated).toBe(round2(row.openingAccumulated + row.monthlyCharge));
    expect(row.bookValue).toBe(round2(row.cost - row.accumulated));
    expect(row.lastMonth).toBe(month);
  });

  it('runs once per asset per month', () => {
    const month = monthsAgo(1);
    runDepreciation(month, ACCOUNTANT);
    expect(() => runDepreciation(month, ACCOUNTANT)).toThrow('fixedAssets.err.alreadyRun');
    expect(journalEntries.filter((e) => e.source === 'depreciation')).toHaveLength(1);
    // The next month is a separate charge.
    expect(runDepreciation(monthsAgo(0), ACCOUNTANT).total).toBeGreaterThan(0);
  });

  it('refuses a closed period, a future month and a month before the books', () => {
    const month = monthsAgo(2);
    closePeriod(month, ACCOUNTANT);
    expect(() => runDepreciation(month, ACCOUNTANT)).toThrow('acct.err.periodClosed');
    expect(() => runDepreciation(monthsAgo(-1), ACCOUNTANT)).toThrow('fixedAssets.err.month');
    expect(() => runDepreciation('2024-12', ACCOUNTANT)).toThrow('fixedAssets.err.month');
    expect(journalEntries.some((e) => e.source === 'depreciation')).toBe(false);
  });

  it('shows the charge as a non-cash add-back in the cash flow statement', () => {
    const month = monthsAgo(1);
    const from = `${month}-01`;
    const before = cashFlow(from, today());
    const run = runDepreciation(month, ACCOUNTANT);
    const after = cashFlow(from, today());
    expect(after.adjustments.find((r) => r.key === 'depreciation')?.amount).toBe(run.total);
    expect(after.netProfit).toBe(round2(before.netProfit - run.total));
    expect(after.operating).toBe(before.operating);
    expect(after.closingCash).toBe(before.closingCash);
    expect(after.difference).toBe(0);
  });

  it('applies changed settings to later months only, and only the Accountant runs it', () => {
    const month = monthsAgo(1);
    runDepreciation(month, ACCOUNTANT);
    const first = fixedAssets[0];
    const accumulated = fixedAssetRegister().assets[0].accumulated;
    expect(() => setFixedAsset({ ...first, cost: accumulated - 1 })).toThrow('fixedAssets.err.belowAccumulated');
    setFixedAsset({ ...first, usefulLifeMonths: 24 });
    expect(fixedAssetRegister().assets[0].accumulated).toBe(accumulated);
    expect(chargeFor(fixedAssets[0], monthsAgo(0))).toBe(monthlyCharge({ ...first, usefulLifeMonths: 24 }));
    expect(mayCall('accountant', 'accounting', 'runDepreciation', false)).toBe(true);
    expect(mayCall('gm', 'accounting', 'runDepreciation', false)).toBe(false);
    expect(mayCall('gm', 'accounting', 'listFixedAssets', true)).toBe(true);
    expect(mayCall('projectManager', 'accounting', 'listFixedAssets', true)).toBe(false);
  });
});
