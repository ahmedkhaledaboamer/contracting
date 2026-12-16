import type { CallSummary } from './types';
import type { TicketPriority } from '../../types/records';

export interface CallReviewDraft extends CallSummary {
  callId: string;
  status: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  /** Code of the real ticket created on approval (it appears in the Tickets list). */
  createdTicketId?: string;
}

export function createCallReview(callId: string, suggestion: CallSummary): CallReviewDraft {
  return { callId, ...suggestion, status: 'pending' };
}

/** Records the approval once the real ticket exists; `ticketCode` comes from `createTicketFromCall`. */
export function approveCallReview(review: CallReviewDraft, approverId: string, ticketCode: string): CallReviewDraft {
  if (review.status !== 'pending') throw new Error('ai.callReview.alreadyReviewed');
  return { ...review, status: 'approved', approvedBy: approverId, createdTicketId: ticketCode };
}

export function rejectCallReview(review: CallReviewDraft): CallReviewDraft {
  if (review.status !== 'pending') throw new Error('ai.callReview.alreadyReviewed');
  return { ...review, status: 'rejected' };
}

/** The AI suggestion is only a hint: Customer Service never sets the ticket priority (the manager does). */
export const ticketPriorityOf = (suggested: CallSummary['suggestedPriority']): TicketPriority =>
  suggested === 'urgent' ? 'critical' : suggested;

const SALES =
  /quotation|quote|price|offer|tender|new (system|installation|villa|building|project)|buy|عرض سعر|سعر|مناقصة|شراء/i;
const SERVICE =
  /not working|stopped|offline|flicker|leak|crack|seep|fault|broken|repair|maintenance|warranty|service|متوقف|لا يعمل|عطل|تسرب|تشقق|صيانة|ضمان/i;

/** Call review handles service calls only: sales enquiries go to Sales, never into tickets. */
export const isMaintenanceCall = (transcript: string) => SERVICE.test(transcript) || !SALES.test(transcript);

const incomingCalls = [
  {
    id: 'CALL-041',
    caller: '+971 55 555 0141',
    receivedAt: '2026-11-16T08:42:00Z',
    transcript:
      'The water pump at PRJ-2026-001 stopped working this morning. It was installed six months ago and should still be under warranty. Please send someone urgently.'
  },
  {
    id: 'CALL-042',
    caller: '+971 56 555 0188',
    receivedAt: '2026-11-16T09:16:00Z',
    transcript:
      'Hairline cracks keep appearing in the boundary wall plaster. The villa is in use, but we would like a maintenance visit this week.'
  },
  {
    id: 'CALL-043',
    caller: '+971 50 555 0190',
    receivedAt: '2026-11-16T09:40:00Z',
    transcript: 'I would like a price offer for building a new villa on my plot.'
  }
] as const;

/** The calls shown for review: maintenance calls only. */
export const serviceCalls = incomingCalls.filter((call) => isMaintenanceCall(call.transcript));
