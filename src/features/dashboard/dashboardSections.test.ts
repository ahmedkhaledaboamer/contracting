import { describe, expect, it } from 'vitest';
import type { Bill, Invoice } from '../../types/backoffice';
import { en } from '../../lib/locales/en';
import { ar } from '../../lib/locales/ar';
import {
  cashForecast,
  collectionFigures,
  projectHealthFigures,
  revenueAndProfit,
  salesPerformance
} from './calculations';
import { metricById, metricDictionary } from './metricDictionary';

/** Management dashboard sections (requirements v0.2: DASH-02, -03, -04, -05, -07; FIN-01). */
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 9, 8);
const iso = (daysFromNow: number) => new Date(NOW + daysFromNow * DAY).toISOString();
const period = { start: NOW - 30 * DAY, end: NOW + 1 };

describe('sales performance (DASH-05)', () => {
  const deals = [
    { id: 'd1', stage: 'won' as const, value: 100, createdAt: iso(-20) },
    { id: 'd2', stage: 'lost' as const, value: 50, createdAt: iso(-10) },
    { id: 'd3', stage: 'won' as const, value: 300, createdAt: iso(-5) },
    { id: 'd4', stage: 'negotiation' as const, value: 1_000, createdAt: iso(-90) },
    { id: 'd5', stage: 'new' as const, value: 400, createdAt: iso(-2) }
  ];
  const contracts = [
    { dealId: 'd1', value: 100, signedAt: iso(-10) },
    { dealId: 'd3', value: 300, signedAt: iso(-1) },
    { dealId: 'd9', value: 999, signedAt: iso(-60) }
  ];
  const s = salesPerformance(
    {
      deals,
      contracts,
      monthlyTarget: 1_000,
      probability: (stage) => ({ negotiation: 60, new: 10 })[stage as 'new'] ?? 0
    },
    period
  );

  it('measures achieved against the target of the period', () => {
    expect(s.achieved).toBe(400);
    expect(s.target).toBeCloseTo(1_000 * (30 / 30.4375), 0);
    expect(s.avgDealSize).toBe(200);
  });

  it('weights open deals by stage probability and counts a won/lost cohort', () => {
    expect(s.openPipeline).toBe(1_400);
    expect(s.weightedPipeline).toBe(640);
    // Closed in the period: d1 and d3 won (signed), d2 lost; d5 is open.
    expect(s.winRate).toBeCloseTo(66.67, 1);
    // d1: 10 days, d3: 4 days.
    expect(s.cycleDays).toBe(7);
  });
});

describe('revenue and profit (DASH-02, DASH-03)', () => {
  it('keeps the four revenue figures apart and computes both margins on recognized revenue', () => {
    const r = revenueAndProfit(
      {
        totals: { sales: 5_000, invoiced: 2_000, revenue: 2_000, expenses: 1_500, profit: 500 },
        payments: [
          { direction: 'in', status: 'verified', date: iso(-3), amount: 1_050 },
          { direction: 'in', status: 'pending', date: iso(-3), amount: 999 },
          { direction: 'out', status: 'recorded', date: iso(-3), amount: 777 },
          { direction: 'in', status: 'verified', date: iso(-60), amount: 888 }
        ],
        directCost: 1_200,
        recognizedRevenue: 3_000
      },
      period
    );
    expect([r.signedSales, r.invoicedRevenue, r.recognizedRevenue, r.cashReceived]).toEqual([
      5_000, 2_000, 3_000, 1_050
    ]);
    // Gross profit = recognized 3,000 − direct cost 1,200; net profit stays invoiced − expenses.
    expect([r.grossProfit, r.grossMargin, r.netProfit, r.netMargin]).toEqual([1_800, 60, 500, 16.67]);
  });
});

