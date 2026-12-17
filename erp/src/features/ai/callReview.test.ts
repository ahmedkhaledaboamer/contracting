import { describe, expect, it } from 'vitest';
import { approveCallReview, createCallReview, isMaintenanceCall, rejectCallReview, serviceCalls } from './callReview';

const suggestion = {
  summary: 'Device failure',
  suggestedPriority: 'urgent' as const,
  suggestedCategory: 'warranty' as const,
  linkedProjectId: 'prj-1'
};

describe('AI call review approval gate', () => {
  it('does not create a ticket before explicit approval', () => {
    const review = createCallReview('CALL-041', suggestion);
    expect(review.status).toBe('pending');
    expect(review.createdTicketId).toBeUndefined();
    expect(review.approvedBy).toBeUndefined();
  });

  it('creates a ticket only when approved and records the approver', () => {
    const approved = approveCallReview(createCallReview('CALL-041', suggestion), 'emp-48', 'TKT-120');
    expect(approved.status).toBe('approved');
    expect(approved.createdTicketId).toBe('TKT-120');
    expect(approved.approvedBy).toBe('emp-48');
  });

  it('rejects without creating a ticket', () => {
    const rejected = rejectCallReview(createCallReview('CALL-041', suggestion));
    expect(rejected.status).toBe('rejected');
    expect(rejected.createdTicketId).toBeUndefined();
  });

  it('reviews maintenance calls only, never sales enquiries', () => {
    expect(isMaintenanceCall('The roof is leaking after the rain, please send maintenance.')).toBe(true);
    expect(isMaintenanceCall('I would like a price offer for a new villa.')).toBe(false);
    expect(serviceCalls.map((call) => call.id)).not.toContain('CALL-043');
  });
});
