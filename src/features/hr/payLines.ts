import type { EmployeeLoan, EmployeeProfile, PayMethod, PayrollRun, PaySplit, PayTerms } from '../../types/backoffice';
import { payrollRuns } from '../../data/finance';
import {
  attendance,
  companyAssets,
  employeeLoans,
  hrPolicy,
  leaveRequests,
  overtimeEntries,
  payrollDeductions,
  profileOf,
  salaryChanges,
  timePolicy
} from '../../data/hr';
import { employees } from '../../data/employees';
import { monthKey, type PayItem, type PayrollLine } from '../../utils/finance';
import { businessDay } from '../../utils/periods';
import { payrollLeft } from './payrollEngine';
import { ruleFor } from './timeRules';

/**
 * The lines of a payroll (HR-01 to HR-12): the terms of the month, attendance, HR's adjustments, then the deductions
 * and loans the month can take. Commands are in payEngine.ts.
 */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (rows: { amount: number }[]) => round2(rows.reduce((s, r) => s + r.amount, 0));

export const thisMonth = () => businessDay(Date.now()).slice(0, 7);
export const monthEnd = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
export const nextMonthOf = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7);
export const isMonthly = (run: Pick<PayrollRun, 'kind'>) => (run.kind ?? 'monthly') === 'monthly';
const monthlyRun = (month: string) => payrollRuns.find((r) => isMonthly(r) && r.month === month);

/** The first month whose payroll HR has not submitted yet. */
export function openMonth(): string {
  let month = thisMonth();
  while ((monthlyRun(month)?.status ?? 'draft') !== 'draft') month = nextMonthOf(month);
  return month;
}

export const termsOfProfile = (p: EmployeeProfile): PayTerms => ({
  basic: p.basic,
  allowances: p.allowances,
  components: p.components ?? [],
  split: p.paySplit ?? null
});

/** The terms of a month: those of the last change in force then, or the ones before the first change. */
export function termsFor(p: EmployeeProfile, month: string): PayTerms {
  const list = salaryChanges
    .filter((c) => c.employeeId === p.employeeId && c.status === 'approved')
    .sort((a, b) => `${a.effective}${a.decidedAt}`.localeCompare(`${b.effective}${b.decidedAt}`));
  const at = list.filter((c) => c.effective <= month).pop();
  return at?.terms ?? list[0]?.previous ?? termsOfProfile(p);
}

/** How a net pay spreads over the payment methods: the fixed and percentage parts, the rest by the main one. */
export function splitPay(net: number, split: PaySplit | null | undefined, banked: boolean) {
  const out: Partial<Record<PayMethod, number>> = {};
  let left = net;
  (split?.parts ?? []).forEach((p) => {
    const amount = round2(Math.min(left, p.kind === 'percent' ? (net * p.value) / 100 : p.value));
    out[p.method] = round2((out[p.method] ?? 0) + amount);
    left = round2(left - amount);
  });
  const main = split?.main ?? (banked ? 'wps' : 'cash');
  out[main] = round2((out[main] ?? 0) + left);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v > 0)) as Partial<Record<PayMethod, number>>;
}

/** What the runs submitted (and not sent back) took of a deduction or loan, less what was paid back. */
export const takenOf = (id: string): number =>
  round2(
    payrollRuns
      .filter((r) => r.status !== 'draft' && r.status !== 'cancelled')
      .flatMap((r) => r.lines ?? [])
      .flatMap((l) => l.items ?? [])
      .filter((i) => i.id === id)
      .reduce((s, i) => s + (i.kind === 'refund' ? -i.amount : i.amount), 0)
  );

/** Paid out and not repaid yet. */
export const loanBalance = (l: EmployeeLoan): number =>
  l.status === 'active' ? round2(l.amount - takenOf(l.id) - sum(l.repayments)) : 0;

/** Set when a loan is rescheduled: what was repaid before the new schedule starts. */
export const loanBase = new Map<string, number>();

/**
 * What payroll takes from each employee in a month, and pays back of reversed deductions, in the order the pay rules
 * list the types (loans last). A final settlement takes everything still due.
 */
