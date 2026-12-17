import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { projects } from '../../data/projects';
import { accountByKey, profitAndLoss, projectBudget } from './engine';

/** ACC-01 for one project: the same rules as the backend's ProjectPnlBudgetTest. */
beforeAll(() => {
  seedCaseStudy();
});

const year = new Date().getUTCFullYear();
const range = { from: `${year - 5}-01-01`, to: `${year + 1}-12-31` };
const id = (key: Parameters<typeof accountByKey>[0]) => accountByKey(key).id;
const rowOf = (rows: { accountId: string }[], accountId: string) =>
  rows.find((r) => r.accountId === accountId) as
    { amount: number; budget?: number; variance?: number; variancePercent?: number | null } | undefined;

describe('ACC-01: a single project P&L against its own budget', () => {
  it('shows budget, actual, variance and variance % per account from the baseline and approved changes', () => {
    const p = projects[0];
    Object.assign(p, {
      value: 100_000,
      projectType: 'construction',
      budgetBaseline: {
        material: 30_000,
        labor: 15_000,
        subcontract: 5_000,
        other: 2_000,
        total: 52_000,
        setAt: '',
        setBy: 'emp-1'
      },
      budgetAdjustments: [{ id: 'adj-1', amount: 3_000, reason: 'Variation', at: '' }]
    });

    const pnl = profitAndLoss({ ...range, projectId: p.id });
    expect(pnl.budgetBasis).toBe('project');
    const revenue = rowOf(pnl.revenue.rows, id('revenueConstruction'))!;
    expect(revenue.budget).toBe(100_000);
    expect(revenue.variance).toBeCloseTo(revenue.amount - 100_000, 2);
    expect(pnl.revenue.budget).toBe(100_000);

    const site = rowOf(pnl.costOfSales.rows, id('projectSiteExpenses'))!;
    expect(site.budget).toBe(10_000);
    expect(site.variance).toBeCloseTo(site.amount - 10_000, 2);
    expect(site.variancePercent).toBeCloseTo(Math.round(((site.amount - 10_000) * 1000) / 10_000) / 10, 1);
    expect(rowOf(pnl.costOfSales.rows, id('projectMaterials'))?.budget).toBe(30_000);
    expect(rowOf(pnl.costOfSales.rows, id('projectLabor'))?.budget).toBe(15_000);
    expect(pnl.costOfSales.budget).toBe(55_000);
    expect(pnl.budget?.grossProfit.budget).toBe(45_000);
    expect(pnl.budget?.netProfit.budget).toBe(45_000);
    expect(pnl.budget?.netProfit.variance).toBeCloseTo(pnl.netProfit - 45_000, 2);
  });

  it('uses the estimate on an older record without a baseline, and fit-out revenue for a fit-out project', () => {
    const p = projects[0];
    Object.assign(p, {
      budgetBaseline: undefined,
      budgetAdjustments: [],
      projectType: 'fitout',
      budget: { ...p.budget, material: 1000, labor: 500, subcontract: 0, other: 250 }
    });
    const budget = projectBudget(p.id)!;
    expect(budget.get(id('revenueFitout'))).toBe(100_000);
    expect(budget.get(id('revenueConstruction'))).toBeUndefined();
    expect(profitAndLoss({ ...range, projectId: p.id }).costOfSales.budget).toBe(1750);
  });

  it('keeps the period budget for the company and none for an unknown project', () => {
    expect(profitAndLoss(range).budgetBasis).toBe('period');
    expect(projectBudget('prj-none')).toBeUndefined();
  });
});
