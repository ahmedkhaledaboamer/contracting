import type { RoleId } from '../../types/domain';
import {
  payrollPaymentMethods,
  type PayMethod,
  type PaymentProof,
  type PayrollBatch,
  type PayrollPaymentMethod,
  type PayrollRun
} from '../../types/backoffice';
import type { PayrollLine } from '../../utils/finance';

export interface PayslipTotals {
  earnings: number;
  deductions: number;
  net: number;
}

export function payslipTotals(
  line: Pick<PayrollLine, 'basic' | 'allowances' | 'overtime' | 'deductions'>
): PayslipTotals {
  const earnings = line.basic + line.allowances + line.overtime;
  return { earnings, deductions: line.deductions, net: earnings - line.deductions };
}

const APPROVERS: RoleId[] = ['ceo', 'gm'];

/** HR-12: whose turn it is. HR submits, Accounts reviews, the GM / CEO approve, Accounts pays. */
const TURN: Record<PayrollRun['status'], RoleId[]> = {
  draft: ['hrManager'],
  submitted: ['accountant'],
  reviewed: APPROVERS,
  approved: ['accountant'],
  paid: [],
  cancelled: []
};

export const canAdvancePayroll = (role: RoleId, status: PayrollRun['status']) => TURN[status].includes(role);

/** Accounts while reviewing, or the GM / CEO instead of approving, may send a run back to HR. */
export const canReturnPayroll = (role: RoleId, status: PayrollRun['status']) =>
  (status === 'submitted' || status === 'reviewed') && canAdvancePayroll(role, status);

/**
 * One step of a run: HR submits the draft (its lines are frozen), Accounts reviews it, the GM or CEO approves it.
 * Nobody takes two steps or approves their own line, so a run that pays the GM needs the CEO's approval too, and the
 * other way round. Paying is a separate step with the payment details (payPayrollRun).
 */
export function advancePayrollRun(
  run: PayrollRun,
  role: RoleId,
  actorId: string,
  at: string,
  lines: PayrollLine[]
): PayrollRun {
  if (!canAdvancePayroll(role, run.status)) throw new Error('finance.payroll.wrongRole');
  if (run.status === 'draft') {
    if (lines.some((l) => l.net < 0)) throw new Error('finance.payroll.negativeNet');
    return { ...run, status: 'submitted', submittedBy: actorId, submittedAt: at, lines, returned: undefined };
  }
  if (run.status === 'approved') throw new Error('finance.payroll.paymentDetailsRequired');
  if ([run.submittedBy, run.reviewedBy].includes(actorId)) throw new Error('finance.blocked.ownRequest');
  if (run.status === 'submitted') return { ...run, status: 'reviewed', reviewedBy: actorId, reviewedAt: at };
  if (run.approvals?.some((a) => a.by === actorId)) throw new Error('finance.payroll.secondApprover');
  const approvals = [...(run.approvals ?? []), { by: actorId, at }];
  // Done once every line has an approval from someone other than the person it pays.
  const done = (run.lines ?? lines).every((l) => approvals.some((a) => a.by !== l.employeeId));
  return { ...run, approvals, ...(done ? { status: 'approved', approvedBy: actorId, approvedAt: at } : {}) };
}

/** Back to HR's draft, with the reason; the steps taken are cleared. */
export function returnPayrollRun(
  run: PayrollRun,
  role: RoleId,
  actorId: string,
  reason: string,
  at: string
): PayrollRun {
  if (!canReturnPayroll(role, run.status)) throw new Error('finance.payroll.wrongRole');
  if (!reason.trim()) throw new Error('finance.payroll.returnReasonRequired');
  return {
    ...run,
    status: 'draft',
    lines: undefined,
    submittedBy: undefined,
    submittedAt: undefined,
    reviewedBy: undefined,
    reviewedAt: undefined,
    approvals: undefined,
    returned: { by: actorId, at, reason: reason.trim() }
  };
}

