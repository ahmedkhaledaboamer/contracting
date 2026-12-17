import { describe, expect, it } from 'vitest';
import type { AmcContract, AmcTerm } from '../../types/backoffice';
import type { Project } from '../../types/operations';
import {
  addDaysTo,
  amcStatusOf,
  currentTerm,
  expiryThresholdOf,
  localToday,
  remainingDays,
  renewalStart,
  resolveTerm,
  termEnd,
  termStatusOf
} from './amcTerms';
import { warrantyStatusOf, warrantyTermsOf } from './warranty';
import { expiryReminders } from './expiryReminders';
import { computeAutomaticAlerts, reminderLogs, resetAutomaticAlertsForTests } from '../alerts/engine';
import { createAmc, createTicket, renewAmc } from '../backoffice/engine';
import { amcContracts, invoices, preventiveVisits } from '../../data/finance';
import { clients } from '../../data/clients';
import { projects } from '../../data/projects';

const term = (no: number, startDate: string, endDate: string, months?: number): AmcTerm => ({
  no,
  startDate,
  endDate,
  months,
  value: 1000,
  visitsPerYear: 4,
  responseHours: 24,
  partsIncluded: false,
  createdAt: '2026-01-01T00:00:00.000Z'
});

const contract = (terms: AmcTerm[], salesOwnerId?: string): AmcContract => ({
  id: 'amc-test',
  code: 'AMC-TEST',
  projectId: 'p-test',
  clientId: 'c-test',
  salesOwnerId,
  coverage: ['hvac'],
  visitsPerYear: 4,
  responseHours: 24,
  partsIncluded: false,
  value: 1000,
  currency: 'AED',
  startDate: terms[terms.length - 1].startDate,
  endDate: terms[terms.length - 1].endDate,
  terms
});

/** Local noon on a calendar day, so the alert clock never crosses midnight in any time zone. */
const noon = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

describe('AMC term math (calendar months)', () => {
  it('ends the day before the same date, clamping short months', () => {
    expect(termEnd('2026-01-15', 12)).toBe('2027-01-14');
    expect(termEnd('2026-03-01', 6)).toBe('2026-08-31');
    // 31 Jan + 1 month is 28 Feb (no 31 Feb), so the term covers up to 27 Feb.
    expect(termEnd('2026-01-31', 1)).toBe('2026-02-27');
    expect(termEnd('2028-02-29', 12)).toBe('2029-02-27');
    expect(termEnd('2026-07-01', 36)).toBe('2029-06-30');
  });

  it('accepts a custom end date and rejects one before the start', () => {
    expect(resolveTerm('2026-05-10', { endDate: '2026-12-31' })).toEqual({
      startDate: '2026-05-10',
      endDate: '2026-12-31',
      months: undefined
    });
    expect(resolveTerm('2026-05-10', { termMonths: 24 }).endDate).toBe('2028-05-09');
    expect(() => resolveTerm('2026-05-10', { endDate: '2026-05-09' })).toThrow('svc.rules.amcEndBeforeStart');
    expect(() => resolveTerm('2026-05-10', { termMonths: 0 })).toThrow('svc.rules.amcTerm');
  });

  it('counts remaining days with the end day covered', () => {
    expect(remainingDays('2026-12-31', '2026-12-01')).toBe(30);
    expect(remainingDays('2026-12-31', '2026-12-31')).toBe(0);
    expect(remainingDays('2026-12-31', '2027-01-02')).toBe(-2);
  });
});

