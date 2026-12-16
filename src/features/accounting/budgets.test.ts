import { describe, expect, it } from 'vitest';
import { accounts } from '../../data/accounting';
import { getRole } from '../../lib/permissions';
import { createEntry, postEntry, profitAndLoss } from './engine';
import {
  accountBudgets,
  budgetAmountFor,
  budgetForPeriod,
  budgetMonths,
  createBudget,
  decideBudgets,
  deleteBudget,
  fiscalMonthOrder,
  updateBudget
} from './budgets';
import { companyProfile } from '../../data/systemSettings';
import { dryRunLegacyImport } from '../migration/engine';
import { applyLegacyImport, migrationContext, previewLegacyImport } from '../../mocks/legacyImportStore';
import { importTemplates } from '../migration/contracts';

const userOf = (role: 'accountant' | 'gm' | 'ceo') => getRole(role).userId;
const ACCOUNTANT = userOf('accountant');
const GM = userOf('gm');
const CEO = userOf('ceo');
const id = (code: string) => accounts.find((a) => a.code === code)!.id;
const post = (date: string, lines: { accountId: string; debit: number; credit: number; costCentre?: string }[]) =>
  postEntry(createEntry({ date, reference: 'BUD', memo: 'Budget test', lines }, ACCOUNTANT).id, ACCOUNTANT);

