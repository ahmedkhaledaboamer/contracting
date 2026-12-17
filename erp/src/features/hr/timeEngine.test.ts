import { describe, expect, it } from 'vitest';
import {
  attendance,
  companyAssets,
  hrPolicy,
  leaveRequests,
  payrollDeductions,
  profileOf,
  timePolicy
} from '../../data/hr';
import { employeeById } from '../../data/employees';
import { mayCall, roleMayCall } from '../../lib/accessPolicy';
import type { AppNotification } from '../../types/domain';
import type { LeaveRequest } from '../../types/backoffice';
import { computeAutomaticAlerts } from '../alerts/engine';
import { addAttendanceRecords, decideLeave, requestLeave } from '../backoffice/engine';
import { previewAttendanceImport } from './attendanceImport';
import { openMonth, payrollInputs } from './payLines';
import {
  accrueLeave,
  adjustBalance,
  askAttendance,
  decideAttendanceRequest,
  decideOvertime,
  decideViolation,
  fleetCosts,
  handOver,
  listOvertime,
  listVehicles,
  listViolations,
  payViolation,
  recordViolation,
  recoverViolation,
  requestOvertime,
  saveVehicle,
  setShift,
  setTimePolicy,
  takeBack
} from './timeEngine';
import { leaveConflicts, missingPunch, ruleFor, statusOf } from './timeRules';

const [HR, GM, ENG, OTHER] = ['emp-15', 'emp-2', 'emp-4', 'emp-5'];
const proof = { name: 'fine.pdf', type: 'application/pdf', size: 9, dataUrl: 'data:application/pdf;base64,AAAA' };
/** A day of the open payroll month that is not after today. */
const today = new Date().toISOString().slice(0, 10);
const nextMonthDay = (d: string) => {
  const [y, m] = openMonth().split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 8) + d;
};

describe('attendance rules', () => {
  it('keeps what the system did until HR changes it, from an open month on', () => {
    expect(timePolicy).toMatchObject({ confirmed: false, shifts: [] });
    expect(ruleFor(timePolicy, openMonth())).toMatchObject({ dayDivisor: 30, lateFraction: 0.25 });
    expect(() => setTimePolicy({ rule: { from: '2020-01', dayDivisor: 26, lateFraction: 0 } }, HR)).toThrow(
      'hr.time.err.month'
    );
    expect(() => setTimePolicy({ rule: { from: openMonth(), dayDivisor: 0, lateFraction: 0 } }, HR)).toThrow(
      'hr.time.err.rule'
    );
    setTimePolicy({ rule: { from: openMonth(), dayDivisor: 26, lateFraction: 0.5 } }, HR);
    expect(ruleFor(timePolicy, openMonth()).dayDivisor).toBe(26);
    expect(ruleFor(timePolicy, '2020-01').dayDivisor).toBe(30);
    expect(mayCall('salesEngineer', 'hr', 'setTimePolicy', false)).toBe(false);
  });

  it('reads the status from the shift; a missing punch is never an absence', () => {
    const day = { start: '08:00', end: '17:00', graceMinutes: 10 };
    expect(['08:10', '08:11', undefined].map((x) => statusOf(day, x))).toEqual(['present', 'late', 'present']);
    const night = { start: '22:00', end: '06:00', graceMinutes: 0 };
    expect(['21:50', '23:00', '00:30'].map((x) => statusOf(night, x))).toEqual(['present', 'late', 'late']);
    expect(missingPunch({ status: 'present', checkIn: '08:00' })).toBe(true);

    const mapping = { employee: 'e', date: 'd', checkIn: 'i', checkOut: 'o', status: 's' };
    const staff = [{ id: ENG, email: '' }];
    const { rows } = previewAttendanceImport(
      'e,d,i,o,s\nemp-4,2026-01-05,09:00,17:00,\nemp-4,2026-01-06,,,',
      mapping,
      staff,
      'excel',
      [],
      (_e, _d, at) => statusOf(day, at)
    );
    expect(rows[0].record?.status).toBe('late');
    expect(rows[1].errors).toContain('attendance.import.invalidStatus');
  });

  it('keeps a shift people are on', () => {
    const shift = {
      id: 'day',
      name: { en: 'Day', ar: 'صباحي' },
      start: '08:00',
      end: '17:00',
      graceMinutes: 0,
      breakMinutes: 0,
      days: [1]
    };
    setTimePolicy({ shifts: [shift] }, HR);
    setShift(ENG, 'day', today, HR);
    expect(() => setTimePolicy({ shifts: [] }, HR)).toThrow('hr.time.err.shift');
    setShift(ENG, null, today, HR);
    setTimePolicy({ shifts: [] }, HR);
  });

  it('decides an attendance request by HR, never by whoever asked', () => {
    if (today.slice(0, 7) < openMonth()) return;
    const before = attendance.filter((a) => a.employeeId === ENG && a.date.slice(0, 10) === today).length;
    expect(() => askAttendance({ date: today, reason: 'Forgot' }, ENG)).toThrow('hr.attReq.err.times');
    const r = askAttendance({ date: today, checkIn: '08:00', checkOut: '17:00', reason: 'Forgot' }, ENG);
    expect(() => askAttendance({ date: today, checkIn: '08:00', reason: 'Again' }, ENG)).toThrow(
      'hr.attReq.err.pending'
    );
    expect(() => decideAttendanceRequest(r.id, true, undefined, ENG)).toThrow('hr.att.ownRecord');
    expect(() => decideAttendanceRequest(r.id, true, undefined, OTHER)).toThrow('hr.att.correct.hrOnly');
    expect(() => decideAttendanceRequest(r.id, false, '', HR)).toThrow('hr.attReq.err.reason');
    decideAttendanceRequest(r.id, true, undefined, HR);
    const day = attendance.filter((a) => a.employeeId === ENG && a.date.slice(0, 10) === today);
    expect(day).toHaveLength(Math.max(1, before));
    expect(day[0].checkIn).toBe('08:00');
  });
});

