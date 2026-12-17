import type { InspectionRequest, InspectionStatus, Ncr, NcrDetails, NcrStatus, PassRateRow } from '../../types/site';

/**
 * The rules of inspection requests (IR) and non-conformance reports (NCR): the consultant's decision, re-inspection of
 * a rejected request, the first-time pass rate, and when an NCR is overdue or may be closed. Pure: the engine and the
 * screen pass the records and the day in.
 */

/** The longest a free-text field may be. */
export const MAX_QA_TEXT = 2000;

/** The consultant's decisions; a pending request gets one of them, or is cancelled. */
export const DECISIONS: readonly InspectionStatus[] = ['approved', 'approvedWithComments', 'rejected'];
const APPROVALS: readonly InspectionStatus[] = ['approved', 'approvedWithComments'];

export const isDecided = (status: InspectionStatus): boolean => DECISIONS.includes(status);

const length = (text: string | undefined) => text?.trim().length ?? 0;

/**
 * First-time pass rate per project: approvals of requests that were not re-inspections, over every decided request
 * (re-inspections included). A rejection pulls the rate down twice — its own decision and the re-inspection that
 * follows — and a re-inspection that passes is not a first-time pass. Cancelled and pending requests do not count.
 */
export function passRates(
  requests: readonly Pick<InspectionRequest, 'projectId' | 'status' | 'reinspectionOf'>[]
): PassRateRow[] {
  const rows = new Map<string, PassRateRow>();
  requests
    .filter((r) => isDecided(r.status))
    .forEach((r) => {
      const row = rows.get(r.projectId) ?? { projectId: r.projectId, decided: 0, firstTimeApprovals: 0, rate: null };
      const first = APPROVALS.includes(r.status) && !r.reinspectionOf ? 1 : 0;
      rows.set(r.projectId, { ...row, decided: row.decided + 1, firstTimeApprovals: row.firstTimeApprovals + first });
    });
  return [...rows.values()]
    .map((r) => ({ ...r, rate: Math.round((r.firstTimeApprovals / r.decided) * 1000) / 10 }))
    .sort((a, b) => a.projectId.localeCompare(b.projectId));
}

/** The pass rate over all the requests given (one project, or the company); null before any decision. */
export function passRate(requests: readonly Pick<InspectionRequest, 'projectId' | 'status' | 'reinspectionOf'>[]) {
  const rows = passRates(requests.map((r) => ({ ...r, projectId: '' })));
  return rows[0]?.rate ?? null;
}

/**
 * Why recording a decision is refused: only a pending request is decided, with one of the consultant's decisions; a
 * rejection or an approval with comments carries the comments.
 */
export function decisionProblem(
  ir: Pick<InspectionRequest, 'status'>,
  status: InspectionStatus,
  comments?: string
): string | undefined {
  if (ir.status !== 'pending') return 'siteOps.inspections.err.notPending';
  if (!isDecided(status)) return 'validation.invalid';
  if (status !== 'approved' && length(comments) < 3) return 'siteOps.inspections.err.comments';
  if ((comments?.length ?? 0) > MAX_QA_TEXT) return 'siteOps.inspections.err.tooLong';
  return undefined;
}

/**
 * Why a re-inspection is refused: it follows a rejected request on the same project, and a rejected request is
 * re-inspected once (a cancelled re-inspection may be asked for again).
 */
export function reinspectionProblem(
  original: Pick<InspectionRequest, 'id' | 'status' | 'projectId'> | undefined,
  projectId: string,
  requests: readonly Pick<InspectionRequest, 'status' | 'reinspectionOf'>[]
): string | undefined {
  if (!original || original.status !== 'rejected') return 'siteOps.inspections.err.notRejected';
  if (original.projectId !== projectId) return 'siteOps.inspections.err.otherProject';
  if (requests.some((r) => r.reinspectionOf === original.id && r.status !== 'cancelled'))
    return 'siteOps.inspections.err.alreadyReinspected';
  return undefined;
}

/** An NCR not closed by its due date. */
export const isNcrOverdue = (n: Pick<Ncr, 'status' | 'dueDate'>, today: string): boolean =>
  n.status !== 'closed' && n.dueDate < today;

/** What an NCR shows: `overdue` once its due date has passed while it is still open. */
export const ncrState = (n: Pick<Ncr, 'status' | 'dueDate'>, today: string): NcrStatus | 'overdue' =>
  isNcrOverdue(n, today) ? 'overdue' : n.status;

/** An open NCR moves to action proposed once its corrective action is written down. */
export const ncrStatusAfterUpdate = (status: NcrStatus, d: Pick<NcrDetails, 'correctiveAction'>): NcrStatus =>
  status === 'open' && length(d.correctiveAction) > 0 ? 'actionProposed' : status;

/** Closing needs the corrective action; a closed NCR stays closed. */
export function ncrCloseProblem(n: Pick<Ncr, 'status' | 'correctiveAction'>): string | undefined {
  if (n.status === 'closed') return 'siteOps.inspections.err.ncrClosed';
  if (length(n.correctiveAction) < 5) return 'siteOps.inspections.err.correctiveAction';
  return undefined;
}
