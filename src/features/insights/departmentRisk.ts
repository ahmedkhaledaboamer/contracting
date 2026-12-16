/**
 * Department performance and risk alerts (proposal p.17): each department's headline KPI with the open predictive
 * risk signals (src/features/ai/predictions.ts) that belong to it, and where to drill down.
 */
import type { DeptId } from '../../types/domain';
import type { PredictionKind, PredictionLevel, PredictionSignal } from '../ai/types';

/** The department that owns each kind of risk signal. */
export const riskDept: Record<PredictionKind, DeptId> = {
  projectDelay: 'projects',
  budgetOverrun: 'projects',
  stockShortage: 'procurement',
  cashFlowPressure: 'finance'
};

/** The report or list behind each department's KPI. */
export const departmentReportRoute: Partial<Record<DeptId, string>> = {
  sales: '/sales/reports',
  marketing: '/marketing/analytics',
  presales: '/sales/quotations',
  technical: '/technical/testing',
  projects: '/projects?status=atRisk',
  procurement: '/procurement/supplier-delays',
  finance: '/finance/receivables',
  hr: '/hr/reports',
  maintenance: '/service/reports'
};

export interface DepartmentKpiRow {
  dept: DeptId;
  score: number;
  value: number;
  trend: number;
  risks: number;
  highRisks: number;
  /** The highest risk level among the department's signals. */
  topLevel?: PredictionLevel;
}

const levelRank: Record<PredictionLevel, number> = { low: 1, medium: 2, high: 3 };

export function departmentKpiRows(
  departments: { dept: DeptId; score: number; value: number; trend: number }[],
  signals: Pick<PredictionSignal, 'kind' | 'level'>[]
): DepartmentKpiRow[] {
  return departments.map((d) => {
    const own = signals.filter((s) => riskDept[s.kind] === d.dept);
    const topLevel = own.reduce<PredictionLevel | undefined>(
      (top, s) => (!top || levelRank[s.level] > levelRank[top] ? s.level : top),
      undefined
    );
    return {
      dept: d.dept,
      score: d.score,
      value: d.value,
      trend: d.trend,
      risks: own.length,
      highRisks: own.filter((s) => s.level === 'high').length,
      topLevel
    };
  });
}
