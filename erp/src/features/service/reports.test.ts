import { describe, expect, it } from 'vitest';
import type { Ticket } from '../../types/backoffice';
import type { AppSettings } from '../../data/settings';
import { breachesByPriority, breachesByTechnician, businessHoursBetween, repeatFaults, slaBreaches } from './reports';

// Working week Sunday–Thursday, 08:00–17:00 (Settings defaults). 16 Nov 2026 is a Monday.
const settings: Pick<AppSettings, 'businessHours' | 'slaHours'> = {
  businessHours: { start: 8, end: 17, weekdays: [0, 1, 2, 3, 4] },
  slaHours: { critical: 1, high: 4, medium: 9, low: 9 }
};
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();

let n = 0;
const ticket = (over: Partial<Ticket>): Ticket => ({
  id: `t-${++n}`,
  code: `TKT-${n}`,
  kind: 'ticket',
  maintenance: 'corrective',
  clientId: 'cl-1',
  projectId: 'p-1',
  system: 'hvac',
  subject: { en: 'AC not cooling', ar: 'المكيّف لا يبرّد' },
  priority: 'medium',
  status: 'assigned',
  openedAt: at(16, 9),
  slaDue: at(16, 18),
  photos: [],
  history: [],
  ...over
});

describe('business hours between two times', () => {
  it('skips nights and the weekend', () => {
    expect(businessHoursBetween(at(16, 9), at(16, 11, 30), settings.businessHours)).toBe(2.5);
    // Thursday 15:00 to Sunday 09:00: two hours on Thursday, Friday and Saturday off, one hour on Sunday.
    expect(businessHoursBetween(at(19, 15), at(22, 9), settings.businessHours)).toBe(3);
    expect(businessHoursBetween(at(16, 18), at(17, 7), settings.businessHours)).toBe(0);
  });
});

describe('SLA breaches', () => {
  const now = new Date(at(17, 12)).getTime();
  const critical = ticket({ priority: 'critical', openedAt: at(16, 9), firstResponseAt: at(16, 11, 30), techId: 'e1' });
  const highOverWeekend = ticket({ priority: 'high', openedAt: at(19, 15), firstResponseAt: at(22, 9), techId: 'e1' });
  const medium = ticket({ priority: 'medium', openedAt: at(16, 16), firstResponseAt: at(18, 9), techId: 'e2' });
  const waiting = ticket({ priority: 'low', status: 'open', openedAt: at(16, 8) });
  const fresh = ticket({ priority: 'critical', status: 'open', openedAt: at(17, 11, 50) });
  const rows = slaBreaches([critical, highOverWeekend, medium, waiting, fresh], settings, now);

  it('measures the first response in business hours against the priority SLA', () => {
    const byId = Object.fromEntries(rows.map((r) => [r.ticket.id, r]));
    expect(byId[critical.id]).toMatchObject({ responseHours: 2.5, slaHours: 1, breachHours: 1.5, stillOpen: false });
    // 66 wall-clock hours, but only 3 business hours: within the 4-hour SLA.
    expect(byId[highOverWeekend.id]).toBeUndefined();
    // Monday 1 h + Tuesday 9 h + Wednesday 1 h = 11 h against one business day (9 h).
    expect(byId[medium.id]).toMatchObject({ responseHours: 11, breachHours: 2 });
    expect(byId[fresh.id]).toBeUndefined();
  });

  it('lists open tickets that are already past the SLA', () => {
    const open = rows.find((r) => r.ticket.id === waiting.id);
    expect(open).toMatchObject({ stillOpen: true, responseHours: 13, breachHours: 4 });
  });

  it('reads the SLA from settings', () => {
    const stricter = { ...settings, slaHours: { ...settings.slaHours, high: 2 } };
    expect(slaBreaches([highOverWeekend], stricter, now).map((r) => r.breachHours)).toEqual([1]);
  });

  it('counts breaches per priority and technician', () => {
    expect(breachesByPriority(rows)).toEqual({ critical: 1, medium: 1, low: 1 });
    expect(breachesByTechnician(rows)).toEqual({ e1: 1, e2: 1, '': 1 });
  });
});

describe('repeat faults', () => {
  const day = (d: number) => new Date(2026, 0, 1 + d, 10).toISOString();
  const s1 = [0, 30, 200].map((d) => ticket({ serial: 'SN-1', openedAt: day(d), warranty: 'inWarranty' }));
  const lone = ticket({ serial: 'SN-2', openedAt: day(5) });
  const noSerial = [0, 10].map((d) => ticket({ projectId: 'p-9', system: 'electrical', openedAt: day(d) }));
  const otherSystem = ticket({ projectId: 'p-9', system: 'plumbing', openedAt: day(3) });
  const tickets = [...s1, lone, ...noSerial, otherSystem];

  it('groups by serial, or by project and system without a serial, within the window', () => {
    const groups = repeatFaults(tickets, 90);
    expect(groups.map((g) => g.key).sort()).toEqual(['project:p-9:electrical', 'serial:SN-1']);
    const device = groups.find((g) => g.serial === 'SN-1');
    expect(device?.tickets.map((t) => t.id)).toEqual([s1[0].id, s1[1].id]);
    expect(device).toMatchObject({ firstAt: day(0), lastAt: day(30), warranty: 'inWarranty' });
  });

  it('follows the configured window', () => {
    expect(repeatFaults(tickets, 200).find((g) => g.serial === 'SN-1')?.tickets).toHaveLength(3);
    expect(repeatFaults(tickets, 7).map((g) => g.key)).toEqual([]);
  });
});
