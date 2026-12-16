import type {
  EmployeeLoan,
  EmployeeProfile,
  FinalSettlement,
  LoanMoney,
  MyPay,
  OtherRunKind,
  PayMethod,
  PaymentProof,
  PayPolicy,
  PayrollDeduction,
  PayrollRun,
  PaySplit,
  PayTerms,
  RunItem,
  SalaryChange
} from '../../types/backoffice';
import { payMethods } from '../../types/backoffice';
import type { DeptId } from '../../types/domain';
import { payrollRuns } from '../../data/finance';
import { historyLine, type PayrollHistoryEntry } from './payrollHistory';
import {
  attendance,
  employeeLoans,
  hrPolicy,
  payrollDeductions,
  payrollHistory,
  profileOf,
  profiles,
  salaryChanges,
  timePolicy
} from '../../data/hr';
import { store } from '../../store';
import { pushNotification } from '../../store/notificationsSlice';
import { businessDay } from '../../utils/periods';
import { resolveBankAccount } from '../accounting/bankAccounts';
import { must, nextSerial } from '../engineUtils';
import { auditSensitive } from '../security/audit';
import {
  custody,
  isMonthly,
  leftToPay,
  linesOf,
  loanBalance,
  loanBase,
  monthEnd,
  openMonth,
  payrollInputs,
  takenOf,
  termsFor,
  termsOfProfile,
  thisMonth
} from './payLines';
import { ruleFor } from './timeRules';

/**
 * Pay (HR-01 to HR-13): salary changes, deductions, loans, leaving, the other payroll runs and paying a run in parts.
 * Nobody acts on their own pay, nor decides what they entered.
 */
const now = () => new Date().toISOString();
const today = () => businessDay(Date.now());
const round2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const log = (actorId: string, action: string, target: string) => auditSensitive(actorId, 'payroll', action, target);

function tell(dept: DeptId, en: string, ar: string) {
  store.dispatch(
    pushNotification({
      id: `n-${nextSerial()}`,
      type: 'approval',
      dept,
      title: { en, ar },
      body: { en: '', ar: '' },
      link: '/hr/pay',
      time: now(),
      read: false
    })
  );
}

function reason(note: string | undefined, optional = false): string {
  const text = (note ?? '').trim();
  if (!optional && text.length < 3) throw new Error('hr.pay.err.reason');
  return text;
}
const profile = (id: string): EmployeeProfile => must(profileOf(id), 'Profile');
function assertOpen(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month) || month < openMonth()) throw new Error('hr.sal.err.closedMonth');
}
function assertPast(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) throw new Error('validation.date');
}

/* ---------- salary ---------- */

export interface SalaryInput {
  basic: number;
  allowances: number;
  effective?: string;
  components?: PayTerms['components'];
  split?: PaySplit | null;
  reason?: string;
}

export function validSplit(split: PaySplit, banked: boolean): PaySplit {
  const parts = split.parts.map((p) => ({ method: p.method, kind: p.kind, value: round2(p.value) }));
  const methods = [split.main, ...parts.map((p) => p.method)];
  const percent = parts.filter((p) => p.kind === 'percent').reduce((s, p) => s + p.value, 0);
  if (methods.some((m) => !payMethods.includes(m)) || parts.some((p) => !(p.value > 0)) || percent > 100)
    throw new Error('hr.sal.err.split');
  if (!banked && methods.some((m) => m === 'wps' || m === 'bank')) throw new Error('hr.sal.err.iban');
  return { main: split.main, parts };
}

function validTerms(input: SalaryInput, p: EmployeeProfile): PayTerms {
  const components = (input.components ?? []).map((c) => ({
    name: { en: c.name.en.trim(), ar: c.name.ar.trim() || c.name.en.trim() },
    type: c.type,
    nature: c.nature,
    amount: round2(c.amount)
  }));
  if (components.some((c) => !c.name.en || !(c.amount > 0))) throw new Error('hr.sal.err.component');
  const of = (type: 'earning' | 'deduction') =>
    round2(components.filter((c) => c.type === type).reduce((s, c) => s + c.amount, 0));
  // Without earning components, one allowances figure is kept.
  const allowances = components.some((c) => c.type === 'earning') ? of('earning') : round2(input.allowances);
  const basic = round2(input.basic);
  if (!(basic > 0) || !(allowances >= 0) || of('deduction') > basic + allowances) throw new Error('hr.sal.invalid');
  const split =
    input.split === undefined ? (p.paySplit ?? null) : input.split && validSplit(input.split, Boolean(p.bankIban));
  return { basic, allowances, components, split };
}

