import type { L } from './domain';

/** RPT-01: a period against the one before it, and each open project against its budget. */
export interface BudgetReport {
  from: string;
  to: string;
  company: {
    key: 'revenue' | 'costOfSales' | 'expenses' | 'netProfit';
    actual: number;
    previous: number;
    change: number;
  }[];
  projects: {
    id: string;
    code: string;
    title: L;
    budget: number;
    actual: number;
    left: number;
    usedPercent: number;
  }[];
  totals: { budget: number; actual: number; left: number };
}
