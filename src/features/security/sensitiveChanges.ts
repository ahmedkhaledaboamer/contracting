import type { RoleId } from '../../types/domain';
import { auditSensitive } from './audit';

/**
 * S-5, S-6, ROL-01: a change that takes a second person, as the API keeps it (SensitiveChanges). The company's legal
 * name, IBAN or TRN (CEO or GM), an employee's salary IBAN (Accounts) and a sensitive role given by the System
 * Administrator (CEO or GM) wait here; whoever proposed one never approves it. Before and after are audited, an
 * IBAN by its last four characters.
 */
export type SensitiveChangeKind = 'companyIdentity' | 'salaryIban' | 'roleGrant' | 'documentTemplate' | 'legalText';

export interface SensitiveChange {
  id: string;
  kind: SensitiveChangeKind;
  target: string;
  status: 'pending' | 'approved' | 'rejected';
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  /** Why it was rejected. */
  note?: string;
}

export const SENSITIVE_CHANGE_APPROVERS: Record<SensitiveChangeKind, RoleId[]> = {
  companyIdentity: ['ceo', 'gm'],
  salaryIban: ['accountant'],
  roleGrant: ['ceo', 'gm'],
  /** INT-03: a new version of an official document's template. */
  documentTemplate: ['ceo', 'gm'],
  /** A new version of the customer portal's Terms of Use or Privacy Policy. */
  legalText: ['ceo', 'gm']
};

interface Stored extends SensitiveChange {
  /** The full values, kept for applying; never returned. */
  full: Record<string, unknown>;
}

const changes: Stored[] = [];
const appliers = new Map<
  SensitiveChangeKind,
  (target: string, after: Record<string, unknown>, actorId: string) => void
>();

/** Each module registers how an approved change of its kind is applied. */
export const onApproved = (
  kind: SensitiveChangeKind,
  apply: (target: string, after: Record<string, unknown>, actorId: string) => void
) => appliers.set(kind, apply);

/** Bank account numbers are shown by their last four characters only. */
export const shownValues = (values: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      /iban/i.test(key) && typeof value === 'string' && value.length > 4 ? `••••${value.slice(-4)}` : value
    ])
  );

const view = (stored: Stored): SensitiveChange => {
  const change: SensitiveChange & { full?: unknown } = { ...stored };
  delete change.full;
  return { ...change, before: shownValues(change.before), after: shownValues(change.after) };
};

export function proposeChange(
  kind: SensitiveChangeKind,
  target: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  actorId: string
): SensitiveChange {
  if (changes.some((c) => c.kind === kind && c.target === target && c.status === 'pending'))
    throw new Error('security.changes.err.pending');
  const change: Stored = {
    id: `chg-${crypto.randomUUID()}`,
    kind,
    target,
    status: 'pending',
    before,
    after,
    full: after,
    proposedBy: actorId,
    proposedAt: new Date().toISOString()
  };
  changes.unshift(change);
  auditSensitive(actorId, 'security', `proposed a ${kind} change (waiting for a second approver)`, target);
  return view(change);
}

export const pendingChangeFor = (kind: SensitiveChangeKind, target: string) => {
  const found = changes.find((c) => c.kind === kind && c.target === target && c.status === 'pending');
  return found ? view(found) : undefined;
};

/** Those the person may decide (by role) or proposed. */
export const listChanges = (viewerId: string, viewerRole: RoleId) =>
  changes.filter((c) => SENSITIVE_CHANGE_APPROVERS[c.kind].includes(viewerRole) || c.proposedBy === viewerId).map(view);

export function decideChange(
  id: string,
  approve: boolean,
  actorId: string,
  actorRole: RoleId,
  note = ''
): SensitiveChange {
  if (!approve && note.trim().length < 3) throw new Error('security.changes.err.note');
  const change = changes.find((c) => c.id === id);
  if (!change) throw new Error('common.notFound');
  if (change.status !== 'pending') throw new Error('security.changes.err.decided');
  if (change.proposedBy === actorId) throw new Error('security.changes.err.own');
  if (!SENSITIVE_CHANGE_APPROVERS[change.kind].includes(actorRole)) throw new Error('security.changes.err.approver');
  if (approve) appliers.get(change.kind)?.(change.target, change.full, actorId);
  Object.assign(change, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: new Date().toISOString(),
    ...(note.trim() ? { note: note.trim() } : {})
  });
  auditSensitive(actorId, 'security', `${approve ? 'approved' : 'rejected'} a ${change.kind} change`, change.target);
  return view(change);
}

export const resetSensitiveChangesForTests = () => changes.splice(0);
