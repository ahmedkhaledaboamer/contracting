import { describe, expect, it } from 'vitest';
import { assignTicket, closeTicket, createTicket, rateTicket, schedulePreventiveVisit } from '../backoffice/engine';
import { amcContracts, preventiveVisits, tickets } from '../../data/finance';
import { maintenanceTeam } from '../../data/team';
import { roles } from '../../lib/permissions';
import { addDaysTo, amcStatusOf, currentTerm, localToday } from './amcTerms';
import { cancelAmc, cancelTicket, reopenTicket } from './serviceRecords';

const managerId = roles.find((r) => r.id === 'maintenanceManager')!.userId;
const agentId = roles.find((r) => r.id === 'customerServiceAgent')!.userId;
const accountantId = roles.find((r) => r.id === 'accountant')!.userId;

const newTicket = () => {
  const sample = tickets[0];
  return createTicket(
    { kind: 'ticket', clientId: sample.clientId, system: sample.system, subject: { en: 'Test', ar: 'Test' } },
    agentId
  );
};

describe('ticket cancel and reopen', () => {
  it('cancels an open ticket with a reason; it closes without a fix and takes no rating', () => {
    const t = newTicket();
    expect(() => cancelTicket(t.id, 'Duplicate', accountantId)).toThrow('svc.rules.customerServiceOnly');
    expect(() => cancelTicket(t.id, 'no', agentId)).toThrow('svc.cancel.reason');
    const cancelled = cancelTicket(t.id, 'Duplicate of an earlier call', agentId);
    expect(cancelled).toMatchObject({ status: 'closed', cancellation: { reason: 'Duplicate of an earlier call' } });
    expect(cancelled.resolvedAt).toBeUndefined();
    expect(() => rateTicket(t.id, 5)).toThrow('svc.rules.rateAfterClosure');
    expect(() => cancelTicket(t.id, 'Again please', agentId)).toThrow('svc.cancel.notOpen');
  });

  it('reopens a resolved ticket to its technician and restarts the SLA', () => {
    const t = newTicket();
    const tech = maintenanceTeam[0].id;
    assignTicket(t.id, tech, managerId);
    expect(() => closeTicket(t.id, tech)).toThrow('svc.rules.reportRequired');
    closeTicket(t.id, tech, { workDone: 'Replaced the cable' });
    expect(() => reopenTicket(newTicket().id, 'Fault came back', agentId)).toThrow('svc.reopen.notClosed');
    const reopened = reopenTicket(t.id, 'Fault came back', managerId);
    expect(reopened).toMatchObject({ status: 'assigned', techId: tech, reopenCount: 1 });
    expect(reopened.resolvedAt).toBeUndefined();
    expect(new Date(reopened.slaDue).getTime()).toBeGreaterThan(Date.now());
  });
});

describe('AMC cancellation', () => {
  it('ends cover on the effective date and drops later visits', () => {
    const today = localToday();
    const amc = amcContracts.find(
      (a) => !a.cancellation && currentTerm(a).startDate <= today && currentTerm(a).endDate > addDaysTo(today, 40)
    )!;
    const engineerId = maintenanceTeam[0].id;
    const late = schedulePreventiveVisit({ amcId: amc.id, date: addDaysTo(today, 30), engineerId });
    const effective = addDaysTo(today, 10);
    expect(() =>
      cancelAmc(amc.id, { reason: 'Client sold the villa', effectiveDate: addDaysTo(today, -1) }, managerId)
    ).toThrow('svc.amcCancel.past');
    cancelAmc(amc.id, { reason: 'Client sold the villa', effectiveDate: effective }, managerId);
    expect(amc.endDate).toBe(effective);
    expect(amcStatusOf(amc, today)).toBe('cancelled');
    expect(preventiveVisits.some((v) => v.id === late.id)).toBe(false);
    expect(() => schedulePreventiveVisit({ amcId: amc.id, date: addDaysTo(today, 20), engineerId })).toThrow();
    expect(() => cancelAmc(amc.id, { reason: 'Again', effectiveDate: effective }, managerId)).toThrow(
      'svc.rules.amcCancelled'
    );
  });
});
