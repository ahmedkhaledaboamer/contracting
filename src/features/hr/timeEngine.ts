import type { DeptId } from '../../types/domain';
import type { EmployeeProfile } from '../../types/backoffice';
import type {
  AttendanceRequest,
  FleetCosts,
  OvertimeCompensation,
  OvertimeEntry,
  OvertimeKind,
  Shift,
  TimePolicy,
  TimePolicyInput,
  Vehicle,
  VehicleDetails,
  VehicleViolation,
  WorkPlace
} from '../../types/time';
import { overtimeKinds } from '../../types/time';
import {
  attendance,
  attendanceRequests,
  companyAssets,
  hrPolicy,
  leaveRequests,
  overtimeEntries,
  payrollDeductions,
  profileOf,
  profiles,
  timePolicy,
  vehicleDetails,
  vehicleHandovers,
  vehicleViolations
} from '../../data/hr';
import { roleOfUser } from '../../lib/permissions';
import { employeeById } from '../../data/employees';
import { store } from '../../store';
import { pushNotification } from '../../store/notificationsSlice';
import { businessDay } from '../../utils/periods';
import { assignAsset, correctAttendance, returnAsset } from '../backoffice/engine';
import { must, nextSerial } from '../engineUtils';
import { auditSensitive } from '../security/audit';
import { canCorrectAttendance } from './attendanceCorrection';
import { leaveDaysFor } from './contractTerms';
import { addDeduction } from './payEngine';
import { openMonth, termsFor } from './payLines';
import { missingPunch, ruleFor, shiftOn, statusOf } from './timeRules';

/**
 * Attendance rules and requests, leave balances, overtime and vehicles (HR-04, HR-06, HR-07, HR-09). Nobody decides
 * their own, and nobody is charged for a vehicle case before it is decided who pays.
 */
const now = () => new Date().toISOString();
const today = () => businessDay(Date.now());
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[a-zA-Z0-9-]{1,40}$/;

function tell(dept: DeptId, en: string, ar: string, link: string) {
  store.dispatch(
    pushNotification({
      id: `n-${nextSerial()}`,
      type: 'approval',
      dept,
      title: { en, ar },
      body: { en: '', ar: '' },
      link,
      time: now(),
      read: false
    })
  );
}

/** HR decides anyone's, the GM / CEO the HR Manager's; never one's own. */
function assertMayDecide(employeeId: string, actorId: string) {
  if (employeeId === actorId) throw new Error('hr.att.ownRecord');
  if (!canCorrectAttendance({ id: actorId, role: roleOfUser(actorId) }, employeeId))
    throw new Error('hr.att.correct.hrOnly');
}
function decision(row: { status: string }, approve: boolean, note: string | undefined): string | undefined {
  if (row.status !== 'pending') throw new Error('hr.pay.err.decided');
  const text = note?.trim() ?? '';
  if (!approve && text.length < 3) throw new Error('hr.attReq.err.reason');
  return text || undefined;
}
const pastDay = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) throw new Error('validation.date');
};
function assertOpenMonth(date: string) {
  if (date.slice(0, 7) < openMonth()) throw new Error('hr.att.payrollClosed');
}

/* ---------- the rules ---------- */

/** What a new hire starts with: the year's days, unless they are earned month by month. */
export const openingBalances = (): Record<string, number> =>
  Object.fromEntries(
    timePolicy.leaveTypes.filter((t) => t.days !== null).map((t) => [t.id, t.accrual === 'monthly' ? 0 : (t.days ?? 0)])
  );

export const leaveType = (id: string) => timePolicy.leaveTypes.find((t) => t.id === id);

function checkedShifts(rows: Shift[]): Shift[] {
  const bad = rows.some(
    (s, i) =>
      !ID.test(s.id) ||
      rows.findIndex((x) => x.id === s.id) !== i ||
      !s.name.en.trim() ||
      !CLOCK.test(s.start) ||
      !CLOCK.test(s.end) ||
      s.start === s.end ||
      !(s.graceMinutes >= 0 && s.graceMinutes <= 240) ||
      !(s.breakMinutes >= 0 && s.breakMinutes <= 480)
  );
  // A shift people are on stays.
  const used = profiles.some((p) => {
    const last = p.shifts?.[p.shifts.length - 1]?.shiftId;
    return last && !rows.some((s) => s.id === last);
  });
  if (bad || used) throw new Error('hr.time.err.shift');
  return rows;
}

