import { addMonths, differenceInCalendarDays } from 'date-fns';
import type { AppNotification, L } from '../../types/domain';
import type { EmployeeProfile, SalesTargetTerm, Weekday } from '../../types/backoffice';
import { dayOf } from '../service/amcTerms';

/**
 * The contract terms of a UAE MOHRE contract / offer letter kept on the HR profile (the backend's HR ContractTerms):
 * probation (at most 6 months, UAE law), notice, the MOHRE transaction number, the annual leave entitlement, the
 * weekly rest days, a non-compete and a sales target.
 *
 * The sales target is recorded and shown only: it changes neither commission nor salary. Whether any pay depends on
 * reaching it is an open management decision; until it is taken nothing reads it for pay.
 */
export const DEFAULT_NOTICE_DAYS = 30;
/** The UAE minimum after a year of service; the form's suggestion. */
export const DEFAULT_ANNUAL_LEAVE_DAYS = 30;
export const MAX_PROBATION_MONTHS = 6;
export const MAX_NON_COMPETE_MONTHS = 24;
/** Days before the end of probation that HR is told. */
export const PROBATION_ALERT_DAYS = 14;
/** An ended probation is still reported for this many days, so old records do not flood the inbox. */
const PROBATION_GRACE_DAYS = 7;
/** Weekdays as the screens number them: Sunday = 0 … Saturday = 6. */
export const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const TARGET_PERIODS: SalesTargetTerm['period'][] = ['monthly', 'quarterly', 'yearly'];

const toDate = (day: string) => {
  const [y, m, d] = dayOf(day).split('-').map(Number);
  return new Date(y, m - 1, d);
};
const pad = (n: number) => String(n).padStart(2, '0');
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The last day on probation: hire date + months (a short month ends on its last day); none without a probation. */
export function probationEnd(hireDate: string, months?: number): string | undefined {
  return months ? toDay(addMonths(toDate(hireDate), months)) : undefined;
}

/** The days that are not company working days (Settings › Service); Sunday when every day is a working day. */
export function companyRestDays(workingDays: readonly number[]): Weekday[] {
  const rest = WEEKDAYS.filter((_, i) => !workingDays.includes(i));
  return rest.length ? rest : ['sun'];
}

/** The profile as read: the derived probation end and the defaults for terms not on file. */
export function withContractTerms(p: EmployeeProfile, workingDays: readonly number[]): EmployeeProfile {
  return {
    ...p,
    probationEnd: probationEnd(p.hireDate, p.probationMonths),
    noticeDays: p.noticeDays ?? DEFAULT_NOTICE_DAYS,
    weeklyRestDays: p.weeklyRestDays?.length ? p.weeklyRestDays : companyRestDays(workingDays)
  };
}

/**
 * What a reader outside HR and Accounts gets: no MOHRE number; the sales target (pay-related) only for the Sales
 * Manager of the employee's team.
 */
export function contractTermsFor(p: EmployeeProfile, seesTarget: boolean): EmployeeProfile {
  return { ...p, mohreTransactionNo: undefined, salesTarget: seesTarget ? p.salesTarget : undefined };
}

export interface ContractTermsInput {
  probationMonths?: number | null;
  noticeDays?: number | null;
  mohreTransactionNo?: string | null;
  annualLeaveDays?: number | null;
  weeklyRestDays?: Weekday[] | null;
  nonCompeteMonths?: number | null;
  salesTarget?: SalesTargetTerm | null;
}

const whole = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