describe('leave types', () => {
  it('takes unpaid days off the pay of their month, and refuses an absence on leave', () => {
    const ask = (type: string, from: string, days: number) =>
      requestLeave({
        employeeId: OTHER,
        type,
        from: `${from}T00:00:00.000Z`,
        to: new Date(new Date(from).getTime() + (days - 1) * 86_400_000).toISOString(),
        days
      });
    expect(() => ask('marriage', nextMonthDay('02'), 1)).toThrow('hr.leave.err.type');
    const row = ask('unpaid', nextMonthDay('02'), 3);
    row.approvalStage = 'hr';
    decideLeave(row.id, true, HR, 'hrManager');
    expect(row).toMatchObject({ status: 'approved', payPercent: 0 });
    expect(payrollInputs(nextMonthDay('02').slice(0, 7))[OTHER].unpaidDays).toBe(3);
    expect(() =>
      addAttendanceRecords([{ employeeId: OTHER, date: `${nextMonthDay('03')}T00:00:00.000Z`, status: 'absent' }], HR)
    ).toThrow('hr.att.onLeave');
    expect(() => setTimePolicy({ leaveTypes: timePolicy.leaveTypes.filter((x) => x.id !== 'unpaid') }, HR)).toThrow(
      'hr.time.err.leaveType'
    );
  });

  it('earns days once a period and carries up to the limit', () => {
    const p = profileOf(ENG)!;
    p.hireDate = '2020-01-01';
    p.balances.annual = 10;
    const was = timePolicy.leaveTypes;
    setTimePolicy(
      { leaveTypes: was.map((x) => (x.id === 'annual' ? { ...x, days: 24, accrual: 'monthly', carryOver: 5 } : x)) },
      HR
    );
    accrueLeave();
    expect(p.balances.annual).toBe(10);
    const year = Number(today.slice(0, 4)) + 2;
    accrueLeave(`${year}-01-03`);
    accrueLeave(`${year}-01-04`);
    expect(p.balances.annual).toBe(7);
    setTimePolicy({ leaveTypes: was }, HR);
    expect(() => adjustBalance(HR, 'annual', 5, 'Mine', HR)).toThrow('finance.blocked.ownRequest');
    expect(() => adjustBalance(ENG, 'annual', -50, 'Wrong', HR)).toThrow('hr.leave.insufficientBalance');
    adjustBalance(ENG, 'annual', 1.5, 'Right', HR);
    expect(p.balances.annual).toBe(8.5);
  });

  it('warns of colleagues off in the same days', () => {
    const of = (
      id: string,
      employeeId: string,
      from: string,
      to: string,
      status: LeaveRequest['status'] = 'approved'
    ) => ({ id, code: id, employeeId, type: 'annual', from, to, days: 1, status }) as LeaveRequest;
    const rows = [
      of('b', 'b', '2027-01-02', '2027-01-03'),
      of('c', 'c', '2027-01-03', '2027-01-03', 'rejected'),
      of('d', 'd', '2027-01-03', '2027-01-03')
    ];
    const manager: Record<string, string> = { a: 'm', b: 'm', c: 'm', d: 'x' };
    expect(
      leaveConflicts(of('a', 'a', '2027-01-03', '2027-01-05'), [...rows, ...leaveRequests], (id) => manager[id]).map(
        (r) => r.id
      )
    ).toEqual(['b']);
  });
});