function checkedTypes(rows: TimePolicy['leaveTypes']): TimePolicy['leaveTypes'] {
  const bad = rows.some(
    (t, i) =>
      !ID.test(t.id) ||
      rows.findIndex((x) => x.id === t.id) !== i ||
      !t.name.en.trim() ||
      (t.days !== null && !(t.days >= 0 && t.days <= 365)) ||
      (t.carryOver !== null && t.carryOver < 0) ||
      !(t.payPercent >= 0 && t.payPercent <= 100) ||
      (t.days === null && t.accrual !== 'none')
  );
  if (bad || rows.length === 0 || leaveRequests.some((l) => !rows.some((t) => t.id === l.type)))
    throw new Error('hr.time.err.leaveType');
  const [y, m] = today().split('-').map(Number);
  return rows.map((t) => {
    const old = leaveType(t.id);
    if (t.accrual === 'none') return { ...t, since: undefined };
    // Balances on file already hold this month's or year's days: a new accrual starts with the next one.
    const next = t.accrual === 'monthly' ? new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7) : `${y + 1}-01`;
    return { ...t, since: old?.accrual === t.accrual && old.since ? old.since : next };
  });
}

export function setTimePolicy(input: TimePolicyInput, actorId: string): TimePolicy {
  const next: TimePolicy = { ...timePolicy, confirmed: input.confirmed ?? timePolicy.confirmed };
  if (input.rule) {
    const { from, dayDivisor, lateFraction } = input.rule;
    if (from < openMonth()) throw new Error('hr.time.err.month');
    if (!(dayDivisor >= 1 && dayDivisor <= 31) || !(lateFraction >= 0 && lateFraction <= 1))
      throw new Error('hr.time.err.rule');
    next.rules = [...timePolicy.rules.filter((r) => r.from !== from), input.rule].sort((a, b) =>
      a.from.localeCompare(b.from)
    );
  }
  if (input.shifts) next.shifts = checkedShifts(input.shifts);
  if (input.leaveTypes) next.leaveTypes = checkedTypes(input.leaveTypes);
  if (input.overtime) {
    const rates = overtimeKinds.map((k) => input.overtime?.rates[k] ?? -1);
    const { hoursPerDay } = input.overtime;
    if (rates.some((r) => r < 0 || r > 5) || !(hoursPerDay >= 1 && hoursPerDay <= 24))
      throw new Error('hr.time.err.overtime');
    next.overtime = input.overtime;
  }
  Object.assign(timePolicy, next);
  auditSensitive(actorId, 'attendance', 'changed the attendance and leave rules', 'hrTime');
  return timePolicy;
}

/** The shift an employee works from a day on; none: HR gives each day's status. */
export function setShift(employeeId: string, shiftId: string | null, from: string, actorId: string): void {
  const p = must(profileOf(employeeId), 'Profile');
  if (shiftId && !timePolicy.shifts.some((s) => s.id === shiftId)) throw new Error('hr.time.err.shift');
  p.shifts = [...(p.shifts ?? []).filter((s) => s.from !== from), { from, shiftId }].sort((a, b) =>
    a.from.localeCompare(b.from)
  );
  auditSensitive(actorId, 'attendance', 'set the shift', employeeId);
}

const statusFor = (employeeId: string, date: string, checkIn?: string) =>
  statusOf(shiftOn(profileOf(employeeId)?.shifts, timePolicy, date), checkIn);

export const onApprovedLeave = (employeeId: string, date: string): boolean =>
  leaveRequests.some(
    (l) =>
      l.employeeId === employeeId &&
      l.status === 'approved' &&
      l.from.slice(0, 10) <= date.slice(0, 10) &&
      l.to.slice(0, 10) >= date.slice(0, 10)
  );

export const attendanceList = () => attendance.map((a) => (missingPunch(a) ? { ...a, missingPunch: true } : a));

