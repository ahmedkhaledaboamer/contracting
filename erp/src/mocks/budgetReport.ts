import { projects } from '../data/projects';
import type { BudgetReport } from '../types/budgetReport';
import { profitAndLoss, projectProfitability, syncLedger } from '../features/accounting/engine';

const DAY = 86_400_000;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

/** RPT-01: the period against the same number of days before it, and each open project's cost against its budget. */
export function budgetReport(from: string, to: string): BudgetReport {
  if (!from || !to || from > to) throw new Error('validation.invalid');
  syncLedger();
  const start = Date.parse(from);
  const length = Date.parse(to) - start + DAY;
  const now = profitAndLoss({ from, to });
  const before = profitAndLoss({ from: day(start - length), to: day(start - DAY) });
  const line = (key: BudgetReport['company'][number]['key'], value: (p: typeof now) => number) => ({
    key,
    actual: value(now),
    previous: value(before),
    change: round2(value(now) - value(before))
  });
  const rows = projects
    .filter((p) => p.status !== 'completed')
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((p) => {
      const { estimatedCost, actualCost } = projectProfitability(p.id);
      return {
        id: p.id,
        code: p.code,
        title: p.title,
        budget: round2(estimatedCost),
        actual: actualCost,
        left: round2(estimatedCost - actualCost),
        usedPercent: estimatedCost > 0 ? Math.round((actualCost / estimatedCost) * 1000) / 10 : 0
      };
    });
  const sum = (key: 'budget' | 'actual' | 'left') => round2(rows.reduce((s, r) => s + r[key], 0));
  return {
    from,
    to,
    company: [
      line('revenue', (p) => p.revenue.total),
      line('costOfSales', (p) => p.costOfSales.total),
      line('expenses', (p) => p.expenses.total),
      line('netProfit', (p) => p.netProfit)
    ],
    projects: rows,
    totals: { budget: sum('budget'), actual: sum('actual'), left: sum('left') }
  };
}
