import { describe, expect, it } from 'vitest';
import { correctAttendanceRecord } from './attendanceCorrection';
import { addAttendanceRecords, correctAttendance } from '../backoffice/engine';
import { attendance } from '../../data/hr';
import { mayCall } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import { sensitiveAuditLog } from '../security/audit';
import type { AttendanceRecord, AttendanceSource } from '../../types/backoffice';

const userOf = (role: string) => roles.find((r) => r.id === role)?.userId as string;
const HR = userOf('hrManager');
const ACCOUNTANT = userOf('accountant');

const record: AttendanceRecord = {
  id: 'att-test',
  employeeId: 'emp-4',
  date: '2026-11-16T00:00:00.000Z',
  status: 'late',
  checkIn: '09:40',
  checkOut: '17:05',
  source: 'biometric',
  deductionStatus: 'pending'
};

describe('attendance correction', () => {
  it('lets only the HR Manager correct attendance, and the GM / CEO the HR Manager’s own days', () => {
    expect(mayCall('hrManager', 'hr', 'correctAttendance', false)).toBe(true);
    for (const role of ['accountant', 'projectManager'] as const)
      expect(mayCall(role, 'hr', 'correctAttendance', false)).toBe(false);
    expect(() =>
      correctAttendanceRecord(record, { status: 'present', checkIn: '08:55', reason: 'Device fault' }, 'gm', 'x', 'now')
    ).toThrow('hr.att.correct.hrOnly');
    const ofHr = { ...record, employeeId: HR };
    const input = { status: 'present' as const, checkIn: '08:55', reason: 'Device fault' };
    expect(() => correctAttendanceRecord(ofHr, input, 'hrManager', HR, 'now')).toThrow('hr.att.ownRecord');
    expect(correctAttendanceRecord(ofHr, input, 'gm', userOf('gm'), 'now').status).toBe('present');
  });

  it('requires a reason and a real change', () => {
    expect(() => correctAttendanceRecord(record, { status: 'present', reason: '  ' }, 'hrManager', HR, 'now')).toThrow(
      'hr.att.correct.reasonRequired'
    );
    expect(() =>
      correctAttendanceRecord(
        record,
        { status: 'late', checkIn: '09:40', checkOut: '17:05', reason: 'Same' },
        'hrManager',
        HR,
        'now'
      )
    ).toThrow('hr.att.correct.noChange');
  });

  it('keeps the original values and every correction', () => {
    const first = correctAttendanceRecord(
      record,
      { status: 'present', checkIn: '08:55', checkOut: '17:05', reason: 'Biometric reader offline at 08:50' },
      'hrManager',
      HR,
      '2026-11-17T08:00:00Z'
    );
    expect(first).toMatchObject({ status: 'present', checkIn: '08:55', deductionStatus: 'notApplicable' });
    expect(first.original).toEqual({ status: 'late', checkIn: '09:40', checkOut: '17:05' });
    const second = correctAttendanceRecord(
      first,
      { status: 'absent', reason: 'Was on unapproved leave' },
      'hrManager',
      HR,
      '2026-11-17T09:00:00Z'
    );
    expect(second.original).toEqual({ status: 'late', checkIn: '09:40', checkOut: '17:05' });
    expect(second).toMatchObject({ status: 'absent', checkIn: undefined, deductionStatus: 'pending' });
    expect(second.corrections?.map((c) => [c.before.status, c.after.status, c.by])).toEqual([
      ['late', 'present', HR],
      ['present', 'absent', HR]
    ]);
  });

  it('enforces HR in the engine and writes an audit entry', () => {
    attendance.unshift({ ...record, id: 'att-engine-test' });
    expect(() => correctAttendance('att-engine-test', { status: 'present', reason: 'x' }, ACCOUNTANT)).toThrow(
      'hr.att.correct.hrOnly'
    );
    const before = sensitiveAuditLog.length;
    const row = correctAttendance(
      'att-engine-test',
      { status: 'present', checkIn: '08:58', checkOut: '17:05', reason: 'Reader offline' },
      HR
    );
    expect(row.original?.status).toBe('late');
    expect(row.corrections).toHaveLength(1);
    expect(sensitiveAuditLog.length).toBe(before + 1);
    expect(sensitiveAuditLog[0]).toMatchObject({ actorId: HR, area: 'attendance' });
    expect(sensitiveAuditLog[0].action).toContain('Reader offline');
  });

  it('keeps manual entry and import HR only', () => {
    expect(mayCall('hrManager', 'hr', 'importAttendance', false)).toBe(true);
    expect(mayCall('accountant', 'hr', 'importAttendance', false)).toBe(false);
    const entry = {
      employeeId: 'emp-5',
      date: '2026-11-15T00:00:00.000Z',
      status: 'present' as const,
      source: 'manual' as AttendanceSource
    };
    expect(() => addAttendanceRecords([entry], ACCOUNTANT)).toThrow('hr.att.correct.hrOnly');
    expect(addAttendanceRecords([entry], HR)[0]).toMatchObject({ source: 'manual', employeeId: 'emp-5' });
  });
});