/** The profile fields of the terms sent, checked; a term left out keeps what is on file, null clears it. */
export function contractTermsPatch(input: ContractTermsInput): Partial<EmployeeProfile> {
  const out: Partial<EmployeeProfile> = {};
  const has = (k: keyof ContractTermsInput) => input[k] !== undefined;
  if (has('probationMonths')) {
    const v = input.probationMonths;
    if (v != null && !whole(v, 0, MAX_PROBATION_MONTHS)) throw new Error('hr.terms.err.probation');
    out.probationMonths = v ?? undefined;
  }
  if (has('noticeDays')) {
    const v = input.noticeDays;
    if (v != null && !whole(v, 0, 365)) throw new Error('hr.terms.err.days');
    out.noticeDays = v ?? DEFAULT_NOTICE_DAYS;
  }
  if (has('mohreTransactionNo')) {
    const v = (input.mohreTransactionNo ?? '').trim().toUpperCase();
    if (v && !/^[A-Z0-9]{1,30}$/.test(v)) throw new Error('hr.terms.err.mohre');
    out.mohreTransactionNo = v || undefined;
  }
  if (has('annualLeaveDays')) {
    const v = input.annualLeaveDays;
    if (v != null && !whole(v, 0, 365)) throw new Error('hr.terms.err.days');
    out.annualLeaveDays = v ?? undefined;
  }
  if (has('weeklyRestDays')) {
    const days = WEEKDAYS.filter((d) => (input.weeklyRestDays ?? []).includes(d));
    if (days.length === 7) throw new Error('hr.terms.err.restDays');
    out.weeklyRestDays = days.length ? days : undefined;
  }
  if (has('nonCompeteMonths')) {
    const v = input.nonCompeteMonths;
    if (v != null && !whole(v, 0, MAX_NON_COMPETE_MONTHS)) throw new Error('hr.terms.err.nonCompete');
    out.nonCompeteMonths = v ?? undefined;
  }
  if (has('salesTarget')) {
    const t = input.salesTarget;
    if (t && (!(t.amount > 0) || t.amount > 1_000_000_000 || !TARGET_PERIODS.includes(t.period)))
      throw new Error('hr.terms.err.target');
    out.salesTarget = t ? { amount: Math.round(t.amount * 100) / 100, period: t.period } : undefined;
  }
  return out;
}

/** Annual leave days a year for the employee: their contract's when set, else the leave type's. */
export const leaveDaysFor = (type: { id: string; days: number | null }, p: Pick<EmployeeProfile, 'annualLeaveDays'>) =>
  type.id === 'annual' && p.annualLeaveDays != null ? p.annualLeaveDays : type.days;

export type ProbationAlert = Omit<AppNotification, 'id' | 'read' | 'recipientId'> & { key: string };

/**
 * The end of probation, to HR: 14 days before and on the day it ends, once each (the key holds the end date and the
 * stage). Days count on the business calendar; an ended probation is reported for a week at most.
 */
export function probationAlerts(
  profiles: EmployeeProfile[],
  now: Date,
  nameOf: (employeeId: string) => L | undefined
): ProbationAlert[] {
  const today = toDate(dayOf(now.toISOString()));
  return profiles.flatMap((p) => {
    const end = p.leaveDate ? undefined : probationEnd(p.hireDate, p.probationMonths);
    if (!end) return [];
    const left = differenceInCalendarDays(toDate(end), today);
    if (left > PROBATION_ALERT_DAYS || left < -PROBATION_GRACE_DAYS) return [];
    const stage = left <= 0 ? 0 : PROBATION_ALERT_DAYS;
    const person = nameOf(p.employeeId) ?? { en: p.employeeId, ar: p.employeeId };
    return [
      {
        key: `probation-${p.employeeId}-${end}-${stage}`,
        type: stage === 0 ? 'overdue' : 'sla',
        dept: 'hr',
        title:
          stage === 0
            ? { en: `Probation ended: ${person.en}`, ar: `انتهت فترة التجربة: ${person.ar}` }
            : {
                en: `Probation ends in ${left} days: ${person.en}`,
                ar: `تنتهي فترة التجربة خلال ${left} يومًا: ${person.ar}`
              },
        body: {
          en: `On probation until ${end} · confirm or end the contract`,
          ar: `تحت التجربة حتى ${end} · ثبّت العقد أو أنهِه`
        },
        link: `/hr/employees/${encodeURIComponent(p.employeeId)}?tab=job`,
        time: now.toISOString()
      }
    ];
  });
}