/** HR-01: HR proposes; the GM or CEO approves, and it starts from an open payroll month. */
export function proposeSalary(id: string, input: SalaryInput, actorId: string): SalaryChange {
  if (id === actorId) throw new Error('hr.sal.own');
  const p = profile(id);
  const terms = validTerms(input, p);
  const effective = input.effective || openMonth();
  assertOpen(effective);
  if (salaryChanges.some((c) => c.employeeId === id && c.status === 'pending')) throw new Error('hr.sal.err.pending');
  const change: SalaryChange = {
    id: `sal-${nextSerial()}`,
    employeeId: id,
    effective,
    terms,
    previous: termsOfProfile(p),
    reason: input.reason?.trim(),
    status: 'pending',
    by: actorId,
    at: now()
  };
  salaryChanges.unshift(change);
  log(actorId, 'proposed a salary change', id);
  tell('management', 'Salary change to approve', 'تغيير راتب بانتظار الاعتماد');
  return change;
}

export function decideSalary(id: string, approve: boolean, note: string | undefined, actorId: string): SalaryChange {
  const c = must(
    salaryChanges.find((x) => x.id === id),
    'Salary change'
  );
  if (c.status !== 'pending') throw new Error('hr.pay.err.decided');
  if (c.by === actorId || c.employeeId === actorId) throw new Error('hr.pay.err.own');
  const why = reason(note, approve);
  const open = openMonth();
  Object.assign(c, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: now(),
    note: why || undefined,
    // The month may have been submitted while it waited: it applies from the first one still open.
    ...(approve && c.effective < open ? { effective: open } : {})
  });
  log(actorId, approve ? 'approved a salary change' : 'rejected a salary change', c.employeeId);
  applySalaries();
  return c;
}

/** Brings each profile to the approved terms of the current month, so a change made ahead starts on its own. */
export function applySalaries() {
  const month = thisMonth();
  const due = new Set(
    salaryChanges.filter((c) => c.status === 'approved' && c.effective <= month).map((c) => c.employeeId)
  );
  profiles
    .filter((p) => due.has(p.employeeId))
    .forEach((p) => {
      const t = termsFor(p, month);
      Object.assign(p, { basic: t.basic, allowances: t.allowances, components: t.components, paySplit: t.split });
    });
}

/* ---------- leaving ---------- */

const finalRunOf = (employeeId: string, except?: string) =>
  payrollRuns.find(
    (r) =>
      r.kind === 'final' && r.status !== 'cancelled' && r.id !== except && r.entries?.[0]?.employeeId === employeeId
  );

/** HR-10: the last working day. The final settlement pays that month, so the monthly run leaves them out. */
export function setLeaving(id: string, date: string | null, why: string | undefined, actorId: string) {
  if (id === actorId) throw new Error('hr.sal.own');
  const p = profile(id);
  if (date && date < p.hireDate.slice(0, 10)) throw new Error('hr.final.err.date');
  const run = finalRunOf(id);
  if (run && run.status !== 'draft') throw new Error('hr.final.err.settled');
  p.leaveDate = date || undefined;
  p.leaveReason = date ? why?.trim() : undefined;
  auditSensitive(
    actorId,
    'employee',
    date ? `set the last working day to ${date}` : 'cleared the last working day',
    id
  );
}

/** Days of basic pay per year of service, by band of years. */
export function endOfService(years: number, day: number, bands: PayPolicy['eosBands']): number {
  let from = 0;
  return round2(
    bands.reduce((total, b) => {
      const to = b.upTo === null ? years : Math.min(years, b.upTo);
      const part = Math.max(0, to - from) * b.days * day;
      from = Math.max(from, to);
      return total + part;
    }, 0)
  );
}

