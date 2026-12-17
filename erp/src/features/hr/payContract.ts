import type {
  EmployeeLoan,
  FinalSettlement,
  MyPay,
  PayPolicy,
  PayrollDeduction,
  PayrollRun,
  SalaryChange
} from '../../types/backoffice';
import { read, write } from '../../lib/api';
import type { PayrollHistoryEntry } from './payrollHistory';
import { accountingKeys, payKeys, payrollKeys, profileKeys, summaryKeys } from '../../lib/api/queryKeys';
import type {
  DeductionInput,
  LoanInput,
  LoanMoneyInput,
  OtherRunInput,
  PayrollBatchInput,
  SalaryInput
} from './payEngine';
import type { IssuedPdf } from '../documents/issuedPdf';

interface Decision {
  id: string;
  approve: boolean;
  reason?: string;
}
const pay = [payKeys.all, payrollKeys.all];
const run = [payKeys.all, payrollKeys.all, accountingKeys.all, ...summaryKeys];

/** HR-01 to HR-13: the pay operations of the HR module. */
export const payContract = {
  payPolicy: read<PayPolicy>('/hr/pay-policy'),
  setPayPolicy: write<PayPolicy, Partial<PayPolicy>>('PUT', '/hr/pay-policy', pay),
  listSalaryChanges: read<SalaryChange[]>('/hr/salary-changes'),
  /** A change waits for the GM or CEO, then starts from its payroll month. */
  setSalary: write<SalaryChange, { id: string } & SalaryInput>('PATCH', '/hr/profiles/:id/salary', [
    profileKeys.all,
    ...pay
  ]),
  decideSalaryChange: write<SalaryChange, Decision>('POST', '/hr/salary-changes/:id/decide', [profileKeys.all, ...pay]),
  setLeaving: write<null, { id: string; date: string | null; reason?: string }>('POST', '/hr/profiles/:id/leaving', [
    profileKeys.all,
    ...pay
  ]),
  settlement: read<FinalSettlement, { id: string }>('/hr/profiles/:id/settlement'),
  listDeductions: read<PayrollDeduction[]>('/hr/deductions'),
  addDeduction: write<PayrollDeduction, DeductionInput>('POST', '/hr/deductions', pay),
  decideDeduction: write<PayrollDeduction, Decision>('POST', '/hr/deductions/:id/decide', pay),
  reverseDeduction: write<PayrollDeduction, { id: string; reason: string }>('POST', '/hr/deductions/:id/reverse', pay),
  listLoans: read<EmployeeLoan[]>('/hr/loans'),
  addLoan: write<EmployeeLoan, { employeeId: string } & LoanInput>('POST', '/hr/loans', pay),
  decideLoan: write<EmployeeLoan, Decision>('POST', '/hr/loans/:id/decide', pay),
  disburseLoan: write<EmployeeLoan, { id: string } & LoanMoneyInput>('POST', '/hr/loans/:id/disburse', run),
  repayLoan: write<EmployeeLoan, { id: string; amount: number } & LoanMoneyInput>('POST', '/hr/loans/:id/repay', run),
  rescheduleLoan: write<EmployeeLoan, { id: string; monthly: number; month: string; reason: string }>(
    'POST',
    '/hr/loans/:id/reschedule',
    pay
  ),
  /** One's own payslips, deductions and loans. */
  myPay: read<MyPay>('/hr/my-pay'),
  /** HR-11: a payslip of a run paid in full as a server PDF; one's own only, HR anyone's. */
  payslipPdf: read<IssuedPdf, { runId: string; employeeId: string }>('/hr/payslips/:runId/:employeeId/pdf'),
  /** Payslips imported from the old system: read-only, HR and Accounts only. */
  listPayrollHistory: read<PayrollHistoryEntry[]>('/hr/payroll/history'),
  answerDeduction: write<PayrollDeduction, { id: string; dispute?: string }>('POST', '/hr/my-pay/deductions/:id', pay),
  requestLoan: write<EmployeeLoan, LoanInput>('POST', '/hr/my-pay/loans', pay),
  createPayrollRun: write<PayrollRun, OtherRunInput>('POST', '/hr/payroll/runs', pay),
  updatePayrollRun: write<PayrollRun, { id: string } & OtherRunInput>('PUT', '/hr/payroll/runs/:id', pay),
  cancelPayrollRun: write<null, { id: string }>('POST', '/hr/payroll/runs/:id/cancel', pay)
};

/** Paying a run in parts, in the Finance module. */
export const payrollPartsContract = {
  addPayrollPayment: write<PayrollRun, { id: string } & PayrollBatchInput>(
    'POST',
    '/finance/payroll/:id/payments',
    run
  ),
  clearPayrollCheque: write<PayrollRun, { id: string; cleared: boolean; date: string }>(
    'POST',
    '/finance/payroll/payments/:id/clear',
    run
  ),
  closePayroll: write<PayrollRun, { id: string }>('POST', '/finance/payroll/:id/close', run)
};
