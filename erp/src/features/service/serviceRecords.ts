import type { AmcContract, Ticket } from '../../types/backoffice';
import type { L } from '../../types/domain';
import { amcContracts, preventiveVisits, tickets } from '../../data/finance';
import { appSettings, holidayDates } from '../../data/settings';
import { roleOfUser } from '../../lib/permissions';
import { addBusinessHours } from '../../utils/businessTime';
import { must, nextSerial } from '../engineUtils';
import { currentTerm, dayOf } from './amcTerms';

/* Service record corrections: cancelling and reopening tickets, and cancelling an AMC early. */

/** Customer Service and the Maintenance Manager deal with the customer, so they cancel and reopen tickets. */
const TICKET_DESK = ['customerServiceAgent', 'maintenanceManager'];
const roleOf = (actorId: string) => roleOfUser(actorId);
const minReason = (reason?: string) => Boolean(reason?.trim()) && (reason as string).trim().length >= 3;

const ticketOf = (id: string) =>
  must(
    tickets.find((x) => x.id === id),
    'Ticket'
  );

const log = (t: Ticket, action: L, actorId: string) =>
  t.history.unshift({ id: `th-${nextSerial()}`, time: new Date().toISOString(), actorId, action });

/**
 * Cancels a ticket that is not resolved yet, such as a duplicate or a call the customer withdrew. It is closed with
 * the reason and without a fix, so it never counts as resolved or asks for a rating.
 */
export function cancelTicket(id: string, reason: string, actorId: string): Ticket {
  if (!TICKET_DESK.includes(roleOf(actorId) ?? '')) throw new Error('svc.rules.customerServiceOnly');
  const t = ticketOf(id);
  if (t.status === 'resolved' || t.status === 'closed') throw new Error('svc.cancel.notOpen');
  if (!minReason(reason)) throw new Error('svc.cancel.reason');
  t.status = 'closed';
  t.cancellation = { by: actorId, at: new Date().toISOString(), reason: reason.trim() };
  log(t, { en: `Cancelled: ${reason.trim()}`, ar: `أُلغيت: ${reason.trim()}` }, actorId);
  return t;
}

/**
 * Reopens a resolved or closed ticket (also a cancelled one) when the fault came back or the customer did not accept
 * the fix. It goes back to its technician (or to the queue), the confirmation and rating are cleared, and the SLA
 * restarts from now.
 */
export function reopenTicket(id: string, reason: string, actorId: string): Ticket {
  if (!TICKET_DESK.includes(roleOf(actorId) ?? '')) throw new Error('svc.rules.customerServiceOnly');
  const t = ticketOf(id);
  if (t.status !== 'resolved' && t.status !== 'closed') throw new Error('svc.reopen.notClosed');
  if (!minReason(reason)) throw new Error('svc.reopen.reason');
  const at = new Date().toISOString();
  t.status = t.techId ? 'assigned' : 'open';
  t.resolvedAt = undefined;
  t.closure = undefined;
  t.csat = undefined;
  t.cancellation = undefined;
  t.signature = undefined;
  if (t.quote?.status === 'refused' || t.quote?.status === 'waived') t.quote = undefined;
  t.slaDue = addBusinessHours(at, appSettings.slaHours[t.priority], appSettings.businessHours, holidayDates());
  t.reopenCount = (t.reopenCount ?? 0) + 1;
  log(t, { en: `Reopened: ${reason.trim()}`, ar: `أُعيد فتحها: ${reason.trim()}` }, actorId);
  return t;
}

/**
 * Ends an AMC early. Cover stops after `effectiveDate` (today or later, inside the current term); scheduled preventive
 * visits after it are dropped. A booked renewal must not have started. Refunds or credit notes stay with Accounts.
 */
export function cancelAmc(
  id: string,
  input: { reason: string; effectiveDate: string },
  actorId: string,
  today = dayOf(new Date().toISOString())
): AmcContract {
  const amc = must(
    amcContracts.find((a) => a.id === id),
    'AMC'
  );
  if (amc.cancellation) throw new Error('svc.rules.amcCancelled');
  if (!minReason(input.reason)) throw new Error('svc.amcCancel.reason');
  const effective = input.effectiveDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effective ?? '')) throw new Error('validation.date');
  if (effective < today) throw new Error('svc.amcCancel.past');
  const term = currentTerm(amc);
  if (term.startDate > today) throw new Error('svc.amcCancel.renewalBooked');
  if (effective > term.endDate) throw new Error('svc.amcCancel.afterEnd');
  term.endDate = effective;
  amc.endDate = effective;
  amc.cancellation = {
    by: actorId,
    at: new Date().toISOString(),
    reason: input.reason.trim(),
    effectiveDate: effective
  };
  for (let i = preventiveVisits.length - 1; i >= 0; i -= 1) {
    const v = preventiveVisits[i];
    if (v.amcId === amc.id && v.status === 'scheduled' && dayOf(v.date) > effective) preventiveVisits.splice(i, 1);
  }
  return amc;
}
