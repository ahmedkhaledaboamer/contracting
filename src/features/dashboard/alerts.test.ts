import { describe, expect, it } from 'vitest';
import { operationalAlerts, type AlertSources } from './alerts';
import { buildDashboard } from './buildDashboard';

const NOW = Date.parse('2026-12-01T09:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const owners = { accounts: 'emp-13', store: 'emp-43', service: 'emp-47' };
const stock = (q: number) => ({ 'wh-dubai': q, 'wh-abudhabi': 0, 'wh-sharjah': 0 });

const sources: AlertSources = {
  invoices: [
    { id: 'i1', code: 'INV-1', status: 'overdue', dueDate: daysAgo(75), total: 1000, paid: 200 },
    { id: 'i2', code: 'INV-2', status: 'overdue', dueDate: daysAgo(10), total: 500, paid: 0 },
    // Overdue but nothing collectable (all retention held back): no alert.
    {
      id: 'i3',
      code: 'INV-3',
      status: 'overdue',
      dueDate: daysAgo(40),
      total: 100,
      paid: 90,
      retention: { percent: 10, amount: 10, releaseDate: daysAgo(-90), setBy: 'emp-13', setAt: daysAgo(50) }
    },
    { id: 'i4', code: 'INV-4', status: 'sent', dueDate: daysAgo(-5), total: 100, paid: 0 }
  ],
  tickets: [
    { id: 't1', code: 'TKT-1', slaDue: daysAgo(2), techId: 'emp-16' },
    { id: 't2', code: 'TKT-2', slaDue: daysAgo(1) },
    { id: 't3', code: 'TKT-3', slaDue: daysAgo(3), firstResponseAt: daysAgo(4) }
  ],
  projects: [
    { id: 'p1', code: 'PRJ-1', pmId: 'emp-12', endDate: daysAgo(12), status: 'active' },
    { id: 'p2', code: 'PRJ-2', pmId: 'emp-12', endDate: daysAgo(90), status: 'completed' },
    { id: 'p3', code: 'PRJ-3', pmId: 'emp-12', endDate: daysAgo(-30), status: 'active' }
  ],
  items: [
    { id: 'it1', sku: 'SKU-1', stock: stock(0), minStock: 5 },
    { id: 'it2', sku: 'SKU-2', stock: stock(3), minStock: 5 },
    { id: 'it3', sku: 'SKU-3', stock: stock(9), minStock: 5 }
  ]
} as AlertSources;

describe('operational alerts (DASH-08)', () => {
  const rows = operationalAlerts(sources, owners, NOW);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

  it('lists each record that needs action with its owner, due date, severity and link', () => {
    expect(rows.map((r) => r.id).sort()).toEqual(
      [
        'delayedProject:p1',
        'lowStock:it1',
        'lowStock:it2',
        'overdueInvoice:i1',
        'overdueInvoice:i2',
        'slaBreach:t1',
        'slaBreach:t2'
      ].sort()
    );
    expect(byId['overdueInvoice:i1']).toMatchObject({
      severity: 'high',
      ownerId: 'emp-13',
      days: 75,
      amount: 800,
      link: '/finance/invoices?open=i1'
    });
    expect(byId['overdueInvoice:i2']).toMatchObject({ severity: 'low', days: 10, amount: 500 });
    expect(byId['slaBreach:t1']).toMatchObject({ severity: 'high', ownerId: 'emp-16' });
    expect(byId['slaBreach:t2'].ownerId).toBe('emp-47');
    expect(byId['delayedProject:p1']).toMatchObject({
      severity: 'medium',
      ownerId: 'emp-12',
      days: 12,
      link: '/projects/p1'
    });
    expect(byId['lowStock:it1']).toMatchObject({ severity: 'high', ownerId: 'emp-43', amount: 5 });
    expect(byId['lowStock:it2']).toMatchObject({ severity: 'medium', amount: 2 });
  });

  it('puts the most severe and the longest late first', () => {
    expect(rows.map((r) => r.severity)).toEqual(['high', 'high', 'high', 'high', 'medium', 'medium', 'low']);
    expect(rows[0].id).toBe('overdueInvoice:i1');
  });

  it('is on the dashboard, counted in full and listed ten at most', () => {
    const { alerts } = buildDashboard('30d', 'all');
    expect(alerts.rows.length).toBeLessThanOrEqual(10);
    expect(alerts.total).toBeGreaterThanOrEqual(alerts.rows.length);
    // Most severe first, so the listed high alerts are all of them up to ten.
    expect(alerts.rows.filter((r) => r.severity === 'high').length).toBe(Math.min(alerts.high, 10));
    alerts.rows.forEach((r) => expect(r.link).toMatch(/^\//));
  });
});
