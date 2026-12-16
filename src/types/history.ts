/**
 * Version history for changes that alter cost or approval (proposal p.7): who changed what, when, from what, to
 * what, and why. One record shape for budgets, cost estimates, variations and payment decisions.
 */
type HistorySubject = 'budget' | 'estimate' | 'variation' | 'payment' | 'boq';

type HistoryKind = 'change' | 'approved' | 'rejected';

export interface ChangeHistoryEntry {
  id: string;
  at: string;
  actorId: string;
  subject: HistorySubject;
  kind: HistoryKind;
  projectId?: string;
  /** The record that changed (project, variation or payment). */
  recordId: string;
  recordCode: string;
  /** What changed, as a key under `history.field` (baseline, current, material, gm…). */
  field: string;
  from?: number | string;
  to?: number | string;
  reason?: string;
}
