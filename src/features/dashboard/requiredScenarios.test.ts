import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import type { Invoice } from '../../types/backoffice';
import type { DateRange } from '../../store/filtersSlice';
import { businessMonth, businessMonthsBack } from '../../utils/finance';
import { BUSINESS_TIME_ZONE, businessDay, periodsFor } from '../../utils/periods';
import { buildDashboard } from './buildDashboard';
import { collectionFigures, periodTotals, revenueAndProfit } from './calculations';
import { dashboardExportHeader } from './exportDashboard';

/** Required test cases of requirements v0.2 §12 for the dashboard: TC-01 and TC-04 (the API runs them end to end). */
const NOW = Date.parse('2026-12-09T08:00:00Z');
const today = new Date(NOW).toISOString();
const period = periodsFor('month', NOW).current;

describe('TC-01: each step of the chain moves only its own measure', () => {
  interface Records {
    contracts: { date: string; value: number; currency: 'AED' }[];
    invoices: Invoice[];
    payments: { direction: 'in'; status: string; date: string; amount: number }[];
    projects: number;
  }
  const measures = (r: Records) => {
    const totals = periodTotals({ invoices: r.invoices, contracts: r.contracts, books: [] }, period);
    const f = revenueAndProfit({ totals, payments: r.payments, directCost: 0, recognizedRevenue: 0 }, period);
    const c = collectionFigures(r.invoices, () => 'emp-4', NOW);
    return {
      signedSales: f.signedSales,
      invoicedRevenue: f.invoicedRevenue,
      cashReceived: f.cashReceived,
      receivable: c.due + c.overdue,
      expenses: f.expenses,
      openProjects: r.projects
    };
  };
  const invoice = (id: string, net: number, status: Invoice['status'], paid = 0) =>
    ({
      id,
      clientId: 'c1',
      status,
      net,
      total: net * 1.05,
      paid,
      issueDate: today,
      dueDate: new Date(NOW + 30 * 86_400_000).toISOString()
    }) as Invoice;

  it('quotation, signing, payment, project, invoice and partial receipt', () => {
    const r: Records = { contracts: [], invoices: [], payments: [], projects: 0 };
    let before = measures(r);
    const step = (change: (r: Records) => void, moved: Partial<ReturnType<typeof measures>>) => {
      change(r);
      const after = measures(r);
      const expected = Object.fromEntries(
        Object.entries(before).map(([k, v]) => [k, v + (moved[k as keyof typeof moved] ?? 0)])
      );
      Object.entries(expected).forEach(([k, v]) => expect(after[k as keyof typeof after], k).toBeCloseTo(v, 2));
      before = after;
    };

    // An approved quotation is pipeline, not sales.
    step(() => {}, {});
    // Signed: the contract value is sales; the first installment (30%) is invoiced and owed.
    step(
      (x) => {
        x.contracts.push({ date: today, value: 100_000, currency: 'AED' });
        x.invoices.push(invoice('i1', 30_000, 'sent'));
      },
      { signedSales: 100_000, invoicedRevenue: 30_000, receivable: 31_500 }
    );
    // Paid online: cash in, receivable closed.
    step(
      (x) => {
        x.payments.push({ direction: 'in', status: 'verified', date: today, amount: 31_500 });
        x.invoices[0] = { ...x.invoices[0], paid: 31_500, status: 'paid' };
      },
      { cashReceived: 31_500, receivable: -31_500 }
    );
    // Converted and registered: one more project, no money.
    step((x) => (x.projects += 1), { openProjects: 1 });
    // The next installment as a draft: not revenue yet. Approved: invoiced and owed.
    step((x) => x.invoices.push(invoice('i2', 40_000, 'pendingApproval')), {});
    step((x) => (x.invoices[1] = { ...x.invoices[1], status: 'sent' }), {
      invoicedRevenue: 40_000,
      receivable: 42_000
    });
    // A partial receipt: nothing until verified, then only cash and the receivable.
    step((x) => x.payments.push({ direction: 'in', status: 'pending', date: today, amount: 21_000 }), {});
    step(
      (x) => {
        x.payments[1] = { ...x.payments[1], status: 'verified' };
        x.invoices[1] = { ...x.invoices[1], paid: 21_000, status: 'partial' };
      },
      { cashReceived: 21_000, receivable: -21_000 }
    );
  });
});

describe('TC-04: one period and one time zone for every figure', () => {
  const t = ((key: string) => key) as unknown as TFunction;
  const ranges: DateRange[] = ['30d', 'quarter', 'ytd', '12m', 'lastFy'];

  it.each(ranges)('%s: cards, the books and the export cover the same days', (range) => {
    const d = buildDashboard(range, 'all');
    const { current } = periodsFor(range);
    expect(d.period).toEqual({
      from: businessDay(current.start),
      to: businessDay(Math.min(Date.now(), current.end - 1)),
      timeZone: BUSINESS_TIME_ZONE
    });
    expect([d.cash.from, d.cash.to]).toEqual([d.period.from, d.period.to]);
    const header = dashboardExportHeader(d, { range, branch: 'all', user: 'emp-1', generatedAt: today }, t);
    expect(header).toContainEqual(['dashboard.export.dates', `${d.period.from} / ${d.period.to}`, '']);
    expect(header).toContainEqual(['dashboard.export.timeZone', 'Asia/Dubai', '']);
  });

  it('the monthly chart buckets by business month, as the periods do', () => {
    // Midnight of 1 December in Dubai is 20:00 UTC on 30 November.
    expect(businessMonth('2026-11-30T19:59:00Z')).toBe('2026-11');
    expect(businessMonth('2026-11-30T20:00:00Z')).toBe('2026-12');
    expect(businessMonth('2026-12-01')).toBe('2026-12');
    expect(businessMonth('')).toBe('');
    const lateNovemberUtc = Date.parse('2026-11-30T21:00:00Z');
    expect(businessMonthsBack(3, lateNovemberUtc)).toEqual([
      '2026-10-01T00:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z'
    ]);
    expect(periodsFor('month', lateNovemberUtc).current.start).toBe(Date.parse('2026-11-30T20:00:00Z'));
    const d = buildDashboard('30d', 'all');
    expect(d.months[d.months.length - 1].month).toBe(businessMonthsBack(1)[0]);
  });
});
