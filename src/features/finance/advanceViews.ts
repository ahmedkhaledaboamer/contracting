import type { CashAdvance } from '../../types/expenses';
import { businessDay } from '../../utils/periods';

/** ACC-06 helpers the screens share with the engine (features/finance/advances.ts). */

/** Today in Dubai, YYYY-MM-DD. */
export const todayDubai = () => businessDay(Date.now());

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What each employee still has to account for, largest first. */
export function outstandingByEmployee(
  rows: CashAdvance[]
): { employeeId: string; outstanding: number; overdue: number }[] {
  const by = new Map<string, { employeeId: string; outstanding: number; overdue: number }>();
  rows
    .filter((a) => a.outstanding > 0)
    .forEach((a) => {
      const row = by.get(a.employeeId) ?? { employeeId: a.employeeId, outstanding: 0, overdue: 0 };
      row.outstanding = round2(row.outstanding + a.outstanding);
      if (a.overdue) row.overdue = round2(row.overdue + a.outstanding);
      by.set(a.employeeId, row);
    });
  return [...by.values()].sort((x, y) => y.outstanding - x.outstanding);
}
