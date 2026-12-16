import { beforeEach, describe, expect, it } from 'vitest';
import { computeAutomaticAlerts, resetAutomaticAlertsForTests } from '../alerts/engine';
import { employeeDocuments } from '../../data/hr';
import { roles } from '../../lib/permissions';
import type { AppNotification } from '../../types/domain';
import type { EmployeeDocument } from '../../types/backoffice';

const DAY = 86_400_000;
const HR_MANAGER = roles.find((r) => r.id === 'hrManager')?.userId;
const start = new Date('2026-11-17T06:00:00Z');
const run = (notifications: AppNotification[], documents: EmployeeDocument[], now: Date) =>
  computeAutomaticAlerts({
    now,
    tasks: [],
    projects: [],
    invoices: [],
    amcs: [],
    notifications,
    leads: [],
    leaves: [],
    documents
  });

describe('employee document expiry notifications', () => {
  beforeEach(() => resetAutomaticAlertsForTests());

  it('notifies the HR Manager once at <=30, <=15, <=7 days and on expiry, with a link', () => {
    const visa: EmployeeDocument = {
      id: 'doc-visa',
      employeeId: 'emp-6',
      kind: 'residency',
      number: 'VISA-1',
      expiry: new Date(start.getTime() + 40 * DAY).toISOString()
    };
    const notifications: AppNotification[] = [];
    // The check runs every day from 40 days before to 3 days after expiry.
    for (let day = 0; day <= 43; day++) run(notifications, [visa], new Date(start.getTime() + day * DAY));
    const titles = notifications.map((n) => n.title.en).reverse();
    expect(titles).toEqual([
      expect.stringMatching(/^Residence visa expires in 30 days/),
      expect.stringMatching(/^Residence visa expires in 15 days/),
      expect.stringMatching(/^Residence visa expires in 7 days/),
      expect.stringMatching(/^Residence visa expired/)
    ]);
    notifications.forEach((n) =>
      expect(n).toMatchObject({ dept: 'hr', recipientId: HR_MANAGER, link: `/hr/documents?open=${visa.id}` })
    );
    expect(notifications[0].title.ar).toContain('تأشيرة الإقامة');
  });

  it('alerts a check that runs late at the stage reached, not only on the exact day', () => {
    const card: EmployeeDocument = {
      id: 'doc-labour',
      employeeId: 'emp-12',
      kind: 'labourCard',
      number: 'LC-1',
      expiry: new Date(start.getTime() + 12 * DAY).toISOString()
    };
    const notifications: AppNotification[] = [];
    run(notifications, [card], start);
    run(notifications, [card], new Date(start.getTime() + DAY));
    expect(notifications).toHaveLength(1);
    expect(notifications[0].title.en).toMatch(/^Labour card expires in 12 days/);
    // A renewed card (new expiry date) starts its alerts again.
    run(notifications, [{ ...card, expiry: new Date(start.getTime() + 25 * DAY).toISOString() }], start);
    expect(notifications).toHaveLength(2);
  });

  it('produces alerts from the seeded documents', () => {
    const notifications: AppNotification[] = [];
    run(notifications, employeeDocuments, new Date());
    const ids = notifications.map((n) => n.id);
    for (const id of ['dc-alert-30', 'dc-alert-15', 'dc-alert-7', 'dc-alert-labour', 'dc-alert-expired'])
      expect(ids.some((value) => value.includes(id))).toBe(true);
    // The proposal example (visa expiring 15 Feb 2027) alerts at 30 days, on 16 Jan 2027.
    const visa = employeeDocuments.filter((d) => d.id === 'dc-visa-2027-02-15');
    const january: AppNotification[] = [];
    run(january, visa, new Date('2027-01-16T08:00:00Z'));
    expect(january.map((n) => n.title.en)).toEqual([expect.stringMatching(/expires in 30 days/)]);
  });
});
