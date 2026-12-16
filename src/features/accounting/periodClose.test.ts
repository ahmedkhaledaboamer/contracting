import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { accountingPeriods, accounts, journalEntries } from '../../data/accounting';
import { depreciationRuns } from '../../data/fixedAssets';
import { runDepreciation } from '../fixedAssets/engine';
import {
  accountByKey,
  balanceSheet,
  cashFlow,
  closePeriod,
  createEntry,
  deleteEntry,
  listPeriods,
  postEntry,
  profitAndLoss,
  setAccountStatement,
  syncLedger,
  today,
  trialBalance
} from './engine';
import { closeChecklist, closeYear, decidePeriodClose, reopenClosedPeriod, requestPeriodClose } from './periodClose';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const month = today().slice(0, 7);
const notes = () =>
  Object.fromEntries(
    closeChecklist(month)
      .filter((i) => !i.ok)
      .map((i) => [i.key, 'Checked'])
  );

beforeAll(() => {
  seedCaseStudy();
  syncLedger();
});

describe('closing a month (ACC-08)', () => {
  it('waits for what blocks it, a note on the rest, and someone else’s approval', () => {
    const entry = createEntry(
      {
        date: today(),
        reference: 'X',
        memo: 'X',
        lines: [
          { accountId: accounts.find((a) => a.code === '6200')!.id, debit: 5, credit: 0 },
          { accountId: accountByKey('bank').id, debit: 0, credit: 5 }
        ]
      },
      ACCOUNTANT
    );
    expect(() => requestPeriodClose(month, {}, ACCOUNTANT)).toThrow('acct.err.periodHasDrafts');
    postEntry(entry.id, ACCOUNTANT);
    // The demo's own drafts of the month.
    closeDrafts();
    if (closeChecklist(month).some((i) => i.key === 'depreciation' && !i.ok)) {
      expect(() => requestPeriodClose(month, {}, ACCOUNTANT)).toThrow('acct.close.blocked.depreciation');
      runDepreciation(month, ACCOUNTANT);
    }
    expect(() => requestPeriodClose(month, {}, ACCOUNTANT)).toThrow('acct.close.noteRequired');
    expect(() => decidePeriodClose(month, true, undefined, GM)).toThrow('acct.close.notRequested');
    expect(requestPeriodClose(month, notes(), ACCOUNTANT).closeRequest?.status).toBe('pending');
    expect(() => decidePeriodClose(month, true, undefined, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    expect(decidePeriodClose(month, false, 'Check the bank', GM).closeRequest?.status).toBe('returned');
    requestPeriodClose(month, notes(), ACCOUNTANT);
    expect(decidePeriodClose(month, true, undefined, GM).closed).toBe(true);
    expect(() => reopenClosedPeriod(month, '', GM)).toThrow('validation.rejectReason');
    expect(reopenClosedPeriod(month, 'Late invoice', GM).closed).toBe(false);
    expect(depreciationRuns.length).toBeGreaterThan(0);
  });

  it('closes a year once, and opens it again with one of its months', () => {
    const year = String(Number(today().slice(0, 4)) - 1);
    expect(listPeriods().some((p) => p.id === `${year}-12`)).toBe(true);
    listPeriods()
      .filter((p) => p.id.startsWith(year) && !p.closed)
      .forEach((p) => closePeriod(p.id, ACCOUNTANT));
    const end = `${year}-12-31`;
    const net = () => profitAndLoss({ from: '2000-01-01', to: end }).netProfit;
    const before = net();
    if (before === 0) {
      expect(() => closeYear(year, GM)).toThrow('acct.close.yearEmpty');
      return;
    }
    closeYear(year, GM);
    expect(() => closeYear(year, GM)).toThrow('acct.close.yearDone');
    expect(net()).toBe(before);
    expect(balanceSheet(end)).toMatchObject({ currentEarnings: 0, difference: 0 });
    expect(trialBalance().difference).toBe(0);
    expect(cashFlow('2000-01-01', end).difference).toBe(0);
    reopenClosedPeriod(`${year}-06`, 'Audit adjustment', GM);
    expect(balanceSheet(end).currentEarnings).toBe(before);
    expect(accountingPeriods.find((p) => p.id === `${year}-06`)?.closed).toBe(false);
  });
});

it('shows an expense where its account says, not by its code (ACC-EXT-01)', () => {
  const rent = accounts.find((a) => a.code === '6200')!;
  const period = { from: '2000-01-01', to: today() };
  const before = profitAndLoss(period);
  const amount = before.expenses.rows.find((r) => r.accountId === rent.id)!.amount;
  setAccountStatement(rent.id, 'costOfSales', ACCOUNTANT);
  expect(profitAndLoss(period).costOfSales.total).toBeCloseTo(before.costOfSales.total + amount, 2);
  expect(profitAndLoss(period).netProfit).toBe(before.netProfit);
  setAccountStatement(rent.id, undefined, ACCOUNTANT);
  expect(() => setAccountStatement(accountByKey('bank').id, 'admin', ACCOUNTANT)).toThrow(
    'acct.err.statementExpenseOnly'
  );
});

function closeDrafts() {
  journalEntries
    .filter((e) => e.status === 'draft' && e.date.startsWith(month))
    .forEach((e) => deleteEntry(e.id, ACCOUNTANT));
}