describe('AMC renewal', () => {
  it('seeds contracts at every reminder threshold, plus renewed and lapsed-renewed histories', () => {
    const today = localToday();
    const thresholds = amcContracts.map((a) => expiryThresholdOf(remainingDays(a.endDate, today)));
    expect(thresholds).toEqual(expect.arrayContaining([30, 15, 7, 0]));
    expect(amcContracts.some((a) => a.terms.length > 1)).toBe(true);
    const warranties = projects
      .filter((p) => p.handover)
      .map((p) => expiryThresholdOf(remainingDays(warrantyTermsOf(p).end, today)));
    expect(warranties).toEqual(expect.arrayContaining([30, 15, 7, 0]));
  });

  it('chains a renewal the day after the current end, or from the renewal day once lapsed', () => {
    expect(renewalStart('2026-12-31', '2026-12-10')).toBe('2027-01-01');
    expect(renewalStart('2026-12-31', '2027-01-01')).toBe('2027-01-01');
    expect(renewalStart('2026-12-31', '2027-02-15')).toBe('2027-02-15');
  });

  it('reports active, expiring, expired and renewed, and keeps earlier terms as renewed', () => {
    const today = '2026-12-01';
    expect(amcStatusOf(contract([term(1, '2026-01-01', '2027-03-31')]), today)).toBe('active');
    expect(amcStatusOf(contract([term(1, '2026-01-01', '2026-12-31')]), today)).toBe('expiring');
    expect(amcStatusOf(contract([term(1, '2025-01-01', '2026-11-30')]), today)).toBe('expired');
    const renewed = contract([term(1, '2026-01-01', '2026-12-31', 12), term(2, '2027-01-01', '2028-12-31', 24)]);
    expect(amcStatusOf(renewed, today)).toBe('renewed');
    expect(termStatusOf(renewed, renewed.terms[0], today)).toBe('renewed');
    expect(termStatusOf(renewed, renewed.terms[1], today)).toBe('upcoming');
    expect(amcStatusOf(renewed, '2027-01-01')).toBe('active');
    // AMC cover follows whichever term covers the day.
    expect(warrantyStatusOf({ projectId: 'p-test', system: 'hvac', amcs: [renewed], at: '2027-06-01' })).toBe('amc');
  });

  it('renews an expiring contract after its end and a lapsed one from today, with history and invoices', () => {
    const today = localToday();
    const expiring = amcContracts.find((a) => amcStatusOf(a, today) === 'expiring')!;
    const oldEnd = expiring.endDate;
    const terms = expiring.terms.length;
    renewAmc({ id: expiring.id, termMonths: 24, value: 9000 });
    expect(expiring.terms).toHaveLength(terms + 1);
    expect(currentTerm(expiring)).toMatchObject({
      startDate: addDaysTo(oldEnd, 1),
      endDate: termEnd(addDaysTo(oldEnd, 1), 24),
      months: 24,
      value: 9000
    });
    expect(expiring.endDate).toBe(currentTerm(expiring).endDate);
    expect(amcStatusOf(expiring, today)).toBe('renewed');
    expect(invoices.some((i) => i.amcId === expiring.id && i.net === 9000)).toBe(true);
    expect(() => renewAmc({ id: expiring.id, value: 1 })).toThrow('svc.rules.amcRenewed');

    const lapsed = amcContracts.find((a) => amcStatusOf(a, today) === 'expired')!;
    renewAmc({ id: lapsed.id, endDate: addDaysTo(today, 200), value: 4000, partsIncluded: true });
    expect(currentTerm(lapsed)).toMatchObject({ startDate: today, endDate: addDaysTo(today, 200), months: undefined });
    expect(currentTerm(lapsed).partsIncluded).toBe(true);
    expect(amcStatusOf(lapsed, today)).toBe('active');
  });
});

describe('warranty from the handover date', () => {
  const base = { endDate: '2026-01-20T00:00:00.000Z' } as Pick<Project, 'handover' | 'endDate'>;

  it('starts on the signed certificate date and runs whole calendar months', () => {
    const signed = {
      ...base,
      handover: {
        certificateCode: 'HC-001',
        warrantyStart: '2026-03-01',
        warrantyMonths: 24,
        signedAt: '2026-03-31'
      }
    };
    expect(warrantyTermsOf(signed)).toEqual({
      start: '2026-03-31',
      months: 24,
      end: '2028-03-30',
      source: 'certificate'
    });
    const unsigned = {
      ...base,
      handover: { certificateCode: 'HC-001', warrantyStart: '2026-03-01', warrantyMonths: 12 }
    };
    expect(warrantyTermsOf(unsigned)).toMatchObject({ start: '2026-03-01', end: '2027-02-28', source: 'handover' });
    // Without a handover the catalog term for the system applies from the project end.
    expect(warrantyTermsOf(base, 'waterproofing')).toMatchObject({
      start: '2026-01-20',
      months: 120,
      end: '2036-01-19'
    });
  });

  it('keeps ticket cover in warranty through the last day', () => {
    const project = {
      ...base,
      handover: { certificateCode: 'HC-001', warrantyStart: '2026-03-01', warrantyMonths: 12 }
    };
    const status = (at: string) => warrantyStatusOf({ projectId: 'p', project, amcs: [], at });
    expect(status('2027-02-28')).toBe('inWarranty');
    expect(status('2027-03-01')).toBe('expired');
  });
});

