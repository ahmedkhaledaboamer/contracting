/**
 * HR reports (proposal p.15): leave balances, payroll cost and document expiry. Pure functions over the records the
 * screens already load, so the figures are the same in the page, the export and the tests.
 */
import type { DeptId } from '../../types/domain';
import type {
  DocumentKind,
  EmployeeDocument,
  EmployeeProfile,
  LeaveRequest,
  PayrollPaymentMethod,
  PayrollRun
} from '../../types/backoffice';
import type { LeaveTypeRule } from '../../types/time';
import type { PayrollLine } from '../../utils/finance';
import {
  DEFAULT_DOCUMENT_EXPIRY_STAGES,
  daysToExpiry,
  expiryThreshold,
  type DocumentExpiryThreshold
} from './complianceEngine';
import { payrollMethodFor } from './payrollEngine';

/* ---------- leave balances ---------- */

export interface LeaveBalanceRow {
  id: string;
  employeeId: string;
  dept: DeptId;
  type: string;
  entitlement: number;
  /** Days brought forward from last year (annual leave only): the opening balance above this year's entitlement. */
  carriedOver: number;
  /** Approved days that start in the current year. */
  taken: number;
  /** Days in requests still waiting for a decision. */
  pending: number;
  /** Balance on the employee's file (approved leave is already deducted). */
  remaining: number;
  /** Remaining less pending: what is left if every pending request is approved. */
  available: number;
}

export function leaveBalanceRows(
  employees: { id: string; dept: DeptId }[],
  profiles: Pick<EmployeeProfile, 'employeeId' | 'hireDate' | 'balances'>[],
  requests: Pick<LeaveRequest, 'employeeId' | 'type' | 'from' | 'days' | 'status'>[],
  now: Date,
  /** The leave types of HR's rules; those with a balance. */
  types: Pick<LeaveTypeRule, 'id' | 'days'>[]
): LeaveBalanceRow[] {
  const year = now.getFullYear();
  const profileOf = new Map(profiles.map((p) => [p.employeeId, p]));
  return employees.flatMap((employee) => {
    const profile = profileOf.get(employee.id);
    if (!profile) return [];
    const own = requests.filter((r) => r.employeeId === employee.id);
    return types.flatMap(({ id: type, days }) => {
      if (days === null) return [];
      const ofType = own.filter((r) => r.type === type);
      const taken = ofType
        .filter((r) => r.status === 'approved' && new Date(r.from).getFullYear() === year)
        .reduce((s, r) => s + r.days, 0);
      const pending = ofType.filter((r) => r.status === 'pending').reduce((s, r) => s + r.days, 0);
      const entitlement = days;
      const remaining = profile.balances[type] ?? 0;
      const carriedOver = type === 'annual' ? Math.max(0, remaining + taken - entitlement) : 0;
      return {
        id: `${employee.id}-${type}`,
        employeeId: employee.id,
        dept: employee.dept,
        type,
        entitlement,
        carriedOver,
        taken,
        pending,
        remaining,
        available: Math.max(0, remaining - pending)
      };
    });
  });
}

export interface LeaveDeptTotal {
  dept: DeptId;
  type: string;
  employees: number;
  entitlement: number;
  carriedOver: number;
  taken: number;
  pending: number;
  remaining: number;
}

export function leaveTotalsByDept(rows: LeaveBalanceRow[]): LeaveDeptTotal[] {
  const totals = new Map<string, LeaveDeptTotal>();
  rows.forEach((row) => {
    const key = `${row.dept}-${row.type}`;
    const total = totals.get(key) ?? {
      dept: row.dept,
      type: row.type,
      employees: 0,
      entitlement: 0,
      carriedOver: 0,
      taken: 0,
      pending: 0,
      remaining: 0
    };
    total.employees += 1;
    total.entitlement += row.entitlement;
    total.carriedOver += row.carriedOver;
    total.taken += row.taken;
    total.pending += row.pending;
    total.remaining += row.remaining;
    totals.set(key, total);
  });
  return [...totals.values()];
}

/* ---------- payroll cost ---------- */

/**
 * One payroll month for one department. Department totals only: no employee lines, so CEO / GM can read it while
 * salaries per person stay with HR and Accounts. Employer contributions (GPSSA pension for UAE nationals, end of
 * service gratuity accrual) are not modelled in payroll yet, so the report has no employer-cost column.
 */
export interface PayrollCostRow {
  id: string;
  runId: string;
  month: string;
  runStatus: PayrollRun['status'];
  dept: DeptId;
  headcount: number;
  basic: number;
  allowances: number;
  overtime: number;
  /** Basic + allowances + overtime. */
  gross: number;
  deductions: number;
  net: number;
  /** Net paid by each method; for a run not paid yet, the planned method (WPS, or manual without a salary account). */
  byMethod: Record<PayrollPaymentMethod, number>;
  /** False while the split is planned, true once Accounts paid the run. */
  methodRecorded: boolean;
}