/* ---------- leave balances ---------- */

const accrued = new Set<string>();

/** Days earned this month or year, and the carry-over of a new year; each period once. */
export function accrueLeave(at = today()): void {
  const [year, month] = [at.slice(0, 4), at.slice(0, 7)];
  timePolicy.leaveTypes
    .filter((t) => t.accrual !== 'none' && t.active && month >= (t.since ?? month))
    .forEach((t) =>
      profiles.forEach((p: EmployeeProfile) => {
        if (p.hireDate.slice(0, 10) > at || (p.leaveDate && p.leaveDate < at)) return;
        const once = (period: string) => {
          const key = `${p.employeeId}|${t.id}|${period}`;
          if (accrued.has(key)) return false;
          accrued.add(key);
          return true;
        };
        const newYear = p.hireDate.slice(0, 4) !== year && `${year}-01` >= (t.since ?? '');
        let left = p.balances[t.id] ?? 0;
        if (t.carryOver !== null && newYear && once(`carry-${year}`)) left = Math.min(left, t.carryOver);
        // The contract's annual leave entitlement when HR set one, else the leave type's days.
        const yearDays = leaveDaysFor(t, p) ?? 0;
        if (t.accrual === 'monthly' && once(month)) left += round2(yearDays / 12);
        if (t.accrual === 'yearly' && newYear && once(year)) left += yearDays;
        p.balances[t.id] = round2(left);
      })
    );
}

/** HR adds or takes days, with the reason; never their own. */
export function adjustBalance(id: string, type: string, days: number, reason: string, actorId: string): void {
  if (id === actorId) throw new Error('finance.blocked.ownRequest');
  if ((leaveType(type)?.days ?? null) === null) throw new Error('hr.leave.err.type');
  const p = must(profileOf(id), 'Profile');
  const next = round2((p.balances[type] ?? 0) + days);
  if (!days || next < 0) throw new Error('hr.leave.insufficientBalance');
  p.balances[type] = next;
  auditSensitive(actorId, 'leave', `changed the leave balance: ${reason.trim()}`, id);
}

/* ---------- attendance requests ---------- */

export interface AttendanceAsk {
  date: string;
  checkIn?: string;
  checkOut?: string;
  place?: WorkPlace;
  reason: string;
}

/** One's own day: the times they were there. */
export function askAttendance(input: AttendanceAsk, actorId: string): AttendanceRequest {
  pastDay(input.date);
  if (!input.checkIn && !input.checkOut) throw new Error('hr.attReq.err.times');
  if ([input.checkIn, input.checkOut].some((v) => v && !CLOCK.test(v)))
    throw new Error('attendance.import.invalidTime');
  assertOpenMonth(input.date);
  if (attendanceRequests.some((r) => r.employeeId === actorId && r.date === input.date && r.status === 'pending'))
    throw new Error('hr.attReq.err.pending');
  const row: AttendanceRequest = {
    ...input,
    id: `atr-${nextSerial()}`,
    employeeId: actorId,
    status: 'pending',
    at: now()
  };
  attendanceRequests.unshift(row);
  tell('hr', 'Attendance to review', 'حضور بانتظار المراجعة', '/hr/time');
  return row;
}

/** Accepting it records or corrects the day. */
export function decideAttendanceRequest(
  id: string,
  approve: boolean,
  note: string | undefined,
  actorId: string
): AttendanceRequest {
  const r = must(
    attendanceRequests.find((x) => x.id === id),
    'Request'
  );
  assertMayDecide(r.employeeId, actorId);
  const text = decision(r, approve, note);
  if (approve) {
    assertOpenMonth(r.date);
    const day = attendance.find((a) => a.employeeId === r.employeeId && a.date.slice(0, 10) === r.date);
    const checkIn = r.checkIn ?? day?.checkIn;
    const checkOut = r.checkOut ?? day?.checkOut;
    const status = statusFor(r.employeeId, r.date, checkIn);
    if (!day)
      attendance.unshift({
        id: `att-${nextSerial()}`,
        employeeId: r.employeeId,
        date: new Date(r.date).toISOString(),
        status,
        checkIn,
        checkOut,
        place: r.place,
        source: 'manual',
        deductionStatus: status === 'late' ? 'pending' : 'notApplicable'
      });
    else if (day.status !== status || day.checkIn !== checkIn || day.checkOut !== checkOut)
      correctAttendance(day.id, { status, checkIn, checkOut, reason: r.reason }, actorId);
  }
  Object.assign(r, { status: approve ? 'approved' : 'rejected', decidedBy: actorId, decidedAt: now(), note: text });
  return r;
}

