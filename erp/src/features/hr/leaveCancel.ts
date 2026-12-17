import type { LeaveRequest } from '../../types/backoffice';

/**
 * Why a leave request can no longer be cancelled, or undefined when it can: a pending request, or approved leave
 * that has not started yet (`today` as yyyy-mm-dd).
 */
export function leaveCancelBlocker(
  request: Pick<LeaveRequest, 'status' | 'from'>,
  today = new Date().toISOString().slice(0, 10)
): 'closed' | 'started' | undefined {
  if (request.status === 'rejected' || request.status === 'cancelled') return 'closed';
  if (request.status === 'approved' && request.from.slice(0, 10) <= today) return 'started';
  return undefined;
}