/** HR-10: what the final settlement starts from; HR may change it before submitting. */
export function settlement(id: string): FinalSettlement {
  const p = profile(id);
  if (!p.leaveDate) throw new Error('hr.final.err.noDate');
  const month = p.leaveDate.slice(0, 7);
  const t = termsFor(p, month);
  const rule = ruleFor(timePolicy, month);
  const day = t.basic / rule.dayDivisor;
  const items: RunItem[] = [];
  const add = (label: string, amount: number) => {
    if (amount > 0) items.push({ type: 'earning', label, amount });
  };
  const monthly = payrollRuns.find((r) => isMonthly(r) && r.month === month);
  if (!monthly?.lines?.some((l) => l.employeeId === id)) {
    const days = Number(p.leaveDate.slice(8, 10));
    const of = Number(monthEnd(month).slice(8, 10));
    add(`Salary ${month} (${days}/${of} days)`, round2(((t.basic + t.allowances) * days) / of));
    // The month's overtime, unpaid days and absences, as the monthly run would have taken them.
    const more = payrollInputs(month)[id] ?? {};
    const away = attendance.filter(
      (a) =>
        a.employeeId === id &&
        !a.migrated &&
        a.date.slice(0, 7) === month &&
        a.date.slice(0, 10) <= (p.leaveDate ?? '') &&
        [undefined, 'approved', 'notApplicable'].includes(a.deductionStatus)
    );
    const times = (status: string) => away.filter((a) => a.status === status).length;
    const off = times('absent') + times('late') * rule.lateFraction + (more.unpaidDays ?? 0);
    add('Overtime', round2(more.overtime ?? 0));
    const taken = round2(day * off);
    if (taken > 0) items.push({ type: 'deduction', label: 'Absence, lateness and unpaid leave', amount: taken });
  }
  if (hrPolicy.leaveEncash) add(`Annual leave not taken (${p.balances.annual} days)`, round2(p.balances.annual * day));
  const years = (Date.parse(p.leaveDate) - Date.parse(p.hireDate.slice(0, 10))) / 86_400_000 / 365;
  if (hrPolicy.eosEnabled) add(`End of service (${round2(years)} years)`, endOfService(years, day, hrPolicy.eosBands));
  return { employeeId: id, leaveDate: p.leaveDate, years: round2(years), items, assets: custody(id) };
}

/* ---------- deductions ---------- */

export interface DeductionInput {
  employeeId: string;
  type: string;
  amount: number;
  installments?: number;
  month: string;
  reason: string;
  evidence: PaymentProof;
}

const withTaken = (d: PayrollDeduction): PayrollDeduction => ({ ...d, taken: takenOf(d.id) });
export const listDeductions = () => payrollDeductions.map(withTaken);
const deductionOf = (id: string) =>
  must(
    payrollDeductions.find((d) => d.id === id),
    'Deduction'
  );

export function addDeduction(input: DeductionInput, actorId: string): PayrollDeduction {
  if (input.employeeId === actorId) throw new Error('hr.pay.err.own');
  profile(input.employeeId);
  if (!hrPolicy.deductionTypes.some((t) => t.id === input.type)) throw new Error('hr.ded.err.type');
  assertOpen(input.month);
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new Error('validation.invalid');
  const d: PayrollDeduction = {
    id: `ded-${nextSerial()}`,
    employeeId: input.employeeId,
    type: input.type,
    amount,
    installments: Math.max(1, Math.round(input.installments ?? 1)),
    month: input.month,
    reason: reason(input.reason),
    evidence: input.evidence,
    status: 'pending',
    by: actorId,
    at: now()
  };
  payrollDeductions.unshift(d);
  log(actorId, 'recorded a deduction', d.id);
  tell('management', 'Deduction to approve', 'خصم بانتظار الاعتماد');
  return d;
}

function assertIndependent(d: PayrollDeduction, actorId: string) {
  if (d.by === actorId || d.employeeId === actorId) throw new Error('hr.pay.err.own');
}

