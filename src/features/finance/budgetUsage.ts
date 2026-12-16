/**
 * Budget usage per project (proposal p.12): baseline, approved changes, current budget, actual cost, committed cost
 * (approved purchase orders not yet delivered) and the share of the budget used against approved progress.
 */
import type { CostPosting, Project, PurchaseOrder } from '../../types/operations';
import { budgetFigures, financials, projectProgress } from '../../utils/projects';
import { committedCost } from '../ai/predictions';
import { forecastByCode } from '../../utils/costForecast';

type BudgetState = 'ok' | 'near' | 'over';

export interface BudgetUsage {
  baseline: number;
  approvedChanges: number;
  budget: number;
  actual: number;
  /** Remaining value of approved, undelivered purchase orders. */
  committed: number;
  openOrders: number;
  /** (actual + committed) / budget, in percent. */
  usedPct: number;
  /** Actual / budget, in percent. */
  spentPct: number;
  /** Approved progress, in percent. */
  progress: number;
  /** Spent share minus progress: positive means money is going faster than the work. */
  gap: number;
  state: BudgetState;
  /** FIN-05: forecast cost at completion, summed over the cost codes. */
  eac: number;
  /** Forecast at completion − current budget: positive is an overrun. */
  forecastVariance: number;
}

/** `near` from 85% of the budget used (actual + committed), `over` above 100%. */
export function budgetUsage(project: Project, postings: CostPosting[], orders: PurchaseOrder[]): BudgetUsage {
  const { baseline, approvedChanges, current } = budgetFigures(project);
  const fin = financials(project, postings);
  const actual = fin.cost;
  const open = committedCost({ purchaseOrders: orders }, project.id);
  const forecast = forecastByCode(
    project,
    { materials: fin.material, labor: fin.labor, other: fin.other },
    { materials: open.amount },
    projectProgress(project)
  ).totals;
  const usedPct = current ? ((actual + open.amount) / current) * 100 : 0;
  const spentPct = current ? (actual / current) * 100 : 0;
  const progress = projectProgress(project);
  return {
    baseline,
    approvedChanges,
    budget: current,
    actual,
    committed: open.amount,
    openOrders: open.orders.length,
    usedPct,
    spentPct,
    progress,
    gap: spentPct - progress,
    state: usedPct > 100 ? 'over' : usedPct > 85 ? 'near' : 'ok',
    eac: forecast.eac,
    forecastVariance: forecast.variance
  };
}
