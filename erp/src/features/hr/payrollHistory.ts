import type { PayrollLine } from '../../utils/finance';

/*
 * Payslips of the months the old system paid, imported by HR through the payroll table's Import button (the backend's
 * HR PayrollHistory and Migration RecordRows › payrollHistory). Read-only: they show in HR's payroll page and in each
 * employee's own payslips, marked as imported. Nothing else reads them: not the ledger, the payroll runs and their
 * payments, the deductions and loans taken by payroll, leave accrual or the end-of-service benefit (worked out from
 * the current basic pay, not from salary history).
 */

export type PayslipMethod = 'bank' | 'cash' | 'wps';

export interface PayrollHistoryEntry {
  id: string;
  employeeId: string;
  /** yyyy-mm */
  month: string;
  basic: number;
  allowances: number;
  overtime: number;
  deductions: number;
  net: number;
  /** yyyy-mm-dd */
  paidDate: string;
  method: PayslipMethod;
  reference?: string;
  importedBy: string;
  importedAt: string;
  imported: true;
}

/** As a payroll line, so a payslip prints the same way. */
export const historyLine = (h: PayrollHistoryEntry): PayrollLine => ({
  employeeId: h.employeeId,
  basic: h.basic,
  allowances: h.allowances,
  overtime: h.overtime,
  deductions: h.deductions,
  absent: 0,
  late: 0,
  net: h.net
});
