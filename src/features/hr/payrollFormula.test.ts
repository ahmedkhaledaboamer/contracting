import { beforeAll, describe, expect, it } from 'vitest';
import {
  attendance,
  hrPolicy,
  leaveRequests,
  overtimeEntries,
  payrollDeductions,
  profileOf,
  salaryChanges,
  timePolicy
} from '../../data/hr';
import type { AttendanceRecord, LeaveRequest, PayrollDeduction } from '../../types/backoffice';
import type { OvertimeEntry } from '../../types/time';
import { endOfService, settlement } from './payEngine';
import { nextMonthOf, payrollLines } from './payLines';
import { ruleFor } from './timeRules';

/**
 * T-58: the payroll formula across its cases, on one employee in a month nobody else touches: absence and lateness
 * (whole AED), unpaid leave not counted twice with an absence, overtime, the deduction cap with the rest carried to
 * the next month, the pay split, and the final settlement (pro-rata salary, leave encashment, end of service).
 */
const ID = 'emp-4';
const M = '2031-03';
const p = profileOf(ID)!;
const rule = () => ruleFor(timePolicy, M);
const day = () => 9000 / rule().dayDivisor;
const line = (month: string) => payrollLines(month).find((l) => l.employeeId === ID)!;
let n = 0;
const att = (date: string, status: AttendanceRecord['status'], deductionStatus?: AttendanceRecord['deductionStatus']) =>
  attendance.push({ id: `t58-a${++n}`, employeeId: ID, date, status, deductionStatus });

describe('payroll formula (T-58)', () => {
  beforeAll(() => {
    // Only this test's records count for the employee.
    for (const list of [salaryChanges, payrollDeductions, attendance, leaveRequests, overtimeEntries] as {
      employeeId: string;
    }[][])
      for (let i = list.length - 1; i >= 0; i--) if (list[i].employeeId === ID) list.splice(i, 1);
    Object.assign(p, {
      basic: 9000,
      allowances: 3000,
      components: [],
      hireDate: '2025-04-15',
      leaveDate: undefined,
      bankIban: 'AE070331234567890123456',
      paySplit: { main: 'wps', parts: [{ method: 'cash', kind: 'fixed', value: 1000 }] },
      balances: { ...p.balances, annual: 10 }
    });
    Object.assign(hrPolicy, {
      deductionCapPercent: 20,
      leaveEncash: true,
      eosEnabled: true,
      eosBands: [
        { upTo: 5, days: 21 },
        { upTo: null, days: 30 }
      ]
    });
    att(`${M}-03`, 'absent');
    att(`${M}-04`, 'absent', 'approved');
    att(`${M}-05`, 'late');
    att(`${M}-06`, 'late');
    att(`${M}-07`, 'late', 'notApplicable');
    // Waiting for its decision, or refused: not deducted.
    att(`${M}-10`, 'absent', 'pending');
    att(`${M}-17`, 'absent', 'rejected');
    const leave = (from: string, to: string, payPercent: number) =>
      leaveRequests.push({
        id: `t58-l${++n}`,
        employeeId: ID,
        type: 'unpaid',
        from,
        to,
        days: 1,
        status: 'approved',
        payPercent
      } as unknown as LeaveRequest);
    leave(`${M}-11`, `${M}-12`, 0);
    // The day already deducted as an absence is not taken again.
    leave(`${M}-03`, `${M}-03`, 0);
    leave(`${M}-13`, `${M}-13`, 50);
    overtimeEntries.push({
      id: 't58-ot',
      employeeId: ID,
      date: `${M}-08`,
      hours: 4,
      kind: 'day',
      reason: 'Handover',
      by: ID,
      status: 'approved',
      payMonth: M,
      amount: 300
    } as OvertimeEntry);
    payrollDeductions.push({
      id: 't58-d',
      employeeId: ID,
      type: 'fine',
      amount: 5000,
      installments: 1,
      month: M,
      reason: 'Damage',
      status: 'approved'
    } as unknown as PayrollDeduction);
  });

  it('takes absence, lateness and unpaid leave by the effective rule, and adds approved overtime', () => {
    const l = line(M);
    expect([l.absent, l.late, l.overtime]).toEqual([2, 3, 300]);
    const absence = (l.items ?? []).filter((i) => i.kind === 'absence').map((i) => i.amount);
    expect(absence).toEqual([Math.round(day() * (2 + 3 * rule().lateFraction)), Math.round(day() * 2.5 * 100) / 100]);
  });

  it('caps the deductions at the share of gross and carries the rest to the next month', () => {
    const l = line(M);
    const gross = 9000 + 3000 + 300;
    const taken = (l.items ?? []).find((i) => i.id === 't58-d')!.amount;
    expect(taken).toBe((gross * 20) / 100);
    expect(l.net).toBe(Math.round((gross - l.deductions) * 100) / 100);
    // Nothing was paid yet: the fine is still due next month, again within the cap.
    expect((line(nextMonthOf(M)).items ?? []).find((i) => i.id === 't58-d')?.amount).toBe(12000 * 0.2);
  });

  it('splits the net between a fixed cash part and the main method', () => {
    const l = line(M);
    expect(l.split).toEqual({ cash: 1000, wps: Math.round((l.net - 1000) * 100) / 100 });
  });

  it('works out end of service by bands of years', () => {
    const bands = hrPolicy.eosBands;
    expect(endOfService(6, 100, bands)).toBe(5 * 21 * 100 + 30 * 100);
    expect(endOfService(2.5, 100, bands)).toBe(2.5 * 21 * 100);
    expect(endOfService(0, 100, bands)).toBe(0);
  });

  it('settles a leaver: days worked, the month absences, leave not taken and end of service', () => {
    p.leaveDate = '2031-04-15';
    att('2031-04-02', 'absent');
    const s = settlement(ID);
    const d = 9000 / ruleFor(timePolicy, '2031-04').dayDivisor;
    const amount = (label: string) => s.items.find((i) => i.label.startsWith(label))?.amount;
    expect(amount('Salary 2031-04')).toBe(6000);
    expect(amount('Absence')).toBe(Math.round(d * 100) / 100);
    expect(amount('Annual leave not taken')).toBe(Math.round(10 * d * 100) / 100);
    expect(amount('End of service')).toBe(
      endOfService((Date.parse('2031-04-15') - Date.parse('2025-04-15')) / 86_400_000 / 365, d, hrPolicy.eosBands)
    );
    expect(s.years).toBeCloseTo(6, 1);
    // A leaver's last month is in the settlement, not the monthly run.
    expect(payrollLines('2031-04').some((l) => l.employeeId === ID)).toBe(false);
  });
});