/** The GM or CEO decides a new deduction, or one its employee disputed; never who recorded it or whom it charges. */
export function decideDeduction(id: string, approve: boolean, note: string | undefined, actorId: string) {
  const d = deductionOf(id);
  if (d.status !== 'pending' && d.status !== 'disputed') throw new Error('hr.pay.err.decided');
  assertIndependent(d, actorId);
  const why = reason(note, approve && d.status === 'pending');
  if (d.dispute && d.status === 'disputed') d.dispute = { ...d.dispute, answer: why, answeredBy: actorId };
  Object.assign(d, {
    // A dispute upheld after payroll took some of it gives that back.
    status: approve ? 'approved' : takenOf(d.id) > 0 ? 'reversed' : 'rejected',
    decidedBy: actorId,
    decidedAt: now(),
    note: why || undefined
  });
  log(actorId, `deduction ${d.status}`, d.id);
  return withTaken(d);
}

/** Never deleted: what payroll already took is paid back in the next run. */
export function reverseDeduction(id: string, note: string | undefined, actorId: string) {
  const d = deductionOf(id);
  if (d.status !== 'approved') throw new Error('hr.pay.err.decided');
  assertIndependent(d, actorId);
  Object.assign(d, { note: reason(note), status: 'reversed', decidedBy: actorId, decidedAt: now() });
  log(actorId, 'deduction reversed', d.id);
  return withTaken(d);
}

/** The employee's own: seen it (which waives nothing), or disputes it, which stops it until decided again. */
export function answerDeduction(id: string, dispute: string | undefined, actorId: string) {
  const d = must(
    payrollDeductions.find((x) => x.id === id && x.employeeId === actorId),
    'Deduction'
  );
  // A decided dispute is not opened again.
  if (d.status !== 'approved' || (dispute !== undefined && d.dispute)) throw new Error('hr.pay.err.decided');
  if (dispute === undefined) {
    d.acknowledgedAt = now();
    return withTaken(d);
  }
  d.dispute = { reason: reason(dispute), at: now() };
  d.status = 'disputed';
  log(actorId, 'disputed a deduction', d.id);
  tell('management', 'Deduction disputed', 'اعتراض على خصم');
  return withTaken(d);
}

/* ---------- loans ---------- */

export interface LoanInput {
  amount: number;
  monthly: number;
  month: string;
  reason: string;
}
export type LoanMoneyInput = Omit<LoanMoney, 'by'>;

const withBalance = (l: EmployeeLoan): EmployeeLoan => ({ ...l, balance: loanBalance(l) });
export const listLoans = () => employeeLoans.map(withBalance);
const loanOf = (id: string) =>
  must(
    employeeLoans.find((l) => l.id === id),
    'Loan'
  );

function assertSchedule(amount: number, monthly: number) {
  const max = hrPolicy.loanMaxMonths;
  if (!(amount > 0) || !(monthly > 0) || monthly > amount || (max > 0 && Math.ceil(amount / monthly) > max))
    throw new Error('hr.loan.err.schedule');
}

export function requestLoan(employeeId: string, input: LoanInput, actorId: string): EmployeeLoan {
  if (!hrPolicy.loansEnabled) throw new Error('hr.loan.err.off');
  profile(employeeId);
  assertOpen(input.month);
  const amount = round2(input.amount);
  const monthly = round2(input.monthly);
  assertSchedule(amount, monthly);
  const loan: EmployeeLoan = {
    id: `loan-${nextSerial()}`,
    employeeId,
    amount,
    monthly,
    month: input.month,
    reason: reason(input.reason),
    status: 'pending',
    by: actorId,
    at: now(),
    repayments: []
  };
  employeeLoans.unshift(loan);
  log(actorId, 'requested a loan', loan.id);
  tell('management', 'Employee loan to approve', 'سلفة موظف بانتظار الاعتماد');
  return withBalance(loan);
}