/** Employee → method → not paid yet (HR-02); a cheque issued is not owed again unless it bounced. */
export function payrollLeft(
  lines: PayrollLine[],
  payments: PayrollBatch[] = [],
  splitOf: (line: PayrollLine) => Partial<Record<PayMethod, number>> = (l) => l.split ?? { wps: l.net }
): Record<string, Partial<Record<PayMethod, number>>> {
  const out: Record<string, Partial<Record<PayMethod, number>>> = {};
  lines.forEach((l) => {
    const by = { ...splitOf(l) };
    payments
      .filter((p) => p.status !== 'bounced')
      .forEach((p) =>
        p.lines
          ?.filter((x) => x.employeeId === l.employeeId)
          .forEach((x) => {
            by[p.method] = Math.round(((by[p.method] ?? 0) - x.amount) * 100) / 100;
          })
      );
    const left = Object.fromEntries(Object.entries(by).filter(([, v]) => v > 0));
    if (Object.keys(left).length) out[l.employeeId] = left;
  });
  return out;
}

export interface PayrollPaymentInput {
  method: PayrollPaymentMethod;
  date: string;
  reference: string;
  proof?: PaymentProof;
  manualEmployeeIds?: string[];
}

const proofOk = (proof?: PaymentProof): proof is PaymentProof =>
  Boolean(proof && proof.name?.trim() && proof.dataUrl?.startsWith('data:') && proof.size > 0);

/**
 * Accounts pays a run the GM / CEO approved: by WPS, bank transfer or manually (cash / cheque), with the payment
 * date, a reference and the proof file. In a WPS or bank run, listed employees (for example with no bank account)
 * are paid manually.
 */
export function payPayrollRun(
  run: PayrollRun,
  role: RoleId,
  actorId: string,
  input: PayrollPaymentInput,
  at: string
): PayrollRun {
  if (run.status !== 'approved' && run.status !== 'paid') throw new Error('finance.payroll.notApproved');
  if (run.status === 'paid') throw new Error('finance.payroll.alreadyPaid');
  if (role !== 'accountant') throw new Error('finance.payroll.wrongRole');
  if (!payrollPaymentMethods.includes(input.method)) throw new Error('finance.payroll.methodRequired');
  if (!input.date || Number.isNaN(new Date(input.date).getTime())) throw new Error('finance.payroll.dateRequired');
  if (!input.reference?.trim()) throw new Error('finance.payroll.referenceRequired');
  if (!proofOk(input.proof)) throw new Error('finance.pay.proofRequired');
  const manualEmployeeIds =
    input.method === 'manual' ? undefined : [...new Set(input.manualEmployeeIds ?? [])].filter(Boolean);
  return {
    ...run,
    status: 'paid',
    postedBy: actorId,
    paidAt: at,
    payment: {
      method: input.method,
      date: input.date,
      reference: input.reference.trim(),
      proof: { ...input.proof, uploadedBy: actorId, uploadedAt: at },
      ...(manualEmployeeIds?.length ? { manualEmployeeIds } : {}),
      paidBy: actorId
    }
  };
}

/** How one employee on a paid run was paid: manually when listed as such, otherwise the run's method. */
export function payrollMethodFor(
  run: Pick<PayrollRun, 'payment'>,
  employeeId: string
): PayrollPaymentMethod | undefined {
  if (!run.payment) return undefined;
  return run.payment.manualEmployeeIds?.includes(employeeId) ? 'manual' : run.payment.method;
}

export interface WpsEmployee {
  employeeId: string;
  bankRoutingCode: string;
  account: string;
  net: number;
}

/** Mock SIF-style preview only. The bank/MOHRE field order is intentionally not claimed as compliant. */
export function buildWpsSifPreview(month: string, employerId: string, rows: WpsEmployee[]): string {
  const total = rows.reduce((sum, row) => sum + row.net, 0);
  return [
    ['SCR', employerId, month, rows.length, total.toFixed(2)].join(','),
    ...rows.map((row) => ['EDR', row.employeeId, row.bankRoutingCode, row.account, row.net.toFixed(2)].join(','))
  ].join('\n');
}
