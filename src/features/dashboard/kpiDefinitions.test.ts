import { describe, expect, it } from 'vitest';
import type { Invoice, Ticket } from '../../types/backoffice';
import type { Deal } from '../../types/domain';
import type { Project } from '../../types/operations';
import { progressAt, recognizedIn } from '../../utils/projects';
import { buildDashboard } from './buildDashboard';
import { closedAt, dsoDays, quoteConversion, salesPerformance, slaCompliance } from './calculations';
import { metricById } from './metricDictionary';

/** Requirements v0.2 §4 "Recommended KPI definitions", as the dashboard computes them. */
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-09T08:00:00Z');
const iso = (daysFromNow: number) => new Date(NOW + daysFromNow * DAY).toISOString();
const period = { start: NOW - 30 * DAY, end: NOW + 1 };

describe('quote conversion % (count, and value separately)', () => {
  const steps = [
    { quotationId: 'q1', createdAt: iso(-20), sent: true, signed: true },
    { quotationId: 'q2', createdAt: iso(-10), sent: true, signed: false },
    { quotationId: 'q3', createdAt: iso(-5), sent: true, signed: false },
    // Not sent (a draft) and from an earlier cohort: neither counts.
    { quotationId: 'q4', createdAt: iso(-3), sent: false, signed: false },
    { quotationId: 'q5', createdAt: iso(-90), sent: true, signed: true }
  ];
  const net: Record<string, number> = { q1: 300, q2: 100, q3: 200, q4: 999, q5: 999 };

  it('divides the quotations won by those sent in the same cohort', () => {
    const c = quoteConversion(steps, (id) => net[id], period);
    expect(c.count).toBeCloseTo(33.33, 2);
    expect(c.value).toBe(50);
  });

  it('is zero when nothing was sent in the period', () => {
    expect(quoteConversion([], () => 0, period)).toEqual({ count: 0, value: 0 });
  });
});

describe('win rate %: deals closed in the period', () => {
  const deal = (id: string, stage: Deal['stage'], createdAt: string, lostRequests?: Deal['lostRequests']) => ({
    id,
    stage,
    value: 100,
    createdAt,
    lostRequests
  });
  const lost = (decidedAt: string) =>
    [
      {
        reason: 'price',
        fromStage: 'negotiation',
        requestedBy: 'emp-4',
        requestedAt: decidedAt,
        status: 'approved',
        decidedAt
      }
    ] as Deal['lostRequests'];
  const deals = [
    // Created long ago, won (signed) in the period: counts.
    deal('d1', 'won', iso(-200)),
    // Created in the period but signed before it started cannot happen; created and lost long ago: does not count.
    deal('d2', 'lost', iso(-200), lost(iso(-100))),
    // Lost in the period.
    deal('d3', 'lost', iso(-200), lost(iso(-2))),
    deal('d4', 'handover', iso(-150)),
    deal('d5', 'negotiation', iso(-1))
  ];
  const contracts = [
    { dealId: 'd1', value: 100, signedAt: iso(-5) },
    { dealId: 'd4', value: 100, signedAt: iso(-120) }
  ];

  it('dates a close by the signature or the approved lost request', () => {
    const signed = new Map(contracts.map((c) => [c.dealId, c.signedAt]));
    expect(closedAt(deals[0], signed)).toBe(iso(-5));
    expect(closedAt(deals[2], signed)).toBe(iso(-2));
    expect(closedAt(deals[4], signed)).toBeUndefined();
  });

  it('counts won ÷ (won + lost) among the deals closed in the period', () => {
    const s = salesPerformance({ deals, contracts, monthlyTarget: 0, probability: () => 0 }, period);
    expect(s.winRate).toBe(50);
  });
});

describe('recognized revenue and the margins on it', () => {
  const report = (areaId: string, percent: number, reviewedAt: string) => ({
    id: `${areaId}-${percent}`,
    projectId: 'p1',
    areaId,
    reportedPercent: percent,
    reportedBy: 'emp-19',
    reportedAt: reviewedAt,
    status: 'approved' as const,
    reviewedAt
  });
  const project = {
    value: 100_000,
    areas: [{ id: 'a1' }, { id: 'a2' }] as Project['areas'],
    progressSubmissions: [
      report('a1', 40, iso(-60)),
      report('a2', 20, iso(-60)),
      report('a1', 80, iso(-10)),
      { ...report('a2', 90, iso(-5)), status: 'rejected' as const }
    ]
  };

  it('takes the progress approved by each date', () => {
    expect(progressAt(project, period.start)).toBe(30);
    expect(progressAt(project, period.end)).toBe(50);
  });

  it('recognizes the contract value of the progress made in the period', () => {
    expect(recognizedIn([project], period)).toBe(20_000);
  });

  it('defines both margins on recognized revenue', () => {
    expect(metricById.grossMargin.formula).toMatch(/recognized revenue/i);
    expect(metricById.netMargin.formula).toMatch(/recognized revenue/i);
  });
});

describe('DSO and SLA compliance', () => {
  const inv = (issueDate: string, total: number, paid: number, status: Invoice['status'] = 'sent') =>
    ({ status, issueDate, total, paid }) as Invoice;

  it('DSO: closing receivables ÷ invoiced in the period × days', () => {
    const rows = [inv(iso(-20), 30_000, 0), inv(iso(-50), 10_000, 4_000), inv(iso(-5), 99_000, 0, 'pendingApproval')];
    // Closing 36,000 ÷ invoiced 30,000 × 30 days.
    expect(dsoDays(rows, period, NOW)).toBe(36);
    expect(dsoDays([], period, NOW)).toBe(0);
  });

  it('SLA compliance: closed tickets that met their SLA ÷ tickets closed in the period', () => {
    const ticket = (resolvedAt: string | undefined, firstResponseAt: string | undefined, slaDue: string) =>
      ({ resolvedAt, firstResponseAt, slaDue }) as Ticket;
    const rows = [
      ticket(iso(-3), iso(-10), iso(-9)),
      ticket(iso(-2), iso(-8), iso(-9)),
      ticket(iso(-1), undefined, iso(-4)),
      ticket(iso(-1), iso(-6), iso(-5)),
      // Still open, or closed before the period: not counted.
      ticket(undefined, iso(-2), iso(-1)),
      ticket(iso(-60), iso(-70), iso(-69))
    ];
    expect(slaCompliance(rows, period)).toBe(50);
  });

  it('the dashboard shows DSO and the value conversion with the period figures', () => {
    const d = buildDashboard('12m', 'all');
    expect(Number.isFinite(d.collections.dso)).toBe(true);
    expect(d.kpis.conversionValue.value).toBeGreaterThanOrEqual(0);
    expect(metricById.dso.state).toBe('live');
  }, 60_000);
});