/* ---------- overtime ---------- */

export interface OvertimeInput {
  employeeId: string;
  date: string;
  hours: number;
  kind: OvertimeKind;
  projectId?: string;
  reason: string;
  compensation?: OvertimeCompensation;
}

/** HR-09: the leave type time off in lieu is added to. */
export const COMP_LEAVE_TYPE = 'annual';

/** The pay shows to HR and to whom it is paid. */
export const listOvertime = (actorId: string): OvertimeEntry[] =>
  overtimeEntries.map((e) =>
    roleOfUser(actorId) === 'hrManager' || e.employeeId === actorId ? e : { ...e, amount: undefined }
  );

export function requestOvertime(input: OvertimeInput, actorId: string): OvertimeEntry {
  if (input.employeeId !== actorId && roleOfUser(actorId) !== 'hrManager') throw new Error('hr.leave.ownOnly');
  pastDay(input.date);
  must(profileOf(input.employeeId), 'Profile');
  const day = overtimeEntries.filter(
    (e) => e.employeeId === input.employeeId && e.date === input.date && e.status !== 'rejected'
  );
  if (day.some((e) => e.kind === input.kind)) throw new Error('hr.ot.err.duplicate');
  if (!(input.hours > 0) || day.reduce((s, e) => s + e.hours, input.hours) > 24) throw new Error('hr.ot.err.hours');
  const row: OvertimeEntry = {
    ...input,
    projectId: input.projectId || undefined,
    compensation: input.compensation ?? 'pay',
    id: `ot-${nextSerial()}`,
    by: actorId,
    status: 'pending',
    amount: 0,
    at: now()
  };
  overtimeEntries.unshift(row);
  tell('hr', 'Overtime to approve', 'وقت إضافي بانتظار الاعتماد', '/hr/time');
  return row;
}

/**
 * Approved hours are paid once, by the payroll of their month or the next open one; taken as time off, they add days
 * to the annual leave (hours × the rate of their kind ÷ the hours of a day) and are not paid.
 */
export function decideOvertime(id: string, approve: boolean, note: string | undefined, actorId: string): void {
  const e = must(
    overtimeEntries.find((x) => x.id === id),
    'Overtime'
  );
  assertMayDecide(e.employeeId, actorId);
  const text = decision(e, approve, note);
  if (approve) {
    const month = e.date.slice(0, 7);
    const { hoursPerDay, rates } = timePolicy.overtime;
    const profile = must(profileOf(e.employeeId), 'Profile');
    if (e.compensation === 'timeOff') {
      const days = round2((e.hours * rates[e.kind]) / hoursPerDay);
      profile.balances[COMP_LEAVE_TYPE] = round2((profile.balances[COMP_LEAVE_TYPE] ?? 0) + days);
      Object.assign(e, { payMonth: undefined, amount: 0, leaveDays: days });
    } else {
      const { basic } = termsFor(profile, month);
      const hour = basic / ruleFor(timePolicy, month).dayDivisor / hoursPerDay;
      const open = openMonth();
      Object.assign(e, { payMonth: month > open ? month : open, amount: round2(hour * e.hours * rates[e.kind]) });
    }
  }
  Object.assign(e, { status: approve ? 'approved' : 'rejected', decidedBy: actorId, decidedAt: now(), note: text });
  auditSensitive(actorId, 'attendance', approve ? 'approved overtime' : 'rejected overtime', e.id);
}

/* ---------- vehicles ---------- */

const MANAGEMENT = ['hrManager', 'ceo', 'gm'];
const seesAll = (actorId: string) => [...MANAGEMENT, 'accountant'].includes(roleOfUser(actorId) ?? '');

