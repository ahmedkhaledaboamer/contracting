import { z } from 'zod';
import type { PayMethod, PayrollRun } from '../../types/backoffice';
import { hrRepository } from './repository';
import { payKeys } from '../../lib/api/queryKeys';
import { useList } from '../../lib/api/useCommand';
import { amount, choice, date, minText, numberText, optionalText, text } from '../../lib/validation';
import { businessDay } from '../../utils/periods';
import { proofField } from '../finance/schemas';

/** Hooks and form rules of the pay screens (HR › Pay, My pay, Payroll). */
export const usePayPolicy = () => useList(payKeys.list({ of: 'policy' }), hrRepository.payPolicy);
export const useSalaryChanges = () => useList(payKeys.list({ of: 'changes' }), hrRepository.listSalaryChanges);
export const useDeductions = () => useList(payKeys.list({ of: 'deductions' }), hrRepository.listDeductions);
export const useLoans = () => useList(payKeys.list({ of: 'loans' }), hrRepository.listLoans);
export const useMyPay = () => useList(payKeys.list({ of: 'mine' }), hrRepository.myPay);
/** Payslips imported from the old system (HR and Accounts). */
export const usePayrollHistory = (enabled = true) =>
  useList(payKeys.list({ of: 'history' }), hrRepository.listPayrollHistory, { enabled });

export const todayDay = () => businessDay(Date.now());

/** The months a change, deduction or loan may start in: from the first one HR has not submitted. */
export function monthOptions(runs: PayrollRun[] | undefined, from?: string): { value: string; label: string }[] {
  const next = (m: string) =>
    new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 1)).toISOString().slice(0, 7);
  let month = from ?? todayDay().slice(0, 7);
  while (runs?.some((r) => (r.kind ?? 'monthly') === 'monthly' && r.month === month && r.status !== 'draft'))
    month = next(month);
  return Array.from({ length: 12 }, () => {
    const value = month;
    month = next(month);
    return { value, label: value };
  });
}

export const deductionSchema = z.object({
  employeeId: choice(),
  type: choice(),
  amount: amount(),
  installments: numberText({ min: 1, max: 60, integer: true }),
  month: choice(),
  reason: minText(3),
  evidence: proofField()
});
const loanFields = { amount: amount(), monthly: amount(), month: choice(), reason: minText(3) };
export const myLoanSchema = z.object(loanFields);
export const loanSchema = z.object({ employeeId: choice(), ...loanFields });
export const scheduleSchema = z.object({ monthly: amount(), month: choice(), reason: minText(3) });
const money = {
  date: date(),
  method: z.enum(['bank', 'cash'], { error: 'validation.required' }),
  bankAccountId: z.string().optional(),
  reference: text()
};
export const disburseSchema = z.object(money);
export const repaySchema = z.object({ ...money, amount: amount() });
export const decisionSchema = (required: boolean) => z.object({ reason: required ? minText(3) : optionalText() });
export const leavingSchema = z.object({ employeeId: choice(), date: date(), reason: optionalText() });
export const batchSchema = z
  .object({
    method: choice<PayMethod>(),
    employeeId: z.string().optional(),
    date: date(),
    bankAccountId: z.string().optional(),
    reference: text(),
    proof: proofField()
  })
  .refine((v) => v.method !== 'cheque' || v.employeeId, { path: ['employeeId'], message: 'finance.payroll.chequeOne' });
export const clearSchema = z.object({ date: date() });
