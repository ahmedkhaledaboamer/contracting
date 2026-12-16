import type { AttendanceRecord, AttendanceSource } from '../../types/backoffice';
import { roleOfUser } from '../../lib/permissions';
import { canCorrectAttendance } from './attendanceCorrection';
import { excelSerialDate, excelSerialTime, parseCsv } from '../../lib/readSpreadsheet';

/** Where the imported rows came from: a biometric device export, an Excel workbook or a CSV file. */
export type AttendanceImportSource = Exclude<AttendanceSource, 'manual'>;
export interface AttendanceColumnMapping {
  employee: string;
  date: string;
  checkIn: string;
  checkOut: string;
  status: string;
}
interface AttendanceImportRow {
  row: number;
  raw: Record<string, string>;
  record?: Omit<AttendanceRecord, 'id'>;
  errors: string[];
  /** Same employee and day as an earlier row in the file or a record already on file; not imported. */
  duplicate?: 'inFile' | 'existing';
}
export interface AttendanceImportPreview {
  rows: AttendanceImportRow[];
  valid: number;
  rejected: number;
  duplicates: number;
}

const isoDate = (value: string) => {
  const date = new Date(excelSerialDate(value) ?? value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
/** Excel stores times as day fractions and may add seconds; both become HH:mm. */
const normaliseTime = (value: string) =>
  excelSerialTime(value) ?? value.replace(/^(\d):/, '0$1:').replace(/^(\d\d:\d\d):\d\d$/, '$1');
const timeOk = (value: string) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const dayKey = (employeeId: string, date: string) => `${employeeId}|${date.slice(0, 10)}`;

/**
 * Validates every row before anything is saved. `input` is CSV text or rows already read from a workbook
 * (header row first). A row for an employee and day already on file, or repeating an earlier row, is a duplicate.
 */
export function previewAttendanceImport(
  input: string | string[][],
  mapping: AttendanceColumnMapping,
  employees: { id: string; email: string }[],
  source: AttendanceImportSource,
  existing: Pick<AttendanceRecord, 'employeeId' | 'date'>[] = [],
  /** The status of a row that gives none, by its clock times and the shift. */
  statusFor: (employeeId: string, date: string, checkIn?: string) => AttendanceRecord['status'] = () => 'present'
): AttendanceImportPreview {
  const table = typeof input === 'string' ? parseCsv(input) : input;
  if (table.length < 2) return { rows: [], valid: 0, rejected: 0, duplicates: 0 };
  const headers = table[0].map((header) => header.trim());
  const onFile = new Set(existing.map((row) => dayKey(row.employeeId, row.date)));
  const seen = new Set<string>();
  const rows = table.slice(1).map((values, index): AttendanceImportRow => {
    const raw = Object.fromEntries(headers.map((header, i) => [header, String(values[i] ?? '').trim()]));
    const employeeRef = raw[mapping.employee] ?? '';
    const employee = employees.find(
      (item) =>
        item.id.toLowerCase() === employeeRef.toLowerCase() || item.email.toLowerCase() === employeeRef.toLowerCase()
    );
    const date = isoDate(raw[mapping.date] ?? '');
    const checkIn = normaliseTime(raw[mapping.checkIn] ?? '');
    const checkOut = normaliseTime(raw[mapping.checkOut] ?? '');
    // Without a status or a time the row says nothing: never taken as an absence.
    const given = (raw[mapping.status] ?? '').toLowerCase() as AttendanceRecord['status'];
    const status =
      given || !employee || !date || (!checkIn && !checkOut)
        ? given
        : statusFor(employee.id, date, checkIn || undefined);
    const errors: string[] = [];
    if (!employee) errors.push('attendance.import.unknownEmployee');
    if (!date) errors.push('attendance.import.invalidDate');
    if (!['present', 'late', 'absent', 'leave'].includes(status)) errors.push('attendance.import.invalidStatus');
    if (!timeOk(checkIn) || !timeOk(checkOut)) errors.push('attendance.import.invalidTime');
    let duplicate: AttendanceImportRow['duplicate'];
    if (errors.length === 0 && employee && date) {
      const key = dayKey(employee.id, date);
      duplicate = onFile.has(key) ? 'existing' : seen.has(key) ? 'inFile' : undefined;
      seen.add(key);
      if (duplicate) errors.push(`attendance.import.duplicate.${duplicate}`);
    }
    return {
      row: index + 2,
      raw,
      errors,
      duplicate,
      record:
        errors.length === 0 && employee && date
          ? {
              employeeId: employee.id,
              date,
              status,
              checkIn: checkIn || undefined,
              checkOut: checkOut || undefined,
              source,
              deductionStatus: status === 'late' || status === 'absent' ? 'pending' : 'notApplicable'
            }
          : undefined
    };
  });
  return {
    rows,
    valid: rows.filter((row) => row.record).length,
    rejected: rows.filter((row) => !row.record && !row.duplicate).length,
    duplicates: rows.filter((row) => row.duplicate).length
  };
}

export function confirmAttendanceImport(preview: AttendanceImportPreview, serial = Date.now()): AttendanceRecord[] {
  return preview.rows.flatMap((row, index) =>
    row.record ? [{ ...row.record, id: `att-import-${serial}-${index}` }] : []
  );
}

export function approveAttendanceDeductions(
  rows: AttendanceRecord[],
  ids: string[],
  actorId: string,
  approve: boolean
): AttendanceRecord[] {
  const actor = { id: actorId, role: roleOfUser(actorId) };
  rows
    .filter((row) => ids.includes(row.id) && row.deductionStatus === 'pending')
    .forEach((row) => {
      if (row.employeeId === actorId) throw new Error('hr.att.ownRecord');
      if (!canCorrectAttendance(actor, row.employeeId)) throw new Error('hr.att.correct.hrOnly');
    });
  return rows.map((row) =>
    ids.includes(row.id) && row.deductionStatus === 'pending'
      ? { ...row, deductionStatus: approve ? 'approved' : 'rejected', deductionApprovedBy: actorId }
      : row
  );
}