function vehicle(id: string) {
  const a = must(
    companyAssets.find((x) => x.id === id && x.kind === 'vehicle'),
    'Vehicle'
  );
  if (a.status === 'retired') throw new Error('hr.asset.blocked.retired');
  return a;
}
/** The clock never runs back. */
function setMileage(id: string, km: number): VehicleDetails {
  const d = (vehicleDetails[id] ??= { mileage: 0 });
  if (!(km >= d.mileage)) throw new Error('hr.fleet.err.mileage');
  d.mileage = km;
  return d;
}

/** HR, Accounts and management: every vehicle; anybody else the one they hold. */
export const listVehicles = (actorId: string): Vehicle[] =>
  companyAssets
    .filter((a) => a.kind === 'vehicle' && (seesAll(actorId) || a.employeeId === actorId))
    .map((a) => ({
      ...vehicleDetails[a.id],
      mileage: vehicleDetails[a.id]?.mileage ?? 0,
      id: a.id,
      code: a.code,
      name: a.name,
      employeeId: a.employeeId,
      status: a.status,
      handovers: vehicleHandovers.filter((h) => h.assetId === a.id && (seesAll(actorId) || h.employeeId === actorId))
    }));

export function saveVehicle(id: string, input: VehicleDetails, actorId: string): void {
  vehicle(id);
  Object.assign(setMileage(id, input.mileage), input);
  auditSensitive(actorId, 'employee', 'updated a vehicle', id);
}

export interface HandoverInput {
  employeeId: string;
  mileage: number;
  condition: string;
  /** HR-06: the project it goes out for. */
  projectId?: string;
}

export function handOver(id: string, input: HandoverInput): void {
  if (vehicle(id).status !== 'available') throw new Error('hr.asset.blocked.assigned');
  setMileage(id, input.mileage);
  assignAsset(id, input.employeeId);
  vehicleHandovers.unshift({
    id: `vho-${nextSerial()}`,
    assetId: id,
    employeeId: input.employeeId,
    outAt: now(),
    outKm: input.mileage,
    outCondition: input.condition.trim(),
    ...(input.projectId ? { projectId: input.projectId } : {})
  });
}

export function takeBack(id: string, input: Omit<HandoverInput, 'employeeId'>): void {
  if (vehicle(id).status !== 'assigned') throw new Error('hr.fleet.err.notOut');
  setMileage(id, input.mileage);
  const open = vehicleHandovers.find((h) => h.assetId === id && !h.inAt);
  if (open) Object.assign(open, { inAt: now(), inKm: input.mileage, inCondition: input.condition.trim() });
  returnAsset(id);
}

/* ---------- fines and damage ---------- */

const driverAt = (v: VehicleViolation) =>
  vehicleHandovers.find((h) => h.assetId === v.assetId && h.outAt <= v.at && (!h.inAt || h.inAt > v.at))?.employeeId;
const caseOf = (id: string) =>
  must(
    vehicleViolations.find((v) => v.id === id),
    'Case'
  );

const handoverAt = (v: VehicleViolation) =>
  vehicleHandovers.find((h) => h.assetId === v.assetId && h.outAt <= v.at && (!h.inAt || h.inAt > v.at));

/**
 * HR-06: what the vehicles cost the company (the part of each decided case the company bears), allocated by the pay
 * rules: to the department of whoever had the vehicle, or to the project it was handed over for; else unallocated.
 */
