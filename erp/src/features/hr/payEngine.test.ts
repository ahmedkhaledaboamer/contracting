import { describe, expect, it } from 'vitest';
import { journalEntries } from '../../data/accounting';
import { companyAssets, hrPolicy, profileOf } from '../../data/hr';
import { payrollRuns } from '../../data/finance';
import { roleMayCall } from '../../lib/accessPolicy';
import { listPayrollRuns, payMock } from '../../mocks/payMock';
import type { PayrollRun } from '../../types/backoffice';
import { syncLedger, trialBalance } from '../accounting/engine';
import { advancePayroll, hireEmployee, payPayroll, setPayrollAdjustment } from '../backoffice/engine';
import { accounts } from '../../data/accounting';
import { linesOf, loanBalance, openMonth, payrollLines, splitPay, takenOf, thisMonth } from './payLines';
import {
  addDeduction,
  answerDeduction,
  clearCheque,
  closeRun,
  decideDeduction,
  decideLoan,
  decideSalary,
  disburseLoan,
  endOfService,
  listDeductions,
  listLoans,
  myPay,
  payRunPart,
  proposeSalary,
  repayLoan,
  requestLoan,
  rescheduleLoan,
  reverseDeduction,
  saveRun,
  cancelRun,
  setLeaving,
  setPolicy,
  settlement
} from './payEngine';

const [HR, GM, CEO, ACC, ENG] = ['emp-15', 'emp-2', 'emp-1', 'emp-13', 'emp-4'];
const proof = { name: 'scan.pdf', type: 'application/pdf', size: 9, dataUrl: 'data:application/pdf;base64,AAAA' };
const lineOf = (month: string, id = ENG) => payrollLines(month).find((l) => l.employeeId === id);
const today = () => new Date().toISOString().slice(0, 10);
const balance = (key: string) => {
  syncLedger();
  const id = accounts.find((a) => a.systemKey === key)?.id;
  return (
    Math.round(
      journalEntries
        .filter((e) => e.status === 'posted')
        .flatMap((e) => e.lines)
        .filter((l) => l.accountId === id)
        .reduce((s, l) => s + l.debit - l.credit, 0) * 100
    ) / 100
  );
};
const monthly = (month: string): PayrollRun => {
  const run = payrollRuns.find((r) => (r.kind ?? 'monthly') === 'monthly' && r.month === month);
  if (run) return run;
  const made: PayrollRun = { id: `run-${month}`, month, status: 'draft' };
  payrollRuns.unshift(made);
  return made;
};
function approve(run: PayrollRun) {
  advancePayroll(run.id, 'hrManager', HR);
  advancePayroll(run.id, 'accountant', ACC);
  advancePayroll(run.id, 'gm', GM);
  if (run.status !== 'approved') advancePayroll(run.id, 'ceo', CEO);
  expect(run.status).toBe('approved');
}