describe('ACC-01 P&L budget', () => {
  it('splits an annual amount evenly, the last month taking the rounding', () => {
    expect(budgetMonths(undefined, 1000)).toEqual([...Array(11).fill(83.33), 83.37]);
    expect(() => budgetMonths([1, 2])).toThrow('acct.budget.err.months');
    expect(() => budgetMonths()).toThrow('acct.budget.err.amounts');
  });

  it('is prepared by the Accountant and approved by the GM or CEO, never by whoever prepared it', () => {
    const line = createBudget({ fiscalYear: 2030, accountId: id('6200'), annual: 1000 }, ACCOUNTANT);
    expect(line).toMatchObject({ status: 'draft', total: 1000, accountCode: '6200' });
    expect(() => createBudget({ fiscalYear: 2030, accountId: id('6200'), annual: 5 }, ACCOUNTANT)).toThrow(
      'acct.budget.err.duplicate'
    );
    expect(() => createBudget({ fiscalYear: 2030, accountId: id('1110'), annual: 5 }, ACCOUNTANT)).toThrow(
      'acct.budget.err.account'
    );
    expect(() =>
      createBudget({ fiscalYear: 2030, accountId: id('6200'), costCentre: 'nowhere', annual: 5 }, ACCOUNTANT)
    ).toThrow('acct.budget.err.costCentre');
    expect(() => decideBudgets([line.id], true, ACCOUNTANT)).toThrow('acct.err.forbidden');
    expect(() => decideBudgets([line.id], false, GM)).toThrow('validation.rejectReason');
    expect(decideBudgets([line.id], false, GM, 'Too low')[0].status).toBe('rejected');
    expect(updateBudget(line.id, { months: Array(12).fill(100) }, ACCOUNTANT)).toMatchObject({
      status: 'draft',
      total: 1200
    });
    expect(decideBudgets([line.id], true, CEO)[0].status).toBe('approved');
    expect(() => updateBudget(line.id, { annual: 1 }, ACCOUNTANT)).toThrow('acct.budget.err.approved');
    expect(() => deleteBudget(line.id, ACCOUNTANT)).toThrow('acct.budget.err.approved');
    expect(() => decideBudgets([line.id], true, GM)).toThrow('acct.budget.err.notDraft');

    const own = createBudget({ fiscalYear: 2030, accountId: id('4900'), annual: 12 }, GM);
    expect(() => decideBudgets([own.id], true, GM)).toThrow('acct.budget.err.own');
    deleteBudget(own.id, ACCOUNTANT);
    expect(accountBudgets.some((b) => b.id === own.id)).toBe(false);
  });

  it('shows the approved budget of the period beside the actual, with variance and percent', () => {
    post('2031-03-10', [
      { accountId: id('6200'), debit: 1500, credit: 0, costCentre: 'office' },
      { accountId: id('1110'), debit: 0, credit: 1500 }
    ]);
    post('2031-03-12', [
      { accountId: id('1110'), debit: 4000, credit: 0 },
      { accountId: id('4900'), debit: 0, credit: 4000 }
    ]);
    const rent = createBudget(
      { fiscalYear: 2031, accountId: id('6200'), costCentre: 'office', months: Array(12).fill(1000) },
      ACCOUNTANT
    );
    const sales = createBudget({ fiscalYear: 2031, accountId: id('4900'), months: Array(12).fill(3100) }, ACCOUNTANT);
    createBudget({ fiscalYear: 2031, accountId: id('6100'), annual: 12000 }, ACCOUNTANT);
    decideBudgets([rent.id, sales.id], true, CEO);

    const pnl = profitAndLoss({ from: '2031-03-01', to: '2031-03-31' });
    expect(pnl.expenses.rows.find((r) => r.accountId === id('6200'))).toMatchObject({
      amount: 1500,
      budget: 1000,
      variance: 500,
      variancePercent: 50
    });
    expect(pnl.revenue.rows.find((r) => r.accountId === id('4900'))).toMatchObject({ budget: 3100, variance: 900 });
    // A draft never counts.
    expect(pnl.expenses.rows.find((r) => r.accountId === id('6100'))).toBeUndefined();
    expect(pnl.budget?.netProfit).toMatchObject({ budget: 2100, variance: 400 });

    // Part of a month is prorated by day; a budgeted account with nothing posted still shows.
    const part = profitAndLoss({ from: '2031-03-01', to: '2031-03-10' });
    expect(part.expenses.rows.find((r) => r.accountId === id('6200'))?.budget).toBe(322.58);
    const april = profitAndLoss({ from: '2031-04-01', to: '2031-04-30' });
    expect(april.expenses.rows.find((r) => r.accountId === id('6200'))).toMatchObject({
      amount: 0,
      budget: 1000,
      variance: -1000,
      variancePercent: -100
    });

    const office = profitAndLoss({ from: '2031-03-01', to: '2031-03-31', costCentre: 'office' });
    expect(office.costCentre).toBe('office');
    expect([office.revenue.total, office.revenue.budget]).toEqual([0, 0]);
    expect([office.expenses.total, office.expenses.budget]).toEqual([1500, 1000]);
    // An unknown project has no budget to compare with (a real one: projectPnlBudget.test.ts).
    expect(profitAndLoss({ from: '2031-03-01', to: '2031-03-31', projectId: 'prj-x' }).budget).toBeUndefined();
  });

  it('imports from Excel as drafts, refusing what is already budgeted', () => {
    const header = importTemplates.budgets.join(',');
    const csv = [
      header,
      '2032,6200,office,1200,,,,,,,,,,,,,Rent',
      '2032,4900,,,100,100,100,100,100,100,100,100,100,100,100,100,',
      '2032,4900,,,1,1,1,1,1,1,1,1,1,1,1,1,',
      '2032,1110,,500,,,,,,,,,,,,,',
      '2032,6200,nowhere,500,,,,,,,,,,,,,',
      '2032,6100,,10,1,1,1,1,1,1,1,1,1,1,1,1,',
      '32,6100,,10,,,,,,,,,,,,,'
    ].join('\n');
    const dry = dryRunLegacyImport('budgets', csv, {}, [], migrationContext(ACCOUNTANT));
    expect(dry.toCreate).toBe(2);
    expect(dry.rows.map((r) => r.errors)).toEqual([
      [],
      [],
      ['migration.errors.duplicateInFile'],
      ['migration.errors.budgetAccount'],
      ['migration.errors.unknownCostCentre'],
      ['migration.errors.budgetTotal'],
      ['migration.errors.budgetYear']
    ]);
    const preview = previewLegacyImport({ entity: 'budgets', csv, mapping: {}, existing: [], actorId: ACCOUNTANT });
    applyLegacyImport(preview.id, ACCOUNTANT);
    const lines = accountBudgets.filter((b) => b.fiscalYear === 2032);
    expect(lines.find((b) => b.accountCode === '6200')).toMatchObject({
      total: 1200,
      costCentre: 'office',
      status: 'draft',
      imported: true
    });
    expect(lines.find((b) => b.accountCode === '4900')?.total).toBe(1200);
    const again = dryRunLegacyImport('budgets', csv, {}, [], migrationContext(ACCOUNTANT));
    expect(again.rows[0].errors).toEqual(['migration.errors.exists']);
  });

  it('follows the fiscal year start month of Settings › Company', () => {
    // The fiscal year starts in April: FY 2033 runs April 2033 … March 2034.
    companyProfile.fiscalYearStartMonth = 4;
    try {
      expect(fiscalMonthOrder(4)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3]);
      const months = Array.from({ length: 12 }, (_, i) => (i + 1) * 100);
      const line = createBudget({ fiscalYear: 2033, accountId: id('6200'), months }, ACCOUNTANT);
      expect(line.startMonth).toBe(4);
      expect([budgetAmountFor(line, 4), budgetAmountFor(line, 1), budgetAmountFor(line, 3)]).toEqual([100, 1000, 1200]);
      decideBudgets([line.id], true, CEO);
      const of = (from: string, to: string) => budgetForPeriod(from, to).get(id('6200')) ?? 0;
      expect(of('2033-04-01', '2033-04-30')).toBe(100);
      expect(of('2034-01-01', '2034-01-31')).toBe(1000);
      expect(of('2034-03-01', '2034-03-31')).toBe(1200);
      expect(of('2033-03-01', '2033-03-31')).toBe(0);
      expect(of('2033-01-01', '2033-12-31')).toBe(4500);

      // Imported columns are calendar months, kept in fiscal order.
      const csv = [importTemplates.budgets.join(','), '2034,4900,,,1,2,3,4,5,6,7,8,9,10,11,12,'].join('\n');
      applyLegacyImport(
        previewLegacyImport({ entity: 'budgets', csv, mapping: {}, existing: [], actorId: ACCOUNTANT }).id,
        ACCOUNTANT
      );
      expect(accountBudgets.find((b) => b.fiscalYear === 2034 && b.accountCode === '4900')?.months).toEqual([
        4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3
      ]);
    } finally {
      companyProfile.fiscalYearStartMonth = 1;
    }
  });
});