/** The GM or CEO decides a loan, or a new schedule of one; never who asked for it or whom it is for. */
export function decideLoan(id: string, approve: boolean, note: string | undefined, actorId: string) {
  const loan = loanOf(id);
  const next = loan.reschedule;
  if (loan.status !== 'pending' && !next) throw new Error('hr.pay.err.decided');
  if (actorId === loan.employeeId || actorId === (next?.by ?? loan.by)) throw new Error('hr.pay.err.own');
  const why = reason(note, approve);
  if (next) {
    loan.reschedule = undefined;
    if (approve) {
      loanBase.set(loan.id, round2(loan.amount - loanBalance(loan)));
      loan.monthly = next.monthly;
      loan.month = next.month > openMonth() ? next.month : openMonth();
    }
  } else {
    loan.status = approve ? 'approved' : 'rejected';
    if (approve) tell('finance', 'Employee loan to pay out', 'سلفة موظف بانتظار الصرف');
  }
  Object.assign(loan, { decidedBy: actorId, decidedAt: now(), note: why || undefined });
  log(actorId, approve ? 'approved a loan' : 'rejected a loan', id);
  return withBalance(loan);
}

function money(input: LoanMoneyInput, actorId: string): LoanMoney {
  assertPast(input.date);
  if (!input.reference?.trim()) throw new Error('finance.payroll.referenceRequired');
  return {
    date: input.date,
    method: input.method,
    reference: input.reference.trim(),
    by: actorId,
    ...(input.method === 'bank' ? { bankAccountId: resolveBankAccount(input.bankAccountId || undefined) } : {})
  };
}

/** Accounts pays an approved loan out, once. */
export function disburseLoan(id: string, input: LoanMoneyInput, actorId: string) {
  const loan = loanOf(id);
  if (loan.status !== 'approved') throw new Error('hr.loan.err.notApproved');
  if (loan.employeeId === actorId) throw new Error('hr.pay.err.own');
  loan.disbursed = money(input, actorId);
  loan.status = 'active';
  log(actorId, 'paid a loan out', id);
  return withBalance(loan);
}

/** A repayment outside payroll, up to the whole balance (early settlement). */
export function repayLoan(id: string, input: LoanMoneyInput & { amount: number }, actorId: string) {
  const loan = loanOf(id);
  if (loan.employeeId === actorId) throw new Error('hr.pay.err.own');
  const amount = round2(input.amount);
  if (!(amount > 0) || amount > loanBalance(loan)) throw new Error('hr.loan.err.tooMuch');
  loan.repayments.push({ id: loan.repayments.length + 1, amount, ...money(input, actorId) });
  log(actorId, 'received a loan repayment', id);
  return withBalance(loan);
}

/** HR asks for a new monthly installment; it starts once approved. */
export function rescheduleLoan(id: string, input: { monthly: number; month: string; reason: string }, actorId: string) {
  const loan = loanOf(id);
  const balance = loanBalance(loan);
  if (balance <= 0) throw new Error('hr.pay.err.decided');
  if (loan.employeeId === actorId) throw new Error('hr.pay.err.own');
  assertOpen(input.month);
  assertSchedule(balance, round2(input.monthly));
  loan.reschedule = {
    monthly: round2(input.monthly),
    month: input.month,
    reason: reason(input.reason),
    by: actorId,
    at: now()
  };
  log(actorId, 'asked for a new loan schedule', id);
  tell('management', 'Loan schedule to approve', 'جدولة سلفة بانتظار الاعتماد');
  return withBalance(loan);
}

/* ---------- other payroll runs ---------- */

export interface OtherRunInput {
  kind: OtherRunKind;
  month: string;
  title: string;
  entries: { employeeId: string; items: RunItem[] }[];
}

const runOf = (id: string) =>
  must(
    payrollRuns.find((r) => r.id === id),
    'Payroll run'
  );

function draftOther(id: string): PayrollRun {
  const run = runOf(id);
  if (run.status !== 'draft' || isMonthly(run)) throw new Error('hr.adj.notDraft');
  return run;
}

