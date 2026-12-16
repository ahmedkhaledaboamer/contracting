import { describe, expect, it } from 'vitest';
import {
  advancePayrollRun,
  buildWpsSifPreview,
  canAdvancePayroll,
  payPayrollRun,
  payrollMethodFor,
  payslipTotals,
  returnPayrollRun,
  type PayrollPaymentInput
} from './payrollEngine';
import { mayCall } from '../../lib/accessPolicy';
import type { PayrollRun } from '../../types/backoffice';

const proof = { name: 'advice.pdf', type: 'application/pdf', size: 10, dataUrl: 'data:application/pdf;base64,AAAA' };
const draft: PayrollRun = { id: 'pay-1', month: '2026-11', status: 'draft' };
const line = (employeeId: string) => ({
  employeeId,
  basic: 100,
  allowances: 0,
  overtime: 0,
  deductions: 0,
  absent: 0,
  late: 0,
  net: 100
});
const approvedRun: PayrollRun = { ...draft, status: 'approved', approvedBy: 'emp-2' };
const payment = (method: PayrollPaymentInput['method'], extra: Partial<PayrollPaymentInput> = {}) => ({
  method,
  date: '2026-11-28',
  reference: `REF-${method}`,
  proof,
  ...extra
});

describe('payroll controls', () => {
  it('goes from HR to Accounts to the GM / CEO, each taking one step', () => {
    expect(canAdvancePayroll('hrManager', 'draft')).toBe(true);
    expect(canAdvancePayroll('accountant', 'draft')).toBe(false);
    expect(canAdvancePayroll('ceo', 'draft')).toBe(false);
    const submitted = advancePayrollRun(draft, 'hrManager', 'emp-15', 'now', [line('emp-4')]);
    expect(submitted).toMatchObject({ status: 'submitted', submittedBy: 'emp-15' });
    expect(() => advancePayrollRun(submitted, 'hrManager', 'emp-15', 'now', [])).toThrow('finance.payroll.wrongRole');
    const reviewed = advancePayrollRun(submitted, 'accountant', 'emp-13', 'now', []);
    expect(reviewed).toMatchObject({ status: 'reviewed', reviewedBy: 'emp-13' });
    const approved = advancePayrollRun(reviewed, 'gm', 'emp-2', 'now', []);
    expect(approved).toMatchObject({ status: 'approved', approvedBy: 'emp-2' });
    // Paying needs the method, date, reference and proof, so the plain advance step does not pay.
    expect(() => advancePayrollRun(approved, 'accountant', 'emp-13', 'now', [])).toThrow(
      'finance.payroll.paymentDetailsRequired'
    );
  });

  it('needs the CEO too when the run pays the GM: nobody approves their own line', () => {
    const run = advancePayrollRun(
      advancePayrollRun(draft, 'hrManager', 'emp-15', 'now', [line('emp-2'), line('emp-4')]),
      'accountant',
      'emp-13',
      'now',
      []
    );
    const once = advancePayrollRun(run, 'gm', 'emp-2', 'now', []);
    expect(once.status).toBe('reviewed');
    expect(() => advancePayrollRun(once, 'gm', 'emp-2', 'now', [])).toThrow('finance.payroll.secondApprover');
    expect(advancePayrollRun(once, 'ceo', 'emp-1', 'now', []).status).toBe('approved');
    expect(advancePayrollRun(run, 'ceo', 'emp-1', 'now', []).status).toBe('approved');
  });

  it('refuses a negative net pay, and goes back to HR with a reason', () => {
    expect(() => advancePayrollRun(draft, 'hrManager', 'emp-15', 'now', [{ ...line('emp-4'), net: -1 }])).toThrow(
      'finance.payroll.negativeNet'
    );
    const submitted = advancePayrollRun(draft, 'hrManager', 'emp-15', 'now', [line('emp-4')]);
    expect(() => returnPayrollRun(submitted, 'gm', 'emp-2', 'Check', 'now')).toThrow('finance.payroll.wrongRole');
    expect(() => returnPayrollRun(submitted, 'accountant', 'emp-13', ' ', 'now')).toThrow(
      'finance.payroll.returnReasonRequired'
    );
    const back = returnPayrollRun(submitted, 'accountant', 'emp-13', 'Check overtime', 'now');
    expect(back).toMatchObject({ status: 'draft', returned: { by: 'emp-13', reason: 'Check overtime' } });
    expect(back.lines).toBeUndefined();
  });

  it('requires approval first, then Accounts pays by WPS, bank transfer or manual', () => {
    expect(() => payPayrollRun(draft, 'accountant', 'emp-13', payment('wps'), 'now')).toThrow(
      'finance.payroll.notApproved'
    );
    const approved = approvedRun;
    expect(() => payPayrollRun(approved, 'hrManager', 'emp-15', payment('wps'), 'now')).toThrow(
      'finance.payroll.wrongRole'
    );
    for (const method of ['wps', 'bank', 'manual'] as const) {
      const paid = payPayrollRun(approved, 'accountant', 'emp-13', payment(method), '2026-11-28T12:00:00Z');
      expect(paid).toMatchObject({
        status: 'paid',
        postedBy: 'emp-13',
        approvedBy: 'emp-2',
        payment: { method, date: '2026-11-28', reference: `REF-${method}`, paidBy: 'emp-13' }
      });
      expect(paid.payment?.proof).toMatchObject({ name: 'advice.pdf', uploadedBy: 'emp-13' });
      expect(() => payPayrollRun(paid, 'accountant', 'emp-13', payment(method), 'now')).toThrow(
        'finance.payroll.alreadyPaid'
      );
    }
  });

  it('requires the reference and the proof file to mark a run paid', () => {
    const approved = approvedRun;
    expect(() => payPayrollRun(approved, 'accountant', 'emp-13', payment('bank', { reference: ' ' }), 'now')).toThrow(
      'finance.payroll.referenceRequired'
    );
    expect(() => payPayrollRun(approved, 'accountant', 'emp-13', payment('bank', { proof: undefined }), 'now')).toThrow(
      'finance.pay.proofRequired'
    );
  });

  it('pays employees without a bank account manually inside a WPS run', () => {
    const approved = approvedRun;
    const paid = payPayrollRun(
      approved,
      'accountant',
      'emp-13',
      payment('wps', { manualEmployeeIds: ['emp-9', 'emp-9'] }),
      'now'
    );
    expect(paid.payment?.manualEmployeeIds).toEqual(['emp-9']);
    expect(payrollMethodFor(paid, 'emp-9')).toBe('manual');
    expect(payrollMethodFor(paid, 'emp-4')).toBe('wps');
    // A manual run has no per-employee exceptions.
    const manual = payPayrollRun(
      approved,
      'accountant',
      'emp-13',
      payment('manual', { manualEmployeeIds: ['x'] }),
      'n'
    );
    expect(manual.payment?.manualEmployeeIds).toBeUndefined();
  });

  it('maps the steps and the payment to their roles in the permission map', () => {
    for (const role of ['hrManager', 'accountant', 'gm', 'ceo'] as const)
      expect(mayCall(role, 'finance', 'advancePayroll', false)).toBe(true);
    expect(mayCall('salesManager', 'finance', 'advancePayroll', false)).toBe(false);
    expect(mayCall('accountant', 'finance', 'payPayroll', false)).toBe(true);
    expect(mayCall('hrManager', 'finance', 'payPayroll', false)).toBe(false);
    expect(mayCall('ceo', 'finance', 'payPayroll', false)).toBe(false);
  });

  it('calculates payslip earnings, deductions and net', () => {
    expect(payslipTotals({ basic: 10_000, allowances: 2_000, overtime: 500, deductions: 750 })).toEqual({
      earnings: 12_500,
      deductions: 750,
      net: 11_750
    });
  });

  it('builds a clearly mock SIF-style payroll preview', () => {
    const file = buildWpsSifPreview('2026-11', 'APX-MOCK', [
      { employeeId: 'emp-1', bankRoutingCode: 'MOCK', account: 'A1', net: 1000 }
    ]);
    expect(file).toContain('SCR,APX-MOCK,2026-11,1,1000.00');
    expect(file).toContain('EDR,emp-1,MOCK,A1,1000.00');
  });
});