describe('AMC and warranty expiry alerts', () => {
  it('maps remaining days to the 30 / 15 / 7 day and expiry thresholds', () => {
    expect([31, 30, 16, 15, 8, 7, 1, 0, -30, -31].map((days) => expiryThresholdOf(days))).toEqual([
      undefined,
      30,
      30,
      15,
      15,
      7,
      7,
      0,
      0,
      undefined
    ]);
  });

  it('fires each threshold once per contract term and warranty, also when a day is missed', () => {
    resetAutomaticAlertsForTests();
    const amc = contract([term(1, '2026-01-01', '2026-12-31', 12)], 'emp-12');
    const project = structuredClone(projects[0]);
    project.id = 'p-alert';
    project.code = 'PRJ-ALERT';
    // 12 months from 15 Jan ends on 14 Jan 2027.
    project.handover = { certificateCode: 'HC-ALERT', warrantyStart: '2026-01-15', warrantyMonths: 12 };
    const notifications: Parameters<typeof computeAutomaticAlerts>[0]['notifications'] = [];
    // Every day from 40 days before the AMC end to 10 days after the warranty end, skipping a few days.
    for (let day = '2026-11-21'; day <= '2027-01-24'; day = addDaysTo(day, 1)) {
      if (day === '2026-12-01' || day === '2026-12-16') continue;
      for (let run = 0; run < 2; run++)
        computeAutomaticAlerts({
          now: noon(day),
          tasks: [],
          projects: [project],
          invoices: [],
          amcs: [amc],
          notifications,
          leads: []
        });
    }
    const thresholds = (kind: string) => reminderLogs.filter((r) => r.kind === kind).map((r) => r.threshold);
    expect(thresholds('amc')).toEqual([30, 15, 7, 0]);
    expect(thresholds('warranty')).toEqual([30, 15, 7, 0]);
    expect(reminderLogs.find((r) => r.kind === 'amc' && r.threshold === 30)?.days).toBe(29);
    const amcAlerts = notifications.filter((n) => n.link === `/service/amc?open=${amc.id}`);
    expect(amcAlerts.filter((n) => n.dept === 'maintenance')).toHaveLength(4);
    // Sales cannot open the AMC register: its copy opens the customer's page, where the renewal is offered.
    const salesAlerts = notifications.filter((n) => n.dept === 'sales' && n.recipientId === 'emp-12');
    expect(salesAlerts).toHaveLength(4);
    expect(salesAlerts.every((n) => n.link === `/clients/${amc.clientId}`)).toBe(true);
    expect(notifications.filter((n) => n.link === '/service/warranty?open=p-alert')).toHaveLength(4);
  });

  it('sends only the tightest threshold when first seen late, and is quiet while a renewal is booked', () => {
    const late = contract([term(1, '2026-01-01', '2026-12-31', 12)]);
    const at5 = expiryReminders({ amcs: [late], projects: [], today: '2026-12-26', maintenanceManagerId: 'm' });
    expect(at5.map((r) => r.threshold)).toEqual([7]);
    const renewed = contract([term(1, '2026-01-01', '2026-12-31'), term(2, '2027-01-01', '2027-12-31')]);
    expect(expiryReminders({ amcs: [renewed], projects: [], today: '2026-12-26', maintenanceManagerId: 'm' })).toEqual(
      []
    );
    // The new term gets its own reminders.
    const next = expiryReminders({ amcs: [renewed], projects: [], today: '2027-12-20', maintenanceManagerId: 'm' });
    expect(next[0]).toMatchObject({ threshold: 15, key: 'amc-amc-test-t2-15' });
  });
});

describe('AMC on a system another company installed', () => {
  const base = {
    startDate: new Date().toISOString().slice(0, 10),
    termMonths: 12,
    visitsPerYear: 4,
    responseHours: 24,
    partsIncluded: false,
    value: 6_000
  };

  it('needs the client, the site and the systems covered, then schedules visits and invoices without a project', () => {
    const client = clients[clients.length - 1];
    expect(() =>
      createAmc({ ...base, clientId: client.id, siteAddress: 'Villa 12, Arabian Ranches', coverage: [] })
    ).toThrow('svc.rules.amcCoverage');
    expect(() => createAmc({ ...base, clientId: client.id, siteAddress: '', coverage: ['hvac'] })).toThrow(
      'svc.rules.amcSite'
    );

    const amc = createAmc(
      {
        ...base,
        clientId: client.id,
        siteAddress: 'Villa 12, Arabian Ranches',
        coverage: ['hvac'],
        installedBy: 'Breezeway AC Services'
      },
      'emp-16'
    );
    expect([amc.projectId, amc.site?.address, amc.installedBy, amc.coverage]).toEqual([
      undefined,
      'Villa 12, Arabian Ranches',
      'Breezeway AC Services',
      ['hvac']
    ]);
    expect(preventiveVisits.filter((v) => v.amcId === amc.id)).toHaveLength(4);
    expect(invoices.find((i) => i.amcId === amc.id)?.projectId).toBeUndefined();

    // A ticket from this client on a covered system is under the AMC, though there is no project.
    const ticket = createTicket({
      kind: 'ticket',
      clientId: client.id,
      system: 'hvac',
      subject: { en: 'AC not cooling', ar: '' }
    });
    expect(ticket.warranty).toBe('amc');
  });
});