describe('cash forecast and collections (DASH-04, DASH-07)', () => {
  const invoices = [
    { status: 'sent', total: 1_000, paid: 0, dueDate: iso(10), clientId: 'c1' },
    { status: 'overdue', total: 500, paid: 100, dueDate: iso(-5), clientId: 'c1' },
    { status: 'sent', total: 700, paid: 0, dueDate: iso(45), clientId: 'c2' },
    { status: 'void', total: 9_999, paid: 0, dueDate: iso(5), clientId: 'c2' },
    { status: 'pendingApproval', total: 8_888, paid: 0, dueDate: iso(5), clientId: 'c2' }
  ] as Invoice[];
  const bills = [
    { amount: 300, paid: 0, dueDate: iso(-2) },
    { amount: 200, paid: 50, dueDate: iso(20) },
    { amount: 900, paid: 0, dueDate: iso(60) }
  ] as Bill[];

  it('adds customer balances due in 30 days and takes off bills due by then and a month of payroll', () => {
    const c = cashForecast({ closing: 10_000, invoices, bills, monthlyPayroll: 2_000 }, NOW);
    expect(c).toEqual({ inflow30: 1_000, outflow30: 2_450, forecast30: 8_550, overdueAr: 400 });
  });

  it('splits open balances into due and overdue, by collection owner; void and drafts excluded', () => {
    const c = collectionFigures(invoices, (id) => ({ c1: 'emp-4', c2: 'emp-5' })[id], NOW);
    expect([c.due, c.overdue]).toEqual([1_700, 400]);
    expect(c.owners).toEqual([
      { employeeId: 'emp-4', outstanding: 1_400, overdue: 400, invoices: 2 },
      { employeeId: 'emp-5', outstanding: 700, overdue: 0, invoices: 1 }
    ]);
  });
});

describe('metric dictionary (FIN-01)', () => {
  it('documents every field of every metric', () => {
    metricDictionary.forEach((m) => {
      for (const field of ['formula', 'statusFilter', 'dateField', 'currency', 'vat', 'rounding', 'owner'] as const)
        expect(m[field], `${m.id}.${field}`).toBeTruthy();
      expect(m.sources.length, m.id).toBeGreaterThan(0);
      expect(m.name.ar, m.id).toBeTruthy();
    });
    expect(new Set(metricDictionary.map((m) => m.id)).size).toBe(metricDictionary.length);
  });

  it('defines every figure the dashboard explains, in both languages', () => {
    const shown = Object.keys(en.metrics);
    expect(Object.keys(ar.metrics).sort()).toEqual([...shown].sort());
    shown.forEach((id) => expect(metricById[id], id).toBeDefined());
  });
});

describe('dashboard on the case study', () => {
  it('builds every section from the live records, with the cash position balancing', async () => {
    const { seedCaseStudy } = await import('../../mocks/caseStudy');
    const { buildDashboard } = await import('./buildDashboard');
    seedCaseStudy();
    const d = buildDashboard('12m', 'all');
    expect(d.cash.closing).toBeCloseTo(d.cash.opening + d.cash.receipts - d.cash.payments, 2);
    expect(d.finance.netProfit).toBe(d.kpis.profit.value);
    expect(d.collections.due + d.collections.overdue + d.collections.retention).toBeCloseTo(
      d.receivables.reduce((s, b) => s + b.amount, 0),
      2
    );
    expect(Date.parse(d.freshness.generatedAt)).not.toBeNaN();
  }, 60_000);
});

describe('dashboard filters (DASH-01)', () => {
  it('splits the company exactly by branch and narrows by manager and salesperson', async () => {
    const { seedCaseStudy } = await import('../../mocks/caseStudy');
    const { buildDashboard } = await import('./buildDashboard');
    const { projects } = await import('../../data/projects');
    const { clients } = await import('../../data/clients');
    seedCaseStudy();
    const all = buildDashboard('12m', 'all');
    const dubai = buildDashboard('12m', { branch: 'dubai' });
    const abuDhabi = buildDashboard('12m', { branch: 'abuDhabi' });
    expect(dubai.finance.invoicedRevenue + abuDhabi.finance.invoicedRevenue).toBeCloseTo(
      all.finance.invoicedRevenue,
      2
    );
    expect(dubai.kpis.openProjects.value + abuDhabi.kpis.openProjects.value).toBe(all.kpis.openProjects.value);
    expect(dubai.scope).toEqual({ branch: 'dubai' });

    const pm = projects[0].pmId;
    const byPm = buildDashboard('12m', 'all', { pm });
    expect(byPm.kpis.openProjects.value).toBe(projects.filter((p) => p.pmId === pm && p.status !== 'completed').length);
    expect(byPm.kpis.revenue.value).toBeLessThanOrEqual(all.kpis.revenue.value);
    expect(byPm.cash.companyWide).toBe(true);
    expect(byPm.cash.closing).toBe(all.cash.closing);

    const owner = clients[0].ownerId;
    const byOwner = buildDashboard('12m', 'all', { owner });
    expect(byOwner.kpis.revenue.value).toBeLessThanOrEqual(all.kpis.revenue.value);
    expect(byOwner.engineers.every((e) => e.id === owner)).toBe(true);

    const sales = buildDashboard('12m', 'all', { dept: 'sales' });
    expect(sales.departments.every((d) => d.dept === 'sales')).toBe(true);
    expect(sales.employees.every((e) => e.dept === 'sales')).toBe(true);
    expect(sales.kpis.revenue.value).toBe(all.kpis.revenue.value);
  }, 60_000);
});