/** HR-12: an exception, bonus, back-pay or final settlement run, or a change to one still a draft. */
export function saveRun(id: string | null, input: OtherRunInput, actorId: string): PayrollRun {
  const run: PayrollRun = id
    ? draftOther(id)
    : { id: `run-${nextSerial()}`, kind: input.kind, month: input.month, status: 'draft' };
  const ids = input.entries.map((e) => e.employeeId);
  if (!ids.length || new Set(ids).size !== ids.length || ids.some((x) => !profileOf(x)))
    throw new Error('hr.edit.unknownEmployee');
  if (input.entries.some((e) => !e.items.length || e.items.some((i) => !i.label.trim() || !(i.amount > 0))))
    throw new Error('hr.sal.err.component');
  if (run.kind === 'final') {
    if (ids.length !== 1) throw new Error('hr.final.err.one');
    if (!profile(ids[0]).leaveDate) throw new Error('hr.final.err.noDate');
    if (finalRunOf(ids[0], run.id)) throw new Error('hr.final.err.settled');
  }
  run.title = input.title.trim();
  run.entries = input.entries.map((e) => ({
    employeeId: e.employeeId,
    items: e.items.map((i) => ({ type: i.type, label: i.label.trim(), amount: round2(i.amount) }))
  }));
  if (!id) payrollRuns.unshift(run);
  log(actorId, `prepared a ${run.kind} payroll run`, run.id);
  return run;
}

/** A run drafted by mistake: kept as cancelled, never deleted. */
export function cancelRun(id: string, actorId: string) {
  draftOther(id).status = 'cancelled';
  log(actorId, 'cancelled a draft payroll run', id);
}

/* ---------- paying a run in parts ---------- */

export interface PayrollBatchInput {
  method: PayMethod;
  date: string;
  bankAccountId?: string;
  reference: string;
  proof: PaymentProof;
  employeeIds?: string[];
}

function settle(run: PayrollRun, actorId: string): PayrollRun {
  if (!Object.keys(leftToPay(run)).length && !run.payments?.some((p) => p.status === 'issued'))
    Object.assign(run, { status: 'paid', paidAt: now(), postedBy: actorId });
  return run;
}

/** Accounts pays what an approved run still owes by one method; the run is paid once nothing is left. */
export function payRunPart(id: string, input: PayrollBatchInput, actorId: string): PayrollRun {
  const run = runOf(id);
  if (run.status === 'paid') throw new Error('finance.payroll.alreadyPaid');
  if (run.status !== 'approved') throw new Error('finance.payroll.notApproved');
  assertPast(input.date);
  if (!input.reference?.trim()) throw new Error('finance.payroll.referenceRequired');
  const ids = input.employeeIds ?? [];
  if (input.method === 'cheque' && ids.length !== 1) throw new Error('finance.payroll.chequeOne');
  const lines = Object.entries(leftToPay(run))
    .filter(([employeeId, by]) => by[input.method] && (!ids.length || ids.includes(employeeId)))
    .map(([employeeId, by]) => ({ employeeId, amount: by[input.method] ?? 0 }));
  if (!lines.length) throw new Error('finance.payroll.nothingLeft');
  (run.payments ??= []).push({
    id: `pp-${nextSerial()}`,
    runId: run.id,
    method: input.method,
    lines,
    total: round2(lines.reduce((s, l) => s + l.amount, 0)),
    date: input.date,
    bankAccountId: input.method === 'cash' ? undefined : resolveBankAccount(input.bankAccountId || undefined),
    reference: input.reference.trim(),
    proof: { ...input.proof, uploadedBy: actorId, uploadedAt: now() },
    status: input.method === 'cheque' ? 'issued' : 'paid',
    by: actorId
  });
  log(actorId, `paid part of a payroll run by ${input.method}`, run.id);
  return settle(run, actorId);
}

/** The bank cleared a cheque, or returned it unpaid: its employee is then owed again. */
export function clearCheque(id: string, cleared: boolean, date: string, actorId: string): PayrollRun {
  const run = payrollRuns.find((r) => r.payments?.some((p) => p.id === id));
  const payment = must(
    run?.payments?.find((p) => p.id === id),
    'Payment'
  );
  if (payment.status !== 'issued') throw new Error('hr.pay.err.decided');
  assertPast(date);
  if (date < payment.date) throw new Error('validation.date');
  Object.assign(payment, { status: cleared ? 'paid' : 'bounced', clearedAt: cleared ? date : undefined });
  log(actorId, cleared ? 'payroll cheque cleared' : 'payroll cheque bounced', payment.runId);
  return settle(runOf(payment.runId), actorId);
}

