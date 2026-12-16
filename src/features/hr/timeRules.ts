import type { AttendanceStatus, EmployeeProfile, LeaveRequest } from '../../types/backoffice';
import type { Shift, TimePolicy, TimeRule } from '../../types/time';

/** The attendance and leave rules the screens and the mock share (HR-04, HR-07). */
export const ruleFor = (policy: Pick<TimePolicy, 'rules'>, month: string): TimeRule =>
  policy.rules.filter((r) => r.from <= month).pop() ?? policy.rules[0];

/** The shift an employee is on that day, when they have one. */
export function shiftOn(
  shifts: EmployeeProfile['shifts'],
  policy: Pick<TimePolicy, 'shifts'>,
  date: string
): Shift | undefined {
  const at = [...(shifts ?? [])].reverse().find((s) => s.from <= date.slice(0, 10));
  return policy.shifts.find((s) => s.id === at?.shiftId);
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Late after the start of the shift and its grace; without a shift nobody is late by the clock. */
export function statusOf(
  shift: Pick<Shift, 'start' | 'end' | 'graceMinutes'> | undefined,
  checkIn?: string
): AttendanceStatus {
  if (!shift || !checkIn) return 'present';
  const [start, end] = [minutes(shift.start), minutes(shift.end)];
  let at = minutes(checkIn);
  // A shift over midnight: arriving after it is arriving that much later.
  if (end < start && at < end) at += 1440;
  return at > start + shift.graceMinutes ? 'late' : 'present';
}

/** In without out, or out without in: to correct, never an absence. */
export const missingPunch = (r: { status: AttendanceStatus; checkIn?: string; checkOut?: string }): boolean =>
  (r.status === 'present' || r.status === 'late') && Boolean(r.checkIn) !== Boolean(r.checkOut);

/** Colleagues (the same manager, or that manager) off in the same days; a warning only. */
export function leaveConflicts(
  request: Pick<LeaveRequest, 'id' | 'employeeId' | 'from' | 'to'>,
  requests: LeaveRequest[],
  managerOf: (id: string) => string | undefined
): LeaveRequest[] {
  const manager = managerOf(request.employeeId);
  return requests.filter(
    (r) =>
      r.id !== request.id &&
      r.employeeId !== request.employeeId &&
      (r.status === 'approved' || r.status === 'pending') &&
      r.from.slice(0, 10) <= request.to.slice(0, 10) &&
      r.to.slice(0, 10) >= request.from.slice(0, 10) &&
      ((manager !== undefined && managerOf(r.employeeId) === manager) ||
        r.employeeId === manager ||
        managerOf(r.employeeId) === request.employeeId)
  );
}
