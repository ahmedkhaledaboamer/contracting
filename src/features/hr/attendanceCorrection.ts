import { roles } from '../../lib/permissions';
import type { RoleId } from '../../types/domain';
import type { AttendanceRecord, AttendanceStatus, AttendanceValues } from '../../types/backoffice';

/** Only the HR Manager records attendance by hand, imports it, or corrects a recorded day. */
export const canRecordAttendance = (role: RoleId | undefined): boolean => role === 'hrManager';

/** HR corrects days and decides deductions; the GM / CEO only for the HR Manager's own days. Never one's own. */
export const canCorrectAttendance = (actor: { id: string; role?: RoleId }, employeeId: string): boolean =>
  actor.id !== employeeId &&
  (canRecordAttendance(actor.role) ||
    ((actor.role === 'ceo' || actor.role === 'gm') &&
      roles.some((r) => r.userId === employeeId && r.id === 'hrManager')));

export interface AttendanceCorrectionInput {
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  reason: string;
}

const statuses: AttendanceStatus[] = ['present', 'late', 'absent', 'leave'];
const timeOk = (value?: string) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const valuesOf = (record: Pick<AttendanceRecord, 'status' | 'checkIn' | 'checkOut'>): AttendanceValues => ({
  status: record.status,
  checkIn: record.checkIn || undefined,
  checkOut: record.checkOut || undefined
});
const same = (a: AttendanceValues, b: AttendanceValues) =>
  a.status === b.status && (a.checkIn ?? '') === (b.checkIn ?? '') && (a.checkOut ?? '') === (b.checkOut ?? '');

/**
 * Corrects one attendance day (see canCorrectAttendance), with a reason; the first recorded values are kept in `original` and every
 * correction is added to the record's history. A day that becomes late or absent waits for HR to approve the payroll
 * deduction again; a day that is no longer late or absent has no deduction.
 */
export function correctAttendanceRecord(
  record: AttendanceRecord,
  input: AttendanceCorrectionInput,
  role: RoleId | undefined,
  actorId: string,
  at: string
): AttendanceRecord {
  if (record.employeeId === actorId) throw new Error('hr.att.ownRecord');
  if (!canCorrectAttendance({ id: actorId, role }, record.employeeId)) throw new Error('hr.att.correct.hrOnly');
  const reason = input.reason?.trim() ?? '';
  if (!reason) throw new Error('hr.att.correct.reasonRequired');
  if (!statuses.includes(input.status)) throw new Error('attendance.import.invalidStatus');
  if (!timeOk(input.checkIn) || !timeOk(input.checkOut)) throw new Error('attendance.import.invalidTime');
  const before = valuesOf(record);
  const after = valuesOf(input);
  if (same(before, after)) throw new Error('hr.att.correct.noChange');
  const deducted = after.status === 'late' || after.status === 'absent';
  return {
    ...record,
    ...after,
    original: record.original ?? before,
    corrections: [...(record.corrections ?? []), { at, by: actorId, reason, before, after }],
    deductionStatus: deducted ? 'pending' : 'notApplicable',
    deductionApprovedBy: undefined
  };
}
