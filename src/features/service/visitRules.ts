import type { PreventiveVisit, ReportReview, Ticket } from '../../types/backoffice';
import { dayOf, localToday } from './amcTerms';

/** A scheduled visit whose day passed. */
export const isMissed = (v: Pick<PreventiveVisit, 'status' | 'date'>, today = localToday()): boolean =>
  v.status === 'scheduled' && dayOf(v.date) < today;

/** Why an uncovered ticket cannot be resolved yet: the customer has not accepted a price, nor was it waived. */
export function quoteBlocker(t: Pick<Ticket, 'warranty' | 'quote'>): string | undefined {
  if (t.warranty !== 'expired') return undefined;
  return ['accepted', 'refused', 'waived'].includes(t.quote?.status ?? '') ? undefined : 'svc.quote.needed';
}

/** A visit report since the ticket was opened, or since it was last reopened. */
export function hasVisitReport(t: Pick<Ticket, 'history' | 'notes'>): boolean {
  const reopened = t.history.find((h) => h.action.en.startsWith('Reopened'))?.time ?? '';
  return (t.notes ?? []).some((n) => n.kind === 'visit' && n.time >= reopened);
}

/** SRV-02: the decision on a report: pending, not one's own, a return with its reason. */
export function reviewed(
  review: ReportReview | undefined,
  authorId: string | undefined,
  approve: boolean,
  actorId: string,
  reason?: string
): ReportReview {
  if (review?.status !== 'pending') throw new Error('svc.report.decided');
  if (authorId === actorId) throw new Error('svc.report.own');
  const note = reason?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('svc.report.reason');
  return {
    status: approve ? 'approved' : 'returned',
    by: actorId,
    at: new Date().toISOString(),
    reason: note || undefined
  };
}