function due(month: string, all = false): Record<string, PayItem[]> {
  const order = hrPolicy.deductionTypes.map((t) => t.id);
  const rank = (type: string) => (order.includes(type) ? order.indexOf(type) : 999);
  const elapsed = (from: string) =>
    Math.max(
      0,
      (Number(month.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
        Number(month.slice(5, 7)) -
        Number(from.slice(5, 7)) +
        1
    );
  const out: Record<string, PayItem[]> = {};
  const add = (employeeId: string, item: PayItem) => (out[employeeId] ??= []).push(item);
  [...payrollDeductions]
    .reverse()
    .sort((a, b) => rank(a.type) - rank(b.type))
    .forEach((d) => {
      const taken = takenOf(d.id);
      const item = { id: d.id, type: d.type, label: { en: d.reason, ar: d.reason } };
      if (d.status === 'reversed' && taken > 0) add(d.employeeId, { ...item, kind: 'refund', amount: taken });
      if (d.status !== 'approved') return;
      const n = all ? d.installments : Math.min(d.installments, elapsed(d.month));
      const amount = round2((d.amount * n) / d.installments - taken);
      if (amount > 0) add(d.employeeId, { ...item, kind: 'deduction', amount });
    });
  [...employeeLoans]
    .reverse()
    .filter((l) => l.status === 'active')
    .forEach((l) => {
      const balance = loanBalance(l);
      const repaid = round2(l.amount - balance);
      const amount = all
        ? balance
        : Math.min(balance, round2((loanBase.get(l.id) ?? 0) + l.monthly * elapsed(l.month) - repaid));
      if (amount > 0)
        add(l.employeeId, { id: l.id, kind: 'loan', type: 'loan', label: { en: l.reason, ar: l.reason }, amount });
    });
  return out;
}

/** What other HR records add to a month, per employee: approved overtime pay (HR-09, AED) and unpaid days (HR-07). */
export function payrollInputs(month: string): Record<string, { overtime?: number; unpaidDays?: number }> {
  const out: Record<string, { overtime?: number; unpaidDays?: number }> = {};
  overtimeEntries
    .filter((e) => e.status === 'approved' && e.payMonth === month)
    .forEach((e) => {
      const x = (out[e.employeeId] ??= {});
      x.overtime = round2((x.overtime ?? 0) + (e.amount ?? 0));
    });
  // A day already deducted as an absence is not taken twice.
  const taken = ['approved', 'notApplicable', undefined];
  const absent = new Set(
    attendance
      .filter((a) => !a.migrated && a.status === 'absent' && taken.includes(a.deductionStatus))
      .map((a) => `${a.employeeId}|${a.date.slice(0, 10)}`)
  );
  leaveRequests
    .filter((l) => l.status === 'approved' && (l.payPercent ?? 100) < 100)
    .forEach((l) => {
      const last = l.to.slice(0, 10);
      for (let at = new Date(l.from.slice(0, 10)).getTime(); ; at += 86_400_000) {
        const day = new Date(at).toISOString().slice(0, 10);
        if (day > last) break;
        if (day.slice(0, 7) !== month || absent.has(`${l.employeeId}|${day}`)) continue;
        const x = (out[l.employeeId] ??= {});
        x.unpaidDays = (x.unpaidDays ?? 0) + 1 - (l.payPercent ?? 100) / 100;
      }
    });
  return out;
}

interface LineParts {
  basic: number;
  allowances: number;
  overtime: number;
  items: PayItem[];
  due: PayItem[];
  cap: number;
  split?: PaySplit | null;
  absent: number;
  late: number;
  earnings: { label: { en: string; ar: string }; amount: number }[];
}

/**
 * Deductions and loans come after absence and HR's adjustments, in order, only as far as the cap and the pay allow
 * (HR-03): the rest stays due next month, and the net is never negative because of them.
 */
function lineOf(p: EmployeeProfile, x: LineParts): PayrollLine {
  const refunds = x.due.filter((d) => d.kind === 'refund');
  const allowances = round2(x.allowances + sum(refunds));
  const gross = round2(x.basic + allowances + x.overtime);
  const items = [...x.items];
  const fixed = sum(items);
  const unpaid = sum(items.filter((i) => i.kind === 'absence'));
  let room = Math.max(
    0,
    round2(x.cap > 0 ? Math.min((gross * x.cap) / 100 - (fixed - unpaid), gross - fixed) : gross - fixed)
  );
  x.due
    .filter((d) => d.kind !== 'refund')
    .forEach((d) => {
      const amount = Math.min(room, d.amount);
      if (amount <= 0) return;
      items.push({ ...d, amount });
      room = round2(room - amount);
    });
  const deductions = sum(items);
  const net = round2(gross - deductions);
  return {
    employeeId: p.employeeId,
    basic: x.basic,
    allowances,
    overtime: x.overtime,
    deductions,
    absent: x.absent,
    late: x.late,
    net,
    earnings: x.earnings,
    items: [...items, ...refunds],
    split: net > 0 ? splitPay(net, x.split, Boolean(p.bankIban)) : {}
  };
}

const staff = () => employees.map((e) => profileOf(e.id)).filter((p): p is EmployeeProfile => Boolean(p));

function monthlyLines(month: string, adjustments: PayrollRun['adjustments'] = []): PayrollLine[] {
  const end = monthEnd(month);
  const dues = due(month);
  const inputs = payrollInputs(month);
  return (
    staff()
      // A leaver's last month is in their final settlement.
      .filter((p) => p.hireDate.slice(0, 10) <= end && (!p.leaveDate || p.leaveDate > end))
      .map((p) => {
        const t = termsFor(p, month);
        const adj = adjustments.find((a) => a.employeeId === p.employeeId);
        const more = inputs[p.employeeId] ?? {};
        const days = attendance.filter(
          (a) =>
            a.employeeId === p.employeeId &&
            !a.migrated &&
            monthKey(a.date) === month &&
            (a.deductionStatus === undefined ||
              a.deductionStatus === 'approved' ||
              a.deductionStatus === 'notApplicable')
        );
        const absent = days.filter((a) => a.status === 'absent').length;
        const late = days.filter((a) => a.status === 'late').length;
        const rule = ruleFor(timePolicy, month);
        const day = t.basic / rule.dayDivisor;
        const item = (kind: PayItem['kind'], en: string, ar: string, amount: number): PayItem[] =>
          amount > 0 ? [{ kind, label: { en, ar }, amount }] : [];
        return lineOf(p, {
          basic: t.basic,
          allowances: t.allowances + (adj?.allowances ?? 0),
          overtime: (adj?.overtime ?? 0) + (more.overtime ?? 0),
          items: [
            ...item(
              'absence',
              'Absence and lateness',
              'غياب وتأخير',
              Math.round(day * (absent + late * rule.lateFraction))
            ),
            ...item('absence', 'Unpaid leave', 'إجازة بدون راتب', round2(day * (more.unpaidDays ?? 0))),
            ...item('adjustment', adj?.note ?? '', adj?.note ?? '', adj?.deductions ?? 0),
            ...t.components
              .filter((c) => c.type === 'deduction')
              .flatMap((c) => item('component', c.name.en, c.name.ar, c.amount))
          ],
          due: dues[p.employeeId] ?? [],
          cap: hrPolicy.deductionCapPercent,
          split: adj?.split ?? t.split,
          absent,
          late,
          earnings: t.components.filter((c) => c.type === 'earning').map((c) => ({ label: c.name, amount: c.amount }))
        });
      })
  );
}

/** A run HR entered: what each employee gets; a final settlement also takes what the leaver still owes. */
function otherLines(run: PayrollRun): PayrollLine[] {
  const dues = run.kind === 'final' ? due(run.month, true) : {};
  return (run.entries ?? []).flatMap((e) => {
    const p = profileOf(e.employeeId);
    if (!p) return [];
    const of = (type: 'earning' | 'deduction') =>
      e.items.filter((i) => i.type === type).map((i) => ({ label: { en: i.label, ar: i.label }, amount: i.amount }));
    return lineOf(p, {
      basic: 0,
      allowances: sum(of('earning')),
      overtime: 0,
      items: of('deduction').map((i) => ({ ...i, kind: 'adjustment' as const })),
      due: dues[p.employeeId] ?? [],
      cap: 0,
      split: termsFor(p, run.month).split,
      absent: 0,
      late: 0,
      earnings: of('earning')
    });
  });
}

/** The lines of a run: as frozen when HR submitted it, otherwise worked out now. */
export const linesOf = (run: PayrollRun): PayrollLine[] =>
  run.lines ?? (isMonthly(run) ? monthlyLines(run.month, run.adjustments) : otherLines(run));

/** The same for a month's run. */
export function payrollLines(month: string): PayrollLine[] {
  const run = monthlyRun(month);
  return run ? linesOf(run) : monthlyLines(month);
}

/** Employee → method → not paid yet; a cheque issued is not owed again unless it bounced. */
export const leftToPay = (run: PayrollRun) =>
  payrollLeft(
    run.lines ?? [],
    run.payments,
    (l) => l.split ?? splitPay(l.net, null, Boolean(profileOf(l.employeeId)?.bankIban))
  );

/** What a leaver still holds. */
export const custody = (employeeId: string) =>
  companyAssets
    .filter((a) => a.employeeId === employeeId && a.status === 'assigned')
    .map((a) => ({ code: a.code, name: a.name }));
