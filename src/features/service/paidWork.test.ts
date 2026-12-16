import { describe, expect, it } from 'vitest';
import { invoices, preventiveVisits, tickets } from '../../data/finance';
import { maintenanceTeam } from '../../data/team';
import type { AppNotification } from '../../types/domain';
import { computeAutomaticAlerts } from '../alerts/engine';
import { assignTicket, closeTicket, completeVisit, createTicket, reviewVisitReport } from '../backoffice/engine';
import { localToday } from './amcTerms';
import { answerTicketQuote, decideTicketQuote, setTicketQuote, waiveTicketQuote } from './paidWork';

const MANAGER = 'emp-47';
const GM = 'emp-2';
const TECH = maintenanceTeam[0].id;

function uncovered(managerId: string) {
  const sample = tickets[0];
  const t = createTicket({
    kind: 'ticket',
    clientId: sample.clientId,
    system: sample.system,
    subject: { en: 'Water heater not heating', ar: 'السخان لا يسخن' }
  });
  t.warranty = 'expired';
  assignTicket(t.id, TECH, managerId);
  return t;
}

describe('SRV-01 paid work', () => {
  const lines = [
    { kind: 'labor' as const, description: 'Two hours', qty: 2, unitPrice: 150, unitCost: 60 },
    { kind: 'part' as const, description: 'Heating element', qty: 1, unitPrice: 700, unitCost: 400 }
  ];

  it('is priced, approved, accepted and invoiced before the ticket is resolved', async () => {
    const { roles } = await import('../../lib/permissions');
    const manager = roles.find((r) => r.id === 'maintenanceManager')?.userId ?? MANAGER;
    const t = uncovered(manager);
    expect(() => closeTicket(t.id, TECH, { workDone: 'New heating element' })).toThrow('svc.quote.needed');
    setTicketQuote(t.id, lines, manager);
    expect(t.quote).toMatchObject({ net: 1000, total: 1050, cost: 520, status: 'pendingApproval' });
    expect(() => answerTicketQuote(t.id, true, 'By phone', manager)).toThrow('svc.quote.notApproved');
    decideTicketQuote(t.id, true, GM);
    answerTicketQuote(t.id, true, 'Email of today', manager);
    expect(invoices.find((i) => i.id === t.quote?.invoiceId)).toMatchObject({
      kind: 'service',
      status: 'pendingApproval',
      total: 1050
    });
    expect(() => waiveTicketQuote(t.id, 'Goodwill', GM)).toThrow('svc.quote.accepted');
    expect(closeTicket(t.id, TECH, { workDone: 'New heating element' }).status).toBe('resolved');
  });

  it('can be waived with a reason', async () => {
    const { roles } = await import('../../lib/permissions');
    const t = uncovered(roles.find((r) => r.id === 'maintenanceManager')?.userId ?? MANAGER);
    expect(() => waiveTicketQuote(t.id, '', GM)).toThrow('svc.quote.reason');
    waiveTicketQuote(t.id, 'Goodwill', GM);
    expect(closeTicket(t.id, TECH, { workDone: 'Fixed' }).status).toBe('resolved');
  });
});

describe('SRV-02 visit report and missed visits', () => {
  const visit = preventiveVisits.find((v) => v.status === 'scheduled')!;

  it('alerts the manager about a missed visit, then the GM', () => {
    visit.date = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const notifications: AppNotification[] = [];
    const run = () =>
      computeAutomaticAlerts({
        tasks: [],
        projects: [],
        invoices: [],
        amcs: [],
        notifications,
        leads: [],
        leaves: [],
        visits: [visit]
      });
    run();
    run();
    expect(notifications.map((x) => x.dept)).toEqual(['maintenance']);
    visit.date = new Date(Date.now() - 4 * 86_400_000).toISOString();
    run();
    expect(notifications.map((x) => x.dept).sort()).toEqual(['maintenance', 'maintenance', 'management']);
  });

  it('ends a visit only with a signed report, which the manager may return once', () => {
    visit.date = `${localToday()}T06:00:00.000Z`;
    const report = {
      workDone: 'Cleaned',
      arrivedAt: '10:00',
      leftAt: '11:00',
      materials: [],
      photos: [],
      signedBy: 'Mr Ali',
      signature: 'data:'
    };
    expect(() => completeVisit(visit.id, { ...report, signature: '' }, TECH)).toThrow('svc.rules.signatureRequired');
    expect(() => completeVisit(visit.id, { ...report, leftAt: '09:00' }, TECH)).toThrow('svc.rules.visitTimes');
    completeVisit(visit.id, report, TECH);
    expect(() => completeVisit(visit.id, report, TECH)).toThrow('svc.rules.visitDone');
    expect(() => reviewVisitReport(visit.id, true, TECH)).toThrow('svc.report.own');
    reviewVisitReport(visit.id, false, GM, 'Add the photos');
    expect(() => completeVisit(visit.id, { ...report, outcome: 'unresolved' }, TECH)).toThrow(
      'svc.rules.findingsRequired'
    );
    expect(
      completeVisit(visit.id, { ...report, outcome: 'unresolved', findings: 'AC fan noisy' }, TECH).report?.outcome
    ).toBe('unresolved');
    expect(reviewVisitReport(visit.id, true, GM).report?.review.status).toBe('approved');
  });
});
