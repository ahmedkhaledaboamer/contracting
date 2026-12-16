import { describe, expect, it } from 'vitest';
import {
  addTicketNote,
  createTicket,
  createWarrantyClaim,
  decideWarrantyClaim,
  reschedulePreventiveVisit,
  schedulePreventiveVisit,
  updateAmc,
  updateTicket
} from '../backoffice/engine';
import { amcContracts, devices, preventiveVisits, tickets } from '../../data/finance';
import { maintenanceTeam } from '../../data/team';
import { roles } from '../../lib/permissions';
import { addDaysTo, currentTerm, localToday } from './amcTerms';

const managerId = roles.find((r) => r.id === 'maintenanceManager')!.userId;
const otherId = roles.find((r) => r.id === 'customerServiceAgent')!.userId;

describe('ticket edit and notes', () => {
  it('edits an open ticket; only the Maintenance Manager changes priority', () => {
    const open = tickets.find((x) => x.status === 'open')!;
    const before = open.priority;
    const next = before === 'high' ? 'low' : 'high';
    expect(() =>
      updateTicket({ id: open.id, subject: open.subject, system: open.system, priority: next }, otherId)
    ).toThrow('svc.rules.managerOnly');
    const edited = updateTicket(
      {
        id: open.id,
        subject: { en: 'Fixed subject', ar: 'Fixed subject' },
        description: { en: 'Detail', ar: 'Detail' },
        system: open.system
      },
      otherId
    );
    expect(edited.subject.en).toBe('Fixed subject');
    expect(edited.description?.en).toBe('Detail');
    expect(edited.priority).toBe(before);
    expect(
      updateTicket({ id: open.id, subject: open.subject, system: open.system, priority: next }, managerId).priority
    ).toBe(next);
  });

  it('refuses edits once resolved', () => {
    const done = tickets.find((x) => x.status === 'closed')!;
    expect(() => updateTicket({ id: done.id, subject: done.subject, system: done.system }, managerId)).toThrow(
      'svc.rules.alreadyResolved'
    );
  });

  it('keeps comments and lets only the assigned technician or manager write the visit report', () => {
    const t = createTicket(
      { kind: 'ticket', clientId: tickets[0].clientId, system: tickets[0].system, subject: { en: 'x', ar: 'x' } },
      managerId
    );
    addTicketNote({ id: t.id, kind: 'comment', text: 'Called the client' }, otherId);
    expect(t.notes?.[0].text).toBe('Called the client');
    expect(() => addTicketNote({ id: t.id, kind: 'visit', text: 'a', workDone: 'b' }, managerId)).toThrow(
      'svc.rules.notAssigned'
    );
    t.techId = maintenanceTeam[0].id;
    t.status = 'inProgress';
    expect(() => addTicketNote({ id: t.id, kind: 'visit', text: 'a', workDone: 'b' }, otherId)).toThrow(
      'svc.rules.visitReportTech'
    );
    expect(() => addTicketNote({ id: t.id, kind: 'visit', text: 'a', workDone: ' ' }, t.techId!)).toThrow(
      'svc.rules.workDoneRequired'
    );
    addTicketNote(
      { id: t.id, kind: 'visit', text: 'Loose cable', workDone: 'Re-terminated', partsUsed: 'RJ45 x2' },
      t.techId
    );
    expect(t.notes?.[0]).toMatchObject({ kind: 'visit', workDone: 'Re-terminated', partsUsed: 'RJ45 x2' });
  });
});

describe('preventive visits and AMC edit', () => {
  const today = localToday();
  const active = () =>
    amcContracts.find((a) => currentTerm(a).endDate > addDaysTo(today, 10) && currentTerm(a).startDate <= today)!;

  it('books and moves a visit inside the contract term', () => {
    const amc = active();
    const day = addDaysTo(today, 5);
    const visit = schedulePreventiveVisit({ amcId: amc.id, date: day, engineerId: maintenanceTeam[0].id });
    expect(preventiveVisits).toContain(visit);
    expect(() =>
      schedulePreventiveVisit({ amcId: amc.id, date: addDaysTo(today, -3), engineerId: maintenanceTeam[0].id })
    ).toThrow('svc.rules.visitPast');
    expect(() =>
      schedulePreventiveVisit({
        amcId: amc.id,
        date: addDaysTo(currentTerm(amc).endDate, 400),
        engineerId: maintenanceTeam[0].id
      })
    ).toThrow('svc.rules.visitOutsideAmc');
    const move = { id: visit.id, date: addDaysTo(today, 7), engineerId: maintenanceTeam[1].id };
    expect(() => reschedulePreventiveVisit(move, 'emp-16')).toThrow('svc.rules.moveReason');
    const moved = reschedulePreventiveVisit(
      {
        id: visit.id,
        date: addDaysTo(today, 7),
        engineerId: maintenanceTeam[1].id,
        reason: 'Customer asked'
      },
      'emp-16'
    );
    expect(moved.moves?.[0]).toMatchObject({ from: day, reason: 'Customer asked' });
    expect(moved.date.slice(0, 10)).toBe(addDaysTo(today, 7));
    visit.status = 'done';
    expect(() =>
      reschedulePreventiveVisit({ id: visit.id, date: day, engineerId: maintenanceTeam[0].id }, 'emp-16')
    ).toThrow('svc.rules.visitDone');
  });

  it('edits the current term coverage', () => {
    const amc = active();
    const term = currentTerm(amc);
    const updated = updateAmc({
      id: amc.id,
      endDate: term.endDate,
      visitsPerYear: 6,
      responseHours: 8,
      partsIncluded: true,
      value: term.value
    });
    expect(updated).toMatchObject({ visitsPerYear: 6, responseHours: 8, partsIncluded: true });
    expect(() =>
      updateAmc({
        id: amc.id,
        endDate: '2000-01-01',
        visitsPerYear: 6,
        responseHours: 8,
        partsIncluded: true,
        value: term.value
      })
    ).toThrow('svc.rules.amcEndBeforeStart');
  });
});

describe('warranty claims', () => {
  it('raises one claim at a time on a device under warranty; the manager records the answer', () => {
    const today = localToday();
    const device = devices.find((d) => d.warrantyStart <= today && d.warrantyEnd >= today && !d.claims?.length);
    if (!device) return;
    createWarrantyClaim({ serial: device.serial, issue: 'Dead on boot' }, otherId);
    expect(device.claims?.[0].status).toBe('submitted');
    expect(() => createWarrantyClaim({ serial: device.serial, issue: 'Again' }, otherId)).toThrow(
      'svc.rules.claimOpen'
    );
    const claimId = device.claims![0].id;
    expect(() => decideWarrantyClaim({ serial: device.serial, claimId, approve: true, note: 'ok' }, otherId)).toThrow(
      'svc.rules.managerOnly'
    );
    decideWarrantyClaim({ serial: device.serial, claimId, approve: true, note: 'Replaced by supplier' }, managerId);
    expect(device.claims?.[0].status).toBe('approved');
  });

  it('refuses a claim on an expired warranty', () => {
    const today = localToday();
    const expired = devices.find((d) => d.warrantyEnd && d.warrantyEnd < today);
    if (!expired) return;
    expect(() => createWarrantyClaim({ serial: expired.serial, issue: 'x' }, otherId)).toThrow(
      'svc.rules.notUnderWarranty'
    );
  });
});
