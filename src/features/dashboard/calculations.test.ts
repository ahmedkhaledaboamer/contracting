import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../types/backoffice';
import type { Contract } from '../../types/records';
import { businessDay } from '../../utils/periods';
import {
  achievedIn,
  delayedProjectsAt,
  departmentValues,
  newClientsIn,
  openProjectsAt,
  periodTotals,
  trend,
  type DepartmentRecords
} from './calculations';

const iso = (m: number, d = 10) => new Date(2026, m, d).toISOString();
const time = (m: number, d = 1) => new Date(2026, m, d).getTime();
const period = { start: time(1), end: time(2) };

const invoice = (issueDate: string, net: number, status: Invoice['status'] = 'sent') =>
  ({ issueDate, net, status, currency: 'AED', paid: net / 2, total: net }) as Invoice;

describe('periodTotals', () => {
  const input = {
    invoices: [invoice(iso(1), 1000), invoice(iso(5), 9000), invoice(iso(1), 500, 'pendingApproval')],
    books: [
      { date: businessDay(time(1, 10)), type: 'revenue' as const, amount: 800 },
      { date: businessDay(time(1, 12)), type: 'expense' as const, amount: 250.5 },
      { date: businessDay(time(5, 10)), type: 'expense' as const, amount: 9999 }
    ],
    contracts: [{ date: iso(1), value: 3000, currency: 'AED' as const }]
  };

  it('takes invoices by issue date, and revenue and expenses from the books (ACC-02)', () => {
    expect(periodTotals(input, period)).toEqual({
      sales: 3000,
      invoiced: 1000,
      revenue: 800,
      expenses: 250.5,
      profit: 549.5
    });
  });
});

describe('project counts', () => {
  const projects = [
    { startDate: iso(0), status: 'execution', health: 'delayed' },
    { startDate: iso(4), status: 'execution', health: 'onTrack' },
    { startDate: iso(0), status: 'completed', health: 'delayed' }
  ] as Parameters<typeof openProjectsAt>[0];

  it('counts projects that had started and are not finished', () => {
    expect(openProjectsAt(projects, time(2))).toBe(1);
    expect(openProjectsAt(projects, time(6))).toBe(2);
  });

  it('counts delayed projects the same way', () => {
    expect(delayedProjectsAt(projects, time(6))).toBe(1);
  });
});

describe('newClientsIn', () => {
  it('counts clients who joined in the period', () => {
    expect(newClientsIn([{ since: iso(1) }, { since: iso(3) }], period)).toBe(1);
  });
});

describe('achievedIn', () => {
  const contract = (ownerId: string, signedAt: string | undefined, value: number) =>
    ({ ownerId, signedAt, value, currency: 'AED' }) as Contract;

  it('adds contracts one engineer signed in the period', () => {
    const rows = [contract('a', iso(1), 100), contract('a', iso(4), 900), contract('b', iso(1), 50)];
    expect(achievedIn(rows, 'a', period)).toBe(100);
  });

  it('ignores unsigned contracts', () => {
    expect(achievedIn([contract('a', undefined, 100)], 'a', period)).toBe(0);
  });
});

describe('departmentValues', () => {
  const records: DepartmentRecords = {
    deals: [
      { stage: 'won', createdAt: iso(0) },
      { stage: 'lost', createdAt: iso(0) },
      { stage: 'won', createdAt: iso(6) }
    ],
    campaigns: [{ spent: 1000, startDate: iso(0) }],
    leads: [{ createdAt: iso(0) }, { createdAt: iso(0) }],
    quotations: [
      { status: 'approved', createdAt: iso(0) },
      { status: 'draft', createdAt: iso(0) }
    ],
    checklists: [
      {
        kind: 'qc',
        date: iso(0),
        items: [
          { state: 'pass' },
          { state: 'fail' },
          { state: 'pending' }
        ] as DepartmentRecords['checklists'][number]['items']
      }
    ],
    projects: [
      { startDate: iso(0), status: 'execution', health: 'onTrack' },
      { startDate: iso(0), status: 'execution', health: 'delayed' }
    ] as DepartmentRecords['projects'],
    purchaseOrders: [
      { delivery: 'delivered', createdAt: iso(0) },
      { delivery: 'ordered', createdAt: iso(0) }
    ],
    invoices: [invoice(iso(0), 1000)],
    attendance: [
      { status: 'present', date: iso(0) },
      { status: 'absent', date: iso(0) }
    ]
  };

  it('reads each department from records that existed at that time', () => {
    expect(departmentValues(records, time(2))).toEqual({
      sales: 50,
      marketing: 500,
      presales: 50,
      technical: 50,
      projects: 50,
      procurement: 50,
      finance: 50,
      hr: 50
    });
  });

  it('changes when later records are included', () => {
    expect(departmentValues(records, time(8)).sales).toBeCloseTo(66.67, 1);
  });

  it('gives zero rather than dividing by nothing', () => {
    expect(departmentValues(records, time(0)).sales).toBe(0);
  });
});

describe('trend', () => {
  it('rounds the change to one decimal place', () => {
    expect(trend(55.26, 50)).toBe(5.3);
    expect(trend(40, 50)).toBe(-10);
  });
});
