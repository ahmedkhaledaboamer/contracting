import { mayCall } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import type { DocumentKind, EmployeeDocument, LeaveRequest } from '../../types/backoffice';
import type { RoleId } from '../../types/domain';

/**
 * Alert stage of a document: days left before it expires (30, 15 and 7 by default, set in Settings › Automation),
 * and 0 for on or after the expiry date.
 */
export type DocumentExpiryThreshold = number;

/** The proposal's alert stages, in days before expiry (largest first). */
export const DEFAULT_DOCUMENT_EXPIRY_STAGES: readonly number[] = [30, 15, 7];

export interface DocumentExpiryAlert {
  documentId: string;
  employeeId: string;
  days: DocumentExpiryThreshold;
  /** Whole days left; zero or negative once expired. */
  remaining: number;
}

const DAY = 86_400_000;

/** Every employee document needs an expiry except an employment offer letter, which does not expire. */
export const documentNeedsExpiry = (kind: DocumentKind) => kind !== 'offerLetter';

export const daysToExpiry = (expiry: string, now: Date) =>
  Math.ceil((new Date(expiry).getTime() - now.getTime()) / DAY);

/**
 * The tightest alert stage a document has reached: one of `stages` days before expiry (30, 15 or 7 by default), or 0
 * on and after it. A stage is reached when the days left are at or below it, so a check that runs late still alerts.
 */
export function expiryThreshold(
  remaining: number,
  stages: readonly number[] = DEFAULT_DOCUMENT_EXPIRY_STAGES
): DocumentExpiryThreshold | null {
  if (remaining <= 0) return 0;
  return [...stages].sort((a, b) => a - b).find((value) => remaining <= value) ?? null;
}

export function documentExpiryAlerts(
  documents: EmployeeDocument[],
  now: Date,
  stages: readonly number[] = DEFAULT_DOCUMENT_EXPIRY_STAGES
): DocumentExpiryAlert[] {
  return documents.flatMap((document) => {
    // An offer letter has no expiry, so it never alerts.
    if (!document.expiry) return [];
    const remaining = daysToExpiry(document.expiry, now);
    const threshold = expiryThreshold(remaining, stages);
    return threshold === null
      ? []
      : [{ documentId: document.id, employeeId: document.employeeId, days: threshold, remaining }];
  });
}

/** Who decides an employee's leave. */
export interface LeaveChain {
  managerId?: string;
  /** Their manager may decide leave; otherwise (no account or role) HR decides alone. */
  managerDecides: boolean;
  /** The HR Manager's own leave: their manager or the GM / CEO decide it, finally. */
  ofHr: boolean;
}

export const leaveChain = (employeeId: string, managerId: string | undefined): LeaveChain => {
  const manager = managerId && managerId !== employeeId ? roles.find((r) => r.userId === managerId) : undefined;
  return {
    managerId,
    managerDecides: manager !== undefined && mayCall(manager.id, 'hr', 'decideLeave', false),
    ofHr: roles.some((r) => r.userId === employeeId && r.id === 'hrManager')
  };
};

/** The step a pending request waits for. */
export const leaveStageOf = (
  request: Pick<LeaveRequest, 'approvalStage'>,
  chain: Pick<LeaveChain, 'managerDecides' | 'ofHr'>
): 'departmentManager' | 'hr' =>
  !chain.ofHr && (request.approvalStage === 'hr' || !chain.managerDecides) ? 'hr' : 'departmentManager';

/** Why this person cannot decide the request's current step, or undefined when they can. Never one's own. */
export function leaveBlocker(
  request: Pick<LeaveRequest, 'approvalStage' | 'employeeId'>,
  actor: { id: string; role?: RoleId },
  chain: LeaveChain
): string | undefined {
  if (request.employeeId === actor.id) return 'finance.blocked.ownRequest';
  if (leaveStageOf(request, chain) === 'hr') return actor.role === 'hrManager' ? undefined : 'hr.leave.hrOnly';
  const mine = chain.managerId === actor.id || (chain.ofHr && (actor.role === 'ceo' || actor.role === 'gm'));
  return mine ? undefined : 'hr.leave.departmentManagerOnly';
}

export function decideLeaveStep(
  request: LeaveRequest,
  actor: { id: string; role?: RoleId },
  chain: LeaveChain,
  approve: boolean
): LeaveRequest {
  if (request.status !== 'pending') throw new Error('hr.leave.alreadyDecided');
  const blocker = leaveBlocker(request, actor, chain);
  if (blocker) throw new Error(blocker);
  const stage = leaveStageOf(request, chain);
  const by = stage === 'hr' ? { hrApprovedBy: actor.id } : { departmentApprovedBy: actor.id };
  if (stage === 'departmentManager' && !chain.ofHr && approve) return { ...request, approvalStage: 'hr', ...by };
  return { ...request, status: approve ? 'approved' : 'rejected', approvalStage: 'complete', ...by };
}