export function fleetCosts(from?: string, to?: string): FleetCosts {
  const by = hrPolicy.fleetCostBy;
  const rows = new Map<string, { key: string; amount: number; cases: number }>();
  vehicleViolations
    .filter((v) => v.status === 'decided' && (!from || v.at.slice(0, 10) >= from) && (!to || v.at.slice(0, 10) <= to))
    .forEach((v) => {
      const company = round2(v.amount - v.employeeAmount);
      if (company <= 0) return;
      const held = handoverAt(v);
      const key =
        (by === 'project' ? held?.projectId : employeeById[v.driverId ?? held?.employeeId ?? '']?.dept) ??
        'unallocated';
      const row = rows.get(key) ?? { key, amount: 0, cases: 0 };
      rows.set(key, { key, amount: round2(row.amount + company), cases: row.cases + 1 });
    });
  const list = [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
  return { by, rows: list, total: round2(list.reduce((s, r) => s + r.amount, 0)) };
}

/** HR and management: every case, with who had the vehicle; anybody else what they were charged. */
export const listViolations = (actorId: string): VehicleViolation[] =>
  vehicleViolations
    .filter((v) => seesAll(actorId) || (v.driverId === actorId && v.employeeAmount > 0))
    .map((v) =>
      v.status === 'pending' && MANAGEMENT.includes(roleOfUser(actorId) ?? '')
        ? { ...v, suggestedDriverId: driverAt(v) }
        : v
    );

export type ViolationInput = Pick<
  VehicleViolation,
  'assetId' | 'kind' | 'at' | 'amount' | 'reference' | 'description' | 'evidence'
>;

export function recordViolation(input: ViolationInput, actorId: string): VehicleViolation {
  vehicle(input.assetId);
  if (input.at > now()) throw new Error('validation.date');
  if (!(input.amount > 0)) throw new Error('validation.invalid');
  const v: VehicleViolation = {
    ...input,
    amount: round2(input.amount),
    id: `vio-${nextSerial()}`,
    by: actorId,
    status: 'pending',
    employeeAmount: 0
  };
  vehicleViolations.unshift(v);
  auditSensitive(actorId, 'employee', 'recorded a vehicle case', v.id);
  tell('management', 'Vehicle case to decide', 'مخالفة مركبة بانتظار القرار', '/hr/fleet');
  return v;
}

export interface ViolationDecision {
  party: 'company' | 'employee' | 'shared' | 'dropped';
  driverId?: string;
  employeeAmount?: number;
  reason: string;
}

/** Who pays: the company, the driver, or both; or the case is dropped. */
export function decideViolation(id: string, input: ViolationDecision, actorId: string): VehicleViolation {
  const v = caseOf(id);
  if (v.status !== 'pending') throw new Error('hr.pay.err.decided');
  if (v.by === actorId || input.driverId === actorId) throw new Error('hr.fleet.err.own');
  const { party } = input;
  if ((party === 'employee' || party === 'shared') && !input.driverId) throw new Error('hr.fleet.err.driver');
  const part = party === 'employee' ? v.amount : party === 'shared' ? round2(input.employeeAmount ?? 0) : 0;
  if (party === 'shared' && !(part > 0 && part < v.amount)) throw new Error('hr.fleet.err.share');
  Object.assign(v, {
    status: party === 'dropped' ? 'dropped' : 'decided',
    party: party === 'dropped' ? undefined : party,
    driverId: input.driverId || undefined,
    employeeAmount: part,
    decidedBy: actorId,
    decidedAt: now(),
    note: input.reason.trim()
  });
  auditSensitive(actorId, 'employee', `decided a vehicle case: ${party}`, v.id);
  return v;
}

export interface RecoverInput {
  type: string;
  month: string;
  installments?: number;
}

/** HR asks for the employee's part as a deduction, which is approved like any other; once. */
export function recoverViolation(id: string, input: RecoverInput, actorId: string): VehicleViolation {
  const v = caseOf(id);
  const before = payrollDeductions.find((d) => d.id === v.deductionId);
  if (v.status !== 'decided' || !v.driverId || v.employeeAmount <= 0 || (before && before.status !== 'rejected'))
    throw new Error('hr.fleet.err.recovered');
  v.deductionId = addDeduction(
    {
      ...input,
      employeeId: v.driverId,
      amount: v.employeeAmount,
      reason: `${v.kind} ${v.reference ?? ''}: ${v.description}`,
      evidence: v.evidence
    },
    actorId
  ).id;
  return v;
}

/** What the company paid the authority: a record apart from who bears it. */
export function payViolation(id: string, date: string, reference: string, actorId: string): VehicleViolation {
  const v = caseOf(id);
  if (v.paid || v.status === 'dropped') throw new Error('hr.fleet.err.paid');
  pastDay(date);
  v.paid = { date, reference: reference.trim(), by: actorId };
  return v;
}