describe('project health (DASH-06)', () => {
  const base = {
    title: { en: 'P', ar: 'P' },
    clientId: 'c1',
    pmId: 'pm-1',
    status: 'execution' as const,
    health: 'onTrack' as const
  };
  const rows = [
    // Half way through the plan at 25%: twice as slow, so it finishes 100 days after its 100-day plan.
    {
      ...base,
      id: 'p1',
      code: 'P1',
      health: 'delayed' as const,
      startDate: iso(-50),
      endDate: iso(50),
      progress: 25,
      budget: 1_000,
      actual: 400,
      committed: 100,
      eac: 1_150
    },
    // Past its finish by 10 days at 90%, with commitments larger than the remaining budgeted work.
    {
      ...base,
      id: 'p2',
      code: 'P2',
      health: 'atRisk' as const,
      startDate: iso(-100),
      endDate: iso(-10),
      progress: 90,
      budget: 1_000,
      actual: 900,
      committed: 300,
      eac: 1_200
    },
    // On plan and on budget.
    {
      ...base,
      id: 'p3',
      code: 'P3',
      startDate: iso(-10),
      endDate: iso(90),
      progress: 10,
      budget: 500,
      actual: 50,
      committed: 0,
      eac: 500
    },
    // Started with no progress: no forecast finish.
    {
      ...base,
      id: 'p4',
      code: 'P4',
      startDate: iso(-5),
      endDate: iso(60),
      progress: 0,
      budget: 200,
      actual: 0,
      committed: 0,
      eac: 200
    },
    {
      ...base,
      id: 'p5',
      code: 'P5',
      status: 'completed' as const,
      startDate: iso(-300),
      endDate: iso(-200),
      progress: 100,
      budget: 1,
      actual: 1,
      committed: 0,
      eac: 1
    }
  ];
  const h = projectHealthFigures(rows, NOW);

  it('counts open projects by health and keeps completed apart', () => {
    expect([h.open, h.onTrack, h.atRisk, h.delayed, h.completed]).toEqual([4, 2, 1, 1, 1]);
  });

  it('forecasts the finish from the pace so far and sums the cost forecast', () => {
    const p1 = h.projects.find((r) => r.id === 'p1')!;
    expect(p1.slipDays).toBe(100);
    expect(p1.eac).toBe(400 + 750);
    // Budget variance = actual 400 + committed 100 − budget 1,000; the forecast (EAC) is still above the budget.
    expect(p1.variance).toBe(-500);
    const p2 = h.projects.find((r) => r.id === 'p2')!;
    expect(p2.delayDays).toBe(10);
    expect(p2.eac).toBe(900 + 300);
    expect(h.delayDays).toBe(10);
    expect(h.noForecast).toBe(1);
    expect(h.projects.find((r) => r.id === 'p4')!.forecastEnd).toBeNull();
    expect(h.projects.some((r) => r.id === 'p3')).toBe(false);
    // Already late projects come first.
    expect(h.projects[0].id).toBe('p2');
    expect(h.variance).toBe(-500 + 200 - 450 - 200);
    expect(h.overBudget).toBe(1);
  });
});