// The tests follow one company through its months, in order.
describe('pay', () => {
  it('keeps pay records to HR, Accounts and management, and each employee to their own', () => {
    for (const op of ['listSalaryChanges', 'listDeductions', 'listLoans', 'payPolicy']) {
      expect(roleMayCall('salesManager', 'hr', op, true)).toBe(false);
      expect(roleMayCall('systemAdmin', 'hr', op, true)).toBe(false);
      expect(roleMayCall('accountant', 'hr', op, true)).toBe(true);
    }
    expect(roleMayCall('gm', 'hr', 'settlement', true)).toBe(false);
    expect(roleMayCall('hrManager', 'hr', 'decideSalaryChange', false)).toBe(false);
    expect(roleMayCall('gm', 'hr', 'setSalary', false)).toBe(false);
    expect(roleMayCall('hrManager', 'finance', 'addPayrollPayment', false)).toBe(false);
    expect(roleMayCall('technician', 'hr', 'myPay', true)).toBe(true);
    expect(myPay(ENG).payslips.every((s) => s.line.employeeId === ENG)).toBe(true);
    expect(listPayrollRuns(GM).every((r) => !r.entries && !r.adjustments && !r.lines)).toBe(true);
  });

  it('gives a new hire no invented allowance', () => {
    const e = hireEmployee({
      name: 'Test',
      title: 'Test',
      dept: 'sales',
      branch: 'dubai',
      email: 't@x.ae',
      phone: '1',
      basic: 1000
    });
    expect(profileOf(e.id)?.allowances).toBe(0);
  });

  it('approves a salary change before it counts, and never changes a submitted month', () => {
    const month = openMonth();
    const before = lineOf(month)!.basic;
    const input = {
      basic: before + 1000,
      allowances: 0,
      reason: 'Promotion',
      components: [
        { name: { en: 'Housing', ar: 'سكن' }, type: 'earning' as const, nature: 'fixed' as const, amount: 1200 },
        { name: { en: 'Phone', ar: '' }, type: 'deduction' as const, nature: 'fixed' as const, amount: 50 }
      ],
      split: { main: 'wps' as const, parts: [{ method: 'cash' as const, kind: 'fixed' as const, value: 500 }] }
    };
    expect(() => proposeSalary(HR, input, HR)).toThrow('hr.sal.own');
    expect(() => proposeSalary(ENG, { ...input, effective: '2020-01' }, HR)).toThrow('hr.sal.err.closedMonth');
    expect(() => proposeSalary(ENG, { ...input, split: { main: 'gold' as never, parts: [] } }, HR)).toThrow(
      'hr.sal.err.split'
    );
    const c = proposeSalary(ENG, input, HR);
    expect(() => proposeSalary(ENG, input, HR)).toThrow('hr.sal.err.pending');
    expect(lineOf(month)!.basic).toBe(before);
    expect(() => decideSalary(c.id, true, undefined, HR)).toThrow('hr.pay.err.own');
    const run = monthly(month);
    advancePayroll(run.id, 'hrManager', HR);
    decideSalary(c.id, true, undefined, GM);
    expect(c.effective).toBe(openMonth());
    expect(c.effective > month).toBe(true);
    expect(lineOf(month)!.basic).toBe(before);
    expect(lineOf(c.effective)).toMatchObject({ basic: before + 1000, allowances: 1200, deductions: 50 });
    expect(lineOf(c.effective)!.split).toMatchObject({ cash: 500 });
    const own = proposeSalary(GM, { basic: 50_000, allowances: 0 }, HR);
    expect(() => decideSalary(own.id, true, undefined, GM)).toThrow('hr.pay.err.own');
    const seen = payMock.listSalaryChanges(undefined as never, { actorId: GM } as never) as { id: string }[];
    expect(seen.some((x) => x.id === own.id)).toBe(false);
    expect(() => decideSalary(own.id, false, '', CEO)).toThrow('hr.pay.err.reason');
    decideSalary(own.id, false, 'Not now', CEO);
  });

  it('takes deductions once approved, within the cap and the pay, and pays a reversed one back', () => {
    const month = openMonth();
    const input = { employeeId: ENG, type: 'damage', amount: 100, month, reason: 'Broken drill', evidence: proof };
    const base = lineOf(month)!.deductions;
    expect(() => payMock.addDeduction({ ...input, evidence: undefined as never }, { actorId: HR } as never)).toThrow();
    expect(() => addDeduction({ ...input, employeeId: HR }, HR)).toThrow('hr.pay.err.own');
    expect(() => addDeduction({ ...input, type: 'x' }, HR)).toThrow('hr.ded.err.type');
    const d = addDeduction(input, HR);
    expect(lineOf(month)!.deductions).toBe(base);
    expect(() => decideDeduction(d.id, true, '', HR)).toThrow('hr.pay.err.own');
    decideDeduction(d.id, true, '', GM);
    expect(lineOf(month)!.deductions).toBe(base + 100);
    expect(() => answerDeduction(d.id, 'Not mine', 'emp-3')).toThrow();
    answerDeduction(d.id, 'Not mine', ENG);
    expect(lineOf(month)!.deductions).toBe(base);
    decideDeduction(d.id, true, 'Gate log shows it', GM);
    expect(() => answerDeduction(d.id, 'Again', ENG)).toThrow('hr.pay.err.decided');

    const huge = addDeduction({ ...input, amount: 900_000 }, HR);
    decideDeduction(huge.id, true, '', CEO);
    expect(lineOf(month)!.net).toBe(0);
    setPolicy({ deductionCapPercent: 10 }, GM);
    const line = lineOf(month)!;
    expect(line.deductions).toBeCloseTo((line.basic + line.allowances) * 0.1);
    const run = monthly(month);
    expect(listDeductions().reduce((s, x) => s + (x.taken ?? 0), 0)).toBe(0);
    approve(run);
    expect(takenOf(d.id) + takenOf(huge.id)).toBeCloseTo(line.deductions - 50);
    const took = takenOf(d.id) + takenOf(huge.id);
    reverseDeduction(d.id, 'New evidence', GM);
    reverseDeduction(huge.id, 'Entered wrongly', GM);
    expect(lineOf(openMonth())!.allowances).toBeCloseTo(1200 + took);
    setPolicy({ deductionCapPercent: 0 }, GM);
  });

  it('keeps loans off until HR turns them on, and reconciles them with the books', () => {
    const month = openMonth();
    const input = { amount: 1000, monthly: 400, month, reason: 'School fees' };
    const money = { date: today(), method: 'bank' as const, reference: 'TRF-1' };
    expect(() => requestLoan(ENG, input, ENG)).toThrow('hr.loan.err.off');
    setPolicy({ loansEnabled: true, loanMaxMonths: 3 }, GM);
    expect(() => requestLoan(ENG, { ...input, monthly: 100 }, ENG)).toThrow('hr.loan.err.schedule');
    const loan = requestLoan(ENG, input, ENG);
    expect(() => disburseLoan(loan.id, money, ACC)).toThrow('hr.loan.err.notApproved');
    decideLoan(loan.id, true, '', GM);
    disburseLoan(loan.id, money, ACC);
    expect(balance('employeeLoans')).toBe(1000);
    expect(lineOf(month)!.items).toContainEqual(expect.objectContaining({ kind: 'loan', amount: 400 }));
    approve(monthly(month));
    expect(balance('employeeLoans')).toBe(600);
    rescheduleLoan(loan.id, { monthly: 300, month: openMonth(), reason: 'Less a month' }, HR);
    expect(() => decideLoan(loan.id, true, '', HR)).toThrow('hr.pay.err.own');
    decideLoan(loan.id, true, '', GM);
    expect(lineOf(openMonth())!.items).toContainEqual(expect.objectContaining({ kind: 'loan', amount: 300 }));
    expect(() => repayLoan(loan.id, { ...money, amount: 601 }, ACC)).toThrow('hr.loan.err.tooMuch');
    repayLoan(loan.id, { ...money, amount: 600 }, ACC);
    expect(balance('employeeLoans')).toBe(0);
    expect(listLoans().map(loanBalance)).toEqual([0]);
  });

  it('pays a run in parts, once each, and the books balance', () => {
    const run = monthly(openMonth());
    setPayrollAdjustment(
      run.id,
      { employeeId: ENG, allowances: 0, overtime: 0, deductions: 0, note: 'x', split: { main: 'cheque', parts: [] } },
      HR
    );
    const pay = (more: object) =>
      payRunPart(run.id, { method: 'wps', date: today(), reference: 'R-1', proof, ...more } as never, ACC);
    expect(() => pay({})).toThrow('finance.payroll.notApproved');
    const owedBefore = balance('salariesPayable');
    approve(run);
    const net = linesOf(run).reduce((s, l) => s + l.net, 0);
    expect(balance('salariesPayable')).toBeCloseTo(owedBefore - net);
    expect(() => pay({ method: 'cheque' })).toThrow('finance.payroll.chequeOne');
    pay({});
    expect(() => pay({})).toThrow('finance.payroll.nothingLeft');
    expect(() =>
      payPayroll(run.id, 'accountant', ACC, { method: 'wps', date: today(), reference: 'x', proof })
    ).toThrow('finance.payroll.alreadyPaid');
    pay({ method: 'cash' });
    pay({ method: 'cheque', employeeIds: [ENG] });
    expect(run.status).toBe('approved');
    expect(myPay(ENG).payslips.some((s) => s.runId === run.id)).toBe(false);
    const cheque = () => run.payments!.find((p) => p.status === 'issued')!.id;
    clearCheque(cheque(), false, today(), ACC);
    pay({ method: 'cheque', employeeIds: [ENG] });
    clearCheque(cheque(), true, today(), ACC);
    expect(run.status).toBe('paid');
    expect(balance('salariesPayable')).toBeCloseTo(owedBefore);
    expect(() => closeRun(run.id, ACC)).toThrow('finance.blocked.ownRequest');
    closeRun(run.id, GM);
    expect(myPay(ENG).payslips.some((s) => s.runId === run.id)).toBe(true);
    const books = trialBalance();
    expect(books.difference).toBe(0);
  });

  it('runs a bonus like payroll, and cancels a draft instead of deleting it', () => {
    const input = {
      kind: 'bonus' as const,
      month: thisMonth(),
      title: 'Bonus',
      entries: [{ employeeId: ENG, items: [{ type: 'earning' as const, label: 'Bonus', amount: 2000 }] }]
    };
    const a = saveRun(null, input, HR);
    const b = saveRun(null, input, HR);
    cancelRun(b.id, HR);
    expect(() => saveRun(b.id, input, HR)).toThrow('hr.adj.notDraft');
    expect(listPayrollRuns(HR).some((r) => r.id === b.id)).toBe(false);
    approve(a);
    expect(a.lines).toMatchObject([{ employeeId: ENG, net: 2000 }]);
  });

  it('settles a leaver once, after they hand everything back', () => {
    expect(() => settlement(ENG)).toThrow('hr.final.err.noDate');
    expect(() => setLeaving(HR, today(), 'x', HR)).toThrow('hr.sal.own');
    const month = openMonth();
    setLeaving(ENG, `${month}-10`, 'Resigned', HR);
    expect(lineOf(month)).toBeUndefined();
    expect(settlement(ENG).items).toHaveLength(1);
    setPolicy({ eosEnabled: true, eosBands: [{ upTo: 5, days: 10 }] }, GM);
    const { items } = settlement(ENG);
    expect(items).toHaveLength(2);
    const asset = companyAssets[0];
    companyAssets.filter((a) => a.employeeId === ENG).forEach((a) => Object.assign(a, { status: 'available' }));
    Object.assign(asset, { employeeId: ENG, status: 'assigned' });
    const input = { kind: 'final' as const, month, title: 'Settlement', entries: [{ employeeId: ENG, items }] };
    expect(() => saveRun(null, { ...input, entries: [{ employeeId: 'emp-5', items }] }, HR)).toThrow(
      'hr.final.err.noDate'
    );
    const run = saveRun(null, input, HR);
    expect(() => saveRun(null, input, HR)).toThrow('hr.final.err.settled');
    expect(() => advancePayroll(run.id, 'hrManager', HR)).toThrow('hr.final.err.assets');
    Object.assign(asset, { employeeId: undefined, status: 'available' });
    approve(run);
    expect(() => setLeaving(ENG, null, '', HR)).toThrow('hr.final.err.settled');
  });

  it('works out the end of service from the bands HR enters, never confirmed by default', () => {
    expect(hrPolicy.confirmed).toBe(false);
    const bands = [
      { upTo: 2, days: 10 },
      { upTo: null, days: 20 }
    ];
    expect(endOfService(1, 100, bands)).toBe(1000);
    expect(endOfService(5, 100, bands)).toBe(8000);
    expect(() =>
      setPolicy(
        {
          eosBands: [
            { upTo: 0, days: 1 },
            { upTo: null, days: 1 }
          ]
        },
        GM
      )
    ).toThrow('hr.policy.err.bands');
    expect(splitPay(1000, { main: 'wps', parts: [{ method: 'cash', kind: 'percent', value: 25 }] }, true)).toEqual({
      cash: 250,
      wps: 750
    });
  });
});