export function payrollCostRows(
  runs: PayrollRun[],
  linesOf: (run: PayrollRun) => PayrollLine[],
  deptOf: (employeeId: string) => DeptId | undefined,
  hasBankAccount: (employeeId: string) => boolean
): PayrollCostRow[] {
  return runs.flatMap((run) => {
    const byDept = new Map<DeptId, PayrollCostRow>();
    linesOf(run).forEach((line) => {
      const dept = deptOf(line.employeeId);
      if (!dept) return;
      const row = byDept.get(dept) ?? {
        id: `${run.id}-${dept}`,
        runId: run.id,
        month: run.month,
        runStatus: run.status,
        dept,
        headcount: 0,
        basic: 0,
        allowances: 0,
        overtime: 0,
        gross: 0,
        deductions: 0,
        net: 0,
        byMethod: { wps: 0, bank: 0, manual: 0 },
        methodRecorded: run.status === 'paid'
      };
      const method = payrollMethodFor(run, line.employeeId) ?? (hasBankAccount(line.employeeId) ? 'wps' : 'manual');
      row.headcount += 1;
      row.basic += line.basic;
      row.allowances += line.allowances;
      row.overtime += line.overtime;
      row.gross += line.basic + line.allowances + line.overtime;
      row.deductions += line.deductions;
      row.net += line.net;
      // A run paid in parts follows the approved split; cash and cheques count as manual.
      if (run.payment || !line.split) row.byMethod[method] += line.net;
      else
        Object.entries(line.split).forEach(([by, amount]) => {
          row.byMethod[by === 'wps' || by === 'bank' ? by : 'manual'] += amount;
        });
      byDept.set(dept, row);
    });
    return [...byDept.values()];
  });
}

export interface PayrollMonthTotal {
  month: string;
  runId: string;
  headcount: number;
  gross: number;
  allowances: number;
  overtime: number;
  deductions: number;
  net: number;
  byMethod: Record<PayrollPaymentMethod, number>;
}

/** Company totals per month, oldest first, for the trend. */
export function payrollMonthTotals(rows: PayrollCostRow[]): PayrollMonthTotal[] {
  const months = new Map<string, PayrollMonthTotal>();
  rows.forEach((row) => {
    const total = months.get(row.month) ?? {
      month: row.month,
      runId: row.runId,
      headcount: 0,
      gross: 0,
      allowances: 0,
      overtime: 0,
      deductions: 0,
      net: 0,
      byMethod: { wps: 0, bank: 0, manual: 0 }
    };
    total.headcount += row.headcount;
    total.gross += row.gross;
    total.allowances += row.allowances;
    total.overtime += row.overtime;
    total.deductions += row.deductions;
    total.net += row.net;
    (Object.keys(row.byMethod) as PayrollPaymentMethod[]).forEach((m) => (total.byMethod[m] += row.byMethod[m]));
    months.set(row.month, total);
  });
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/* ---------- document expiry ---------- */

export type ExpiryBucket = 'expired' | 'within7' | 'within15' | 'within30' | 'ok';

export function expiryBucket(daysLeft: number): ExpiryBucket {
  if (daysLeft <= 0) return 'expired';
  if (daysLeft <= 7) return 'within7';
  if (daysLeft <= 15) return 'within15';
  if (daysLeft <= 30) return 'within30';
  return 'ok';
}

/**
 * The alert stages already due for a document (src/features/hr/documentAlerts.ts sends each one once to the HR
 * Manager): every stage at or above the tightest one reached. A document with more days left than the first stage
 * (30 by default) has none. `stages` are the days before expiry set in Settings › Automation.
 */
export function alertStagesSent(
  daysLeft: number,
  stages: readonly number[] = DEFAULT_DOCUMENT_EXPIRY_STAGES
): DocumentExpiryThreshold[] {
  const alertStages = [...[...stages].sort((a, b) => b - a), 0];
  const reached = expiryThreshold(daysLeft, stages);
  if (reached === null) return [];
  return alertStages.slice(0, alertStages.indexOf(reached) + 1);
}

export interface DocumentExpiryRow {
  id: string;
  employeeId: string;
  dept?: DeptId;
  kind: DocumentKind;
  number: string;
  expiry: string;
  daysLeft: number;
  bucket: ExpiryBucket;
  alertsSent: DocumentExpiryThreshold[];
}

export function documentExpiryRows(
  documents: EmployeeDocument[],
  now: Date,
  deptOf: (employeeId: string) => DeptId | undefined = () => undefined,
  stages: readonly number[] = DEFAULT_DOCUMENT_EXPIRY_STAGES
): DocumentExpiryRow[] {
  // A document with no expiry (an offer letter) is left out of the expiry report.
  return documents.flatMap((document) => {
    if (!document.expiry) return [];
    const daysLeft = daysToExpiry(document.expiry, now);
    return [
      {
        id: document.id,
        employeeId: document.employeeId,
        dept: deptOf(document.employeeId),
        kind: document.kind,
        number: document.number,
        expiry: document.expiry,
        daysLeft,
        bucket: expiryBucket(daysLeft),
        alertsSent: alertStagesSent(daysLeft, stages)
      }
    ];
  });
}
