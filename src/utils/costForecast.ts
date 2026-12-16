/**
 * FIN-05 project costing by cost code: estimated, committed, actual and forecast-at-completion cost. The API's
 * App\Modules\Projects\Support\CostForecast computes the same; definitions in features/dashboard/metricDictionary.ts.
 *
 * Cost codes follow the budget categories. Subcontract and other costs share CC-300, as on the profitability view.
 * Approved variations add to materials (variation costs are posted as material cost), so current budget per code
 * sums to baseline + approved changes.
 */
import type { Project } from '../types/operations';

export const COST_CODES = { materials: 'CC-100', labor: 'CC-200', other: 'CC-300' } as const;
export type CostCodeKey = keyof typeof COST_CODES;
export const costCodeKeys = Object.keys(COST_CODES) as CostCodeKey[];

export interface CostCodeFigures {
  key: CostCodeKey;
  costCode: string;
  /** The working estimate (the project's cost estimate, kept up to date by the PM). */
  estimate: number;
  /** Frozen at registration. */
  baseline: number;
  /** Baseline + approved changes. */
  budget: number;
  /** Approved purchase orders not yet delivered. */
  committed: number;
  actual: number;
  /** Actual + the larger of the remaining budgeted work (budget × (1 − progress)) and the committed cost. */
  eac: number;
  /** Forecast at completion − budget: positive is an overrun. */
  variance: number;
}

export type CostTotals = Omit<CostCodeFigures, 'key' | 'costCode'>;

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

type BudgetSource = Pick<Project, 'budget' | 'budgetBaseline' | 'budgetAdjustments'>;

/** Working estimate, baseline and current budget per cost code. */
export function budgetByCode(
  p: BudgetSource
): Record<CostCodeKey, { estimate: number; baseline: number; budget: number }> {
  const base = p.budgetBaseline ?? p.budget;
  const changes = (p.budgetAdjustments ?? []).reduce((s, a) => s + a.amount, 0);
  return {
    materials: { estimate: p.budget.material, baseline: base.material, budget: base.material + changes },
    labor: { estimate: p.budget.labor, baseline: base.labor, budget: base.labor },
    other: {
      estimate: p.budget.subcontract + p.budget.other,
      baseline: base.subcontract + base.other,
      budget: base.subcontract + base.other
    }
  };
}

/** Every cost code of a project with its forecast, and the totals. `progress` is approved progress, 0–100. */
export function forecastByCode(
  p: BudgetSource,
  actual: Partial<Record<CostCodeKey, number>>,
  committed: Partial<Record<CostCodeKey, number>>,
  progress: number
): { codes: CostCodeFigures[]; totals: CostTotals } {
  const budgets = budgetByCode(p);
  const remainingShare = Math.max(0, 100 - Math.min(100, progress)) / 100;
  const codes = costCodeKeys.map((key): CostCodeFigures => {
    const b = budgets[key];
    const a = actual[key] ?? 0;
    const c = committed[key] ?? 0;
    const eac = a + Math.max(b.budget * remainingShare, c);
    return {
      key,
      costCode: COST_CODES[key],
      estimate: round2(b.estimate),
      baseline: round2(b.baseline),
      budget: round2(b.budget),
      committed: round2(c),
      actual: round2(a),
      eac: round2(eac),
      variance: round2(eac - b.budget)
    };
  });
  const sum = (k: keyof CostTotals) => round2(codes.reduce((s, r) => s + r[k], 0));
  return {
    codes,
    totals: {
      estimate: sum('estimate'),
      baseline: sum('baseline'),
      budget: sum('budget'),
      committed: sum('committed'),
      actual: sum('actual'),
      eac: sum('eac'),
      variance: sum('variance')
    }
  };
}
