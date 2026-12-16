import type { MockImplementation } from '../lib/api';
import type { PaymentProof, PayrollRun } from '../types/backoffice';
import { payrollRuns } from '../data/finance';
import { hrPolicy, salaryChanges } from '../data/hr';
import { roleOfUser } from '../lib/permissions';
import { hasValidProof } from '../features/backoffice/engine';
import type { payContract, payrollPartsContract } from '../features/hr/payContract';
import { linesOf } from '../features/hr/payLines';
import {
  addDeduction,
  answerDeduction,
  applySalaries,
  cancelRun,
  clearCheque,
  closeRun,
  decideDeduction,
  decideLoan,
  decideSalary,
  disburseLoan,
  listDeductions,
  listLoans,
  listPayrollHistory,
  myPay,
  payRunPart,
  proposeSalary,
  repayLoan,
  requestLoan,
  rescheduleLoan,
  reverseDeduction,
  saveRun,
  setLeaving,
  setPolicy,
  settlement
} from '../features/hr/payEngine';
import { MockHttpError } from './createHandlers';
import { hrPdfMock } from './documentPdfMock';

function needProof(proof: PaymentProof | undefined) {
  if (!hasValidProof(proof)) throw new MockHttpError(422, 'validation.invalid', { proof: 'finance.pay.proofRequired' });
}

export const payMock: MockImplementation<typeof payContract> = {
  ...hrPdfMock,
  payPolicy: () => hrPolicy,
  setPayPolicy: (input, { actorId }) => setPolicy(input, actorId),
  listSalaryChanges: (_input, { actorId }) => salaryChanges.filter((c) => c.employeeId !== actorId),
  setSalary: ({ id, ...input }, { actorId }) => proposeSalary(id, input, actorId),
  decideSalaryChange: ({ id, approve, reason }, { actorId }) => decideSalary(id, approve, reason, actorId),
  setLeaving: ({ id, date, reason }, { actorId }) => {
    setLeaving(id, date, reason, actorId);
    return null;
  },
  settlement: ({ id }) => settlement(id),
  listDeductions: () => listDeductions(),
  addDeduction: (input, { actorId }) => {
    needProof(input.evidence);
    return addDeduction(input, actorId);
  },
  decideDeduction: ({ id, approve, reason }, { actorId }) => decideDeduction(id, approve, reason, actorId),
  reverseDeduction: ({ id, reason }, { actorId }) => reverseDeduction(id, reason, actorId),
  listLoans: () => listLoans(),
  addLoan: ({ employeeId, ...input }, { actorId }) => requestLoan(employeeId, input, actorId),
  decideLoan: ({ id, approve, reason }, { actorId }) => decideLoan(id, approve, reason, actorId),
  disburseLoan: ({ id, ...input }, { actorId }) => disburseLoan(id, input, actorId),
  repayLoan: ({ id, ...input }, { actorId }) => repayLoan(id, input, actorId),
  rescheduleLoan: ({ id, ...input }, { actorId }) => rescheduleLoan(id, input, actorId),
  myPay: (_input, { actorId }) => myPay(actorId),
  listPayrollHistory: () => listPayrollHistory(),
  answerDeduction: ({ id, dispute }, { actorId }) => answerDeduction(id, dispute, actorId),
  requestLoan: (input, { actorId }) => requestLoan(actorId, input, actorId),
  createPayrollRun: (input, { actorId }) => saveRun(null, input, actorId),
  updatePayrollRun: ({ id, ...input }, { actorId }) => saveRun(id, input, actorId),
  cancelPayrollRun: ({ id }, { actorId }) => {
    cancelRun(id, actorId);
    return null;
  }
};

export const payrollPartsMock: MockImplementation<typeof payrollPartsContract> = {
  addPayrollPayment: ({ id, ...input }, { actorId }) => {
    needProof(input.proof);
    return payRunPart(id, input, actorId);
  },
  clearPayrollCheque: ({ id, cleared, date }, { actorId }) => clearCheque(id, cleared, date, actorId),
  closePayroll: ({ id }, { actorId }) => closeRun(id, actorId)
};

/** Every run, newest first. The GM / CEO approve on totals: each employee's pay stays with HR and Accounts. */
export function listPayrollRuns(actorId: string): PayrollRun[] {
  applySalaries();
  const role = roleOfUser(actorId);
  const approver = role !== 'hrManager' && role !== 'accountant';
  return payrollRuns
    .filter((r) => r.status !== 'cancelled')
    .sort((a, b) => b.month.localeCompare(a.month))
    .map(({ adjustments, entries, payments = [], ...run }) => {
      const rows = linesOf({ ...run, adjustments, entries });
      const sum = (fn: (l: (typeof rows)[number]) => number) => rows.reduce((s, l) => s + fn(l), 0);
      return {
        ...run,
        lines: undefined,
        ...(approver ? {} : { adjustments, entries }),
        payments: approver ? payments.map((p) => ({ ...p, lines: undefined, proof: undefined })) : payments,
        totals: {
          staff: rows.length,
          gross: sum((l) => l.basic + l.allowances + l.overtime),
          deductions: sum((l) => l.deductions),
          net: sum((l) => l.net),
          paid:
            run.status === 'paid'
              ? sum((l) => l.net)
              : payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.total, 0)
        }
      };
    });
}
