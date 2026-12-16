import { describe, expect, it } from 'vitest';
import type { EmployeeDocument, PayrollRun } from '../../types/backoffice';
import type { PayrollLine } from '../../utils/finance';
import {
  alertStagesSent,
  documentExpiryRows,
  expiryBucket,
  leaveBalanceRows,
  leaveTotalsByDept,
  payrollCostRows,
  payrollMonthTotals
} from './hrReports';

const now = new Date('2026-11-17T09:00:00Z');

describe('leave balances', () => {
  it('counts taken this year, pending, remaining and the annual carry-over', () => {
    const rows = leaveBalanceRows(
      [
        { id: 'e1', dept: 'sales' },
        { id: 'e2', dept: 'sales' }
      ],
      [
        { employeeId: 'e1', hireDate: '2020-01-01', balances: { annual: 25, sick: 80, emergency: 5 } },
        { employeeId: 'e2', hireDate: '2020-01-01', balances: { annual: 10, sick: 90, emergency: 5 } }
      ],
      [
        { employeeId: 'e1', type: 'annual', from: '2026-03-01', days: 10, status: 'approved' },
        { employeeId: 'e1', type: 'annual', from: '2025-12-20', days: 4, status: 'approved' },
        { employeeId: 'e1', type: 'annual', from: '2026-12-01', days: 3, status: 'pending' },
        { employeeId: 'e1', type: 'sick', from: '2026-05-01', days: 10, status: 'approved' },
        { employeeId: 'e1', type: 'annual', from: '2026-06-01', days: 5, status: 'rejected' }
      ],
      now,
      [
        { id: 'annual', days: 30 },
        { id: 'sick', days: 90 },
        { id: 'unpaid', days: null }
      ]
    );
    expect(rows.some((r) => r.type === 'unpaid')).toBe(false);
    const annual = rows.find((r) => r.employeeId === 'e1' && r.type === 'annual');
    // Opening this year = remaining 25 + taken 10 = 35, five days above the 30-day entitlement.
    expect(annual).toMatchObject({
      entitlement: 30,
      taken: 10,
      pending: 3,
      remaining: 25,
      carriedOver: 5,
      available: 22
    });
    const sick = rows.find((r) => r.employeeId === 'e1' && r.type === 'sick');
    expect(sick).toMatchObject({ entitlement: 90, taken: 10, carriedOver: 0 });

    const totals = leaveTotalsByDept(rows).find((t) => t.dept === 'sales' && t.type === 'annual');
    expect(totals).toMatchObject({ employees: 2, taken: 10, pending: 3, remaining: 35, carriedOver: 5 });
  });

  it('skips employees without a profile', () => {
    expect(leaveBalanceRows([{ id: 'x', dept: 'hr' }], [], [], now, [{ id: 'annual', days: 30 }])).toEqual([]);
  });
});

describe('payroll cost', () => {
  const line = (employeeId: string, basic: number, overtime = 0, deductions = 0): PayrollLine => ({
    employeeId,
    basic,
    allowances: basic * 0.1,
    overtime,
    deductions,
    absent: 0,
    late: 0,
    net: basic * 1.1 + overtime - deductions
  });
  const lines: Record<string, PayrollLine[]> = {
    '2026-09': [line('a', 1000, 50, 20), line('b', 2000), line('c', 3000)],
    '2026-10': [line('a', 1000), line('b', 2000), line('c', 3000, 0, 100)]
  };
  const dept = { a: 'technical', b: 'technical', c: 'sales' } as const;
  const runs: Pick<PayrollRun, 'id' | 'month' | 'status' | 'payment'>[] = [
    {
      id: 'r1',
      month: '2026-09',
      status: 'paid',
      payment: {
        method: 'wps',
        date: '2026-09-28',
        reference: 'WPS-1',
        proof: { name: 'p.pdf', dataUrl: 'data:x', size: 1 } as never,
        manualEmployeeIds: ['b'],
        paidBy: 'emp-13'
      }
    },
    { id: 'r2', month: '2026-10', status: 'approved' }
  ];
  const rows = payrollCostRows(
    runs,
    (r) => lines[r.month] ?? [],
    (id) => dept[id as keyof typeof dept],
    (id) => id !== 'c'
  );

  it('aggregates gross, deductions, net and headcount per month and department', () => {
    const tech = rows.find((r) => r.month === '2026-09' && r.dept === 'technical');
    expect(tech).toMatchObject({
      headcount: 2,
      basic: 3000,
      allowances: 300,
      overtime: 50,
      gross: 3350,
      deductions: 20
    });
    expect(tech?.net).toBeCloseTo(3330);
    expect(rows).toHaveLength(4);
  });

  it('splits net by the recorded method, or the planned one before payment', () => {
    const paid = rows.find((r) => r.month === '2026-09' && r.dept === 'technical');
    expect(paid?.byMethod.wps).toBeCloseTo(1130);
    expect(paid?.byMethod.manual).toBeCloseTo(2200);
    expect(paid?.methodRecorded).toBe(true);
    const planned = rows.find((r) => r.month === '2026-10' && r.dept === 'sales');
    expect(planned?.byMethod.manual).toBeCloseTo(3200);
    expect(planned?.methodRecorded).toBe(false);
  });

  it('totals months oldest first for the trend', () => {
    const months = payrollMonthTotals(rows);
    expect(months.map((m) => m.month)).toEqual(['2026-09', '2026-10']);
    expect(months[1].headcount).toBe(3);
    expect(months[1].net).toBeCloseTo(6500);
    expect(months[0].gross).toBeCloseTo(6650);
  });
});

describe('document expiry', () => {
  it('buckets days left', () => {
    expect([-3, 0, 1, 7, 8, 15, 16, 30, 31].map(expiryBucket)).toEqual([
      'expired',
      'expired',
      'within7',
      'within7',
      'within15',
      'within15',
      'within30',
      'within30',
      'ok'
    ]);
  });

  it('lists the alert stages already due', () => {
    expect(alertStagesSent(45)).toEqual([]);
    expect(alertStagesSent(20)).toEqual([30]);
    expect(alertStagesSent(10)).toEqual([30, 15]);
    expect(alertStagesSent(3)).toEqual([30, 15, 7]);
    expect(alertStagesSent(-1)).toEqual([30, 15, 7, 0]);
  });

  it('builds a row per document with days left, bucket and department', () => {
    const docs: EmployeeDocument[] = [
      { id: 'd1', employeeId: 'e1', kind: 'passport', number: 'P1', expiry: '2026-11-27T09:00:00Z' },
      { id: 'd2', employeeId: 'e2', kind: 'residency', number: 'V1', expiry: '2026-11-01T09:00:00Z' }
    ];
    const rows = documentExpiryRows(docs, now, (id) => (id === 'e1' ? 'hr' : undefined));
    expect(rows[0]).toMatchObject({ daysLeft: 10, bucket: 'within15', dept: 'hr', alertsSent: [30, 15] });
    expect(rows[1]).toMatchObject({ bucket: 'expired', alertsSent: [30, 15, 7, 0] });
  });
});