describe('overtime', () => {
  it('pays approved hours once, and shows the pay to HR and its owner', () => {
    setTimePolicy({ overtime: { hoursPerDay: 8, rates: { day: 1.5, night: 2, rest: 2, holiday: 2 } } }, HR);
    const input = { employeeId: ENG, date: today, hours: 2, kind: 'day' as const, reason: 'Handover' };
    expect(() => requestOvertime(input, OTHER)).toThrow('hr.leave.ownOnly');
    const e = requestOvertime(input, ENG);
    expect(() => requestOvertime(input, ENG)).toThrow('hr.ot.err.duplicate');
    expect(() => requestOvertime({ ...input, kind: 'night', hours: 23 }, ENG)).toThrow('hr.ot.err.hours');
    expect(() => decideOvertime(e.id, true, undefined, ENG)).toThrow('hr.att.ownRecord');
    decideOvertime(e.id, true, undefined, HR);
    expect(() => decideOvertime(e.id, true, undefined, HR)).toThrow('hr.pay.err.decided');
    expect(e.amount).toBeGreaterThan(0);
    expect(payrollInputs(e.payMonth!)[ENG].overtime).toBe(e.amount);
    expect(listOvertime(GM).find((x) => x.id === e.id)?.amount).toBeUndefined();
    expect(listOvertime(ENG).find((x) => x.id === e.id)?.amount).toBe(e.amount);

    // HR-09: taken as time off, the hours add annual leave days instead of pay (4 h × 2 ÷ 8 = 1 day).
    const before = profileOf(ENG)!.balances.annual ?? 0;
    const off = requestOvertime({ ...input, kind: 'rest', hours: 4, compensation: 'timeOff' }, ENG);
    decideOvertime(off.id, true, undefined, HR);
    expect([off.leaveDays, off.amount, off.payMonth]).toEqual([1, 0, undefined]);
    expect(profileOf(ENG)!.balances.annual).toBe(before + 1);
    expect(payrollInputs(e.payMonth!)[ENG].overtime).toBe(e.amount);
  });
});