/** The GM or CEO closes a run paid in full; never who paid it. */
export function closeRun(id: string, actorId: string): PayrollRun {
  const run = runOf(id);
  if (run.status !== 'paid' || run.closedAt) throw new Error('finance.payroll.notPaid');
  if (run.postedBy === actorId) throw new Error('finance.blocked.ownRequest');
  Object.assign(run, { closedBy: actorId, closedAt: now() });
  log(actorId, 'closed payroll run', id);
  return run;
}

/* ---------- rules and one's own ---------- */

export function setPolicy(input: Partial<PayPolicy>, actorId: string): PayPolicy {
  const next = { ...hrPolicy, ...input };
  const types = next.deductionTypes.map((t) => ({
    id: t.id.trim(),
    name: { en: t.name.en.trim(), ar: t.name.ar.trim() || t.name.en.trim() }
  }));
  const ids = types.map((t) => t.id);
  if (
    !types.length ||
    types.some((t) => !/^[a-zA-Z0-9-]{1,40}$/.test(t.id) || !t.name.en) ||
    new Set(ids).size !== ids.length ||
    // A type deductions use stays on the list.
    payrollDeductions.some((d) => !ids.includes(d.type))
  )
    throw new Error('hr.policy.err.types');
  const within = (n: number, max: number) => n >= 0 && n <= max;
  if (!within(next.deductionCapPercent, 100) || !within(next.loanMaxMonths, 120))
    throw new Error('hr.policy.err.range');
  let upTo = 0;
  const eosBands = next.eosBands.map((b, i) => {
    // The last band has no end.
    const years = i === next.eosBands.length - 1 ? null : (b.upTo ?? 0);
    if ((years !== null && years <= upTo) || !within(b.days, 365)) throw new Error('hr.policy.err.bands');
    upTo = years ?? upTo;
    return { upTo: years, days: b.days };
  });
  if (next.eosEnabled && !eosBands.length) throw new Error('hr.policy.err.bands');
  if (!['department', 'project'].includes(next.fleetCostBy)) throw new Error('hr.policy.err.fleet');
  Object.assign(hrPolicy, next, { deductionTypes: types, eosBands });
  log(actorId, 'changed the pay rules', 'hrPolicy');
  return hrPolicy;
}

/** The first month payroll runs here: the earliest run not cancelled, never later than the current month. */
export function firstRunMonth(currentMonth: string): string {
  const first = payrollRuns
    .filter((r) => r.status !== 'cancelled')
    .map((r) => r.month)
    .sort()[0];
  return first && first < currentMonth ? first : currentMonth;
}

/** Imported payslips of the old system, newest month first (HR and Accounts, like the payroll lines). */
export const listPayrollHistory = (employeeId?: string): PayrollHistoryEntry[] =>
  payrollHistory
    .filter((h) => !employeeId || h.employeeId === employeeId)
    .sort((a, b) => b.month.localeCompare(a.month) || a.employeeId.localeCompare(b.employeeId));

/** One's own imported payslips, as MyPay payslips marked imported. */
const importedPayslips = (employeeId: string) =>
  listPayrollHistory(employeeId).map((h) => ({
    runId: h.id,
    month: h.month,
    kind: 'monthly' as const,
    imported: true,
    paidAt: h.paidDate,
    method: h.method,
    reference: h.reference,
    line: historyLine(h)
  }));

/** HR-11: payslips of the runs paid in full, as they were frozen, with one's own deductions and loans. */
export const myPay = (actorId: string): MyPay => ({
  payslips: [
    ...payrollRuns
      .filter((r) => r.status === 'paid')
      .sort((a, b) => b.month.localeCompare(a.month))
      .flatMap((r) => {
        const line = linesOf(r).find((l) => l.employeeId === actorId);
        return line
          ? {
              runId: r.id,
              month: r.month,
              kind: r.kind ?? ('monthly' as const),
              title: r.title,
              paidAt: r.paidAt,
              line
            }
          : [];
      }),
    // Then the months the old system paid, marked as imported.
    ...importedPayslips(actorId)
  ],
  deductions: listDeductions().filter(
    (d) => d.employeeId === actorId && ['approved', 'disputed', 'reversed'].includes(d.status)
  ),
  loans: listLoans().filter((l) => l.employeeId === actorId),
  loansEnabled: hrPolicy.loansEnabled,
  openMonth: openMonth()
});