describe('vehicles', () => {
  const car = companyAssets.find((a) => a.kind === 'vehicle' && a.status === 'available')!;

  it('change hands with their mileage, and remind HR', () => {
    const km = listVehicles(HR).find((v) => v.id === car.id)!.mileage;
    expect(() => handOver(car.id, { employeeId: ENG, mileage: km - 1, condition: 'Good' })).toThrow(
      'hr.fleet.err.mileage'
    );
    handOver(car.id, { employeeId: ENG, mileage: km, condition: 'Good' });
    expect(listVehicles(ENG).map((v) => v.id)).toContain(car.id);
    expect(listVehicles('emp-16').map((v) => v.id)).not.toContain(car.id);
    takeBack(car.id, { mileage: km + 5, condition: 'Good' });
    expect(() => takeBack(car.id, { mileage: km + 5, condition: 'Good' })).toThrow('hr.fleet.err.notOut');
    saveVehicle(car.id, { mileage: km + 5, serviceKm: km }, HR);

    const notifications: AppNotification[] = [];
    const empty = { tasks: [], projects: [], invoices: [], amcs: [], leads: [], leaves: [] };
    const vehicles = [{ ...car, mileage: 10, serviceKm: 5, licenceExpiry: '2020-01-01' }];
    computeAutomaticAlerts({ ...empty, notifications, vehicles });
    computeAutomaticAlerts({ ...empty, notifications, vehicles });
    expect(notifications.map((n) => n.recipientId)).toEqual([HR, HR]);
  });

  it('charge nobody before it is decided, then once and through payroll', () => {
    handOver(car.id, { employeeId: ENG, mileage: 999_999, condition: 'Good' });
    const v = recordViolation(
      {
        assetId: car.id,
        kind: 'traffic',
        at: new Date().toISOString(),
        amount: 600,
        description: 'Speeding',
        evidence: proof
      },
      HR
    );
    expect(listViolations(GM).find((x) => x.id === v.id)?.suggestedDriverId).toBe(ENG);
    expect(listViolations(ENG)).toEqual([]);
    const recover = () => recoverViolation(v.id, { type: 'fine', month: openMonth() }, HR);
    expect(recover).toThrow('hr.fleet.err.recovered');
    expect(() => decideViolation(v.id, { party: 'company', reason: 'Work' }, HR)).toThrow('hr.fleet.err.own');
    expect(() => decideViolation(v.id, { party: 'employee', reason: 'His' }, GM)).toThrow('hr.fleet.err.driver');
    expect(() => decideViolation(v.id, { party: 'employee', driverId: GM, reason: 'Mine' }, GM)).toThrow(
      'hr.fleet.err.own'
    );
    expect(() =>
      decideViolation(v.id, { party: 'shared', driverId: ENG, employeeAmount: 600, reason: 'Half' }, GM)
    ).toThrow('hr.fleet.err.share');
    decideViolation(v.id, { party: 'shared', driverId: ENG, employeeAmount: 200, reason: 'Half' }, GM);
    recover();
    const d = payrollDeductions.find((x) => x.id === v.deductionId)!;
    expect(d).toMatchObject({ employeeId: ENG, amount: 200, status: 'pending' });
    expect(recover).toThrow('hr.fleet.err.recovered');
    d.status = 'rejected';
    recover();
    expect(listViolations(ENG)).toHaveLength(1);
    payViolation(v.id, today, 'RTA-1', 'emp-13');
    expect(() => payViolation(v.id, today, 'RTA-1', 'emp-13')).toThrow('hr.fleet.err.paid');

    // HR-06: the company bears 400 of the 600; by the pay rules, the driver's department, or the project.
    const own = (c: ReturnType<typeof fleetCosts>) => c.rows.find((r) => r.key === employeeById[ENG].dept)?.amount;
    const before = own(fleetCosts()) ?? 0;
    expect(roleMayCall('salesEngineer', 'hr', 'fleetCosts', false)).toBe(false);
    hrPolicy.fleetCostBy = 'project';
    expect(fleetCosts().by).toBe('project');
    expect(fleetCosts().rows.some((r) => r.key === employeeById[ENG].dept)).toBe(false);
    hrPolicy.fleetCostBy = 'department';
    expect(before).toBeGreaterThanOrEqual(400);
  });

  it('lets only HR record and only the GM or CEO decide', () => {
    expect(roleMayCall('hrManager', 'hr', 'addViolation', false)).toBe(true);
    expect(roleMayCall('accountant', 'hr', 'addViolation', false)).toBe(false);
    expect(roleMayCall('hrManager', 'hr', 'decideViolation', false)).toBe(false);
    expect(roleMayCall('gm', 'hr', 'decideViolation', false)).toBe(true);
  });
});
