import type { RoleId } from '../../types/domain';
import { roleMayCall } from '../../lib/accessPolicy';
import {
  AREA_ACCESS,
  DELEGATION_AREAS,
  DELEGATION_MAX_DAYS,
  delegationConflicts,
  LIMIT_KINDS,
  type ApprovalLimitSet,
  type DelegationArea,
  type LimitKind
} from '../../lib/accessRules';
import { auditSensitive } from './audit';
import { cleanPolicy, DEFAULT_POLICY, samePolicy, type ApprovalPolicy } from './approvalPolicy';
import { accountOf, heldRoles } from './accounts';

/* ---------- ROL-04: temporary delegation ---------- */

/**
 * Someone lends areas of their own approvals to another person between two times, with the reason; the CEO or GM,
 * never either of the two, approves it. It ends by itself or when revoked, and stops as soon as the grantor loses
 * the role. While in force the delegate also sees and decides what already waited for the grantor in those areas, up
 * to the cap (off with "include pending items"); once it ends those items are the grantor's alone again. Every
 * decision is recorded as "decided by X on behalf of Y". The backend keeps the same rules
 * (Core/Services/DelegationService.php).
 */
/** One decision taken with a delegation: by the delegate, on behalf of the grantor. */
export interface DelegatedDecision {
  by: string;
  onBehalfOf: string;
  /** The call, as in the access policy ("sales.approveQuotations"). */
  operation: string;
  /** The record decided, when known. */
  kind?: string;
  subject?: string;
  /** Absent when the call is not an approve / reject decision. */
  approve?: boolean;
  at: string;
}

export interface Delegation {
  id: string;
  grantorId: string;
  delegateId: string;
  /** The grantor's role the delegate decides with. */
  role: RoleId;
  areas: DelegationArea[];
  startsAt: string;
  endsAt: string;
  /** The delegate approves nothing above it. */
  maxAmount?: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'revoked';
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  revokedBy?: string;
  revokedAt?: string;
  createdAt: string;
  /** The delegate also decides what already waited for the grantor when it started (on by default). */
  includePending: boolean;
  /** Newest first. */
  decisions: DelegatedDecision[];
}

/** ROL-04: one request waiting for the grantor that the delegate may decide now. */
export interface PendingItem {
  /** The record (quotation, purchaseOrder, payment, pettyCash, invoice…). */
  kind: string;
  id: string;
  code: string;
  area: DelegationArea;
  /** The call that decides it ("sales.approveQuotations"). */
  operation: string;
  amount?: number;
  raisedAt?: string;
}

export interface DelegationInput {
  delegateId: string;
  areas: DelegationArea[];
  startsAt: string;
  endsAt: string;
  maxAmount?: number;
  reason: string;
  includePending?: boolean;
}

export const delegations: Delegation[] = [];

const EXEC_OR_ADMIN: RoleId[] = ['ceo', 'gm', 'systemAdmin'];

/** The areas a role has something to decide in. */
export const areasOfRole = (role: RoleId): DelegationArea[] =>
  DELEGATION_AREAS.filter((area) =>
    AREA_ACCESS[area].decide.some((name) => {
      const [domain, operation] = name.split('.');
      return name !== 'workspace.decideAdmin' && roleMayCall(role, domain, operation, false);
    })
  );

/** Everyone sees what they gave or were given; the CEO, GM and system administrator see all. */
export const listDelegations = (actorId: string): Delegation[] =>
  delegations.filter(
    (d) =>
      EXEC_OR_ADMIN.includes(accountOf(actorId)?.role as RoleId) || d.grantorId === actorId || d.delegateId === actorId
  );

export function createDelegation(input: DelegationInput, actorId: string, role: RoleId, now = new Date()): Delegation {
  const delegate = accountOf(input.delegateId);
  const reason = input.reason.trim();
  const areas = [...new Set(input.areas)];
  const starts = Date.parse(input.startsAt);
  const ends = Date.parse(input.endsAt);
  if (input.delegateId === actorId) throw new Error('security.delegation.err.self');
  if (!delegate?.active || delegate.role === 'systemAdmin') throw new Error('security.delegation.err.account');
  if (delegationConflicts(heldRoles(input.delegateId), role)) throw new Error('security.delegation.err.conflict');
  const own = areasOfRole(role);
  if (areas.length === 0 || areas.some((a) => !own.includes(a))) throw new Error('security.delegation.err.areas');
  // Written so that a date that does not parse is refused too.
  if (!(ends > starts) || ends <= now.getTime() || ends - starts > DELEGATION_MAX_DAYS * 86_400_000)
    throw new Error('security.delegation.err.dates');
  if (input.maxAmount !== undefined && !(input.maxAmount > 0)) throw new Error('validation.invalid');
  if (reason.length < 3) throw new Error('security.delegation.err.reason');
  const made: Delegation = {
    id: `dlg-${crypto.randomUUID()}`,
    grantorId: actorId,
    delegateId: input.delegateId,
    role,
    areas,
    startsAt: new Date(starts).toISOString(),
    endsAt: new Date(ends).toISOString(),
    ...(input.maxAmount === undefined ? {} : { maxAmount: input.maxAmount }),
    reason,
    status: 'pending',
    createdAt: now.toISOString(),
    includePending: input.includePending ?? true,
    decisions: []
  };
  delegations.unshift(made);
  auditSensitive(actorId, 'security', 'asked to delegate approvals', made.id);
  return made;
}

const find = (id: string) => {
  const found = delegations.find((d) => d.id === id);
  if (!found) throw new Error('Delegation not found');
  return found;
};

/** The CEO or GM, never the person who gives it or the one who gets it. */
export function decideDelegation(id: string, approve: boolean, note: string, actorId: string, now = new Date()) {
  const d = find(id);
  if (d.status !== 'pending') throw new Error('security.delegation.err.decided');
  if (d.grantorId === actorId || d.delegateId === actorId) throw new Error('security.delegation.err.own');
  if (!approve && note.trim().length < 3) throw new Error('security.delegation.err.reason');
  if (approve && Date.parse(d.endsAt) <= now.getTime()) throw new Error('security.delegation.err.dates');
  Object.assign(d, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: now.toISOString(),
    note: note.trim() || undefined
  });
  auditSensitive(actorId, 'security', approve ? 'approved a delegation' : 'rejected a delegation', id);
  return d;
}

/** Ends it early: whoever gave it, the CEO, the GM or the system administrator. */
export function revokeDelegation(id: string, actorId: string, now = new Date()) {
  const d = find(id);
  if (d.grantorId !== actorId && !EXEC_OR_ADMIN.includes(accountOf(actorId)?.role as RoleId))
    throw new Error('common.forbiddenAction');
  if (d.status !== 'pending' && d.status !== 'approved') throw new Error('security.delegation.err.decided');
  Object.assign(d, { status: 'revoked', revokedBy: actorId, revokedAt: now.toISOString() });
  auditSensitive(actorId, 'security', 'revoked a delegation', id);
  return d;
}

/** A delegation in force now: approved, between its dates, and the grantor still active in the role. */
export const inForce = (d: Delegation, now = Date.now()) =>
  d.status === 'approved' &&
  now >= Date.parse(d.startsAt) &&
  now < Date.parse(d.endsAt) &&
  Boolean(accountOf(d.grantorId)?.active) &&
  heldRoles(d.grantorId).includes(d.role);

/** ROL-04: without "include pending items", only what was raised once the delegation started. */
export const includesItem = (d: Delegation, raisedAt: string | undefined) =>
  d.includePending || !raisedAt || Date.parse(raisedAt) >= Date.parse(d.startsAt);

/** Who may see what waits for a delegation: the delegate, the grantor, the CEO, GM and System Administrator. */
export function ensureMaySeePending(id: string, actorId: string): Delegation {
  const d = find(id);
  if (
    d.delegateId !== actorId &&
    d.grantorId !== actorId &&
    !EXEC_OR_ADMIN.includes(accountOf(actorId)?.role as RoleId)
  )
    throw new Error('common.forbiddenAction');
  return d;
}

/** Records a call made with a delegation: one entry per record it decided, "decided by X on behalf of Y". */
export function recordDelegatedDecision(
  d: Delegation,
  actorId: string,
  operation: string,
  targets: [string, string][],
  approve: boolean,
  now = new Date()
) {
  const base = { by: actorId, onBehalfOf: d.grantorId, operation, at: now.toISOString() };
  const made: DelegatedDecision[] = targets.length
    ? targets.map(([kind, subject]) => ({ ...base, kind, subject, approve }))
    : [base];
  d.decisions.unshift(...made);
}

/** The delegation a person acts on, or undefined when it gives them nothing now. */
export const usableDelegation = (id: string, userId: string, now = Date.now()): Delegation | undefined =>
  delegations.find((d) => d.id === id && d.delegateId === userId && inForce(d, now));

/* ---------- ROL-06: approval limits ---------- */

/**
 * Above a kind's limit only the GM (or only the CEO) approves; every limit is empty until set, which changes nothing.
 * The CEO or GM proposes new limits with the reason and the other approves. A request already raised keeps to the
 * stricter of the limits when it was raised and now (Core/Services/ApprovalLimits.php).
 */
export interface LimitChange {
  id: string;
  limits: ApprovalLimitSet;
  /** The approval chains and extra rules (approvalPolicy.ts) that go with the limits. */
  policy?: ApprovalPolicy;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface LimitReview {
  current: ApprovalLimitSet;
  /** The approval policy in force; no bands: today's behaviour. */
  policy: ApprovalPolicy;
  pending?: LimitChange;
  history: LimitChange[];
}

/** Newest first. */
export const limitChanges: LimitChange[] = [];

const approvedAt = (time: number) =>
  limitChanges.find((c) => c.status === 'approved' && Date.parse(c.decidedAt ?? '') <= time);
export const limitsAt = (time: number): ApprovalLimitSet => approvedAt(time)?.limits ?? {};
/** The approval policy in force at a time (the defaults, with no bands, before any was set). */
export const policyAt = (time: number): ApprovalPolicy => approvedAt(time)?.policy ?? DEFAULT_POLICY;
/** The approved change in force at a time: the version a request follows. */
export const versionAt = (time: number): string | null => approvedAt(time)?.id ?? null;

export const sameLimits = (a: ApprovalLimitSet, b: ApprovalLimitSet) =>
  LIMIT_KINDS.every((k) => a[k]?.limit === b[k]?.limit && a[k]?.above === b[k]?.above);

export const reviewLimits = (): LimitReview => ({
  current: limitsAt(Date.now()),
  policy: policyAt(Date.now()),
  pending: limitChanges.find((c) => c.status === 'pending'),
  history: limitChanges.filter((c) => c.status !== 'pending')
});

/** An empty limit is left out. */
function cleanLimits(input: ApprovalLimitSet): ApprovalLimitSet {
  const out: ApprovalLimitSet = {};
  LIMIT_KINDS.forEach((kind) => {
    const rule = input[kind];
    if (!rule) return;
    if (!(rule.limit >= 0) || (kind === 'quotationDiscount' && rule.limit > 100) || !['gm', 'ceo'].includes(rule.above))
      throw new Error('settings.limits.err.amount');
    out[kind] = { limit: Math.round(rule.limit * 100) / 100, above: rule.above };
  });
  return out;
}

/** With no policy given, the one in force is kept: a change of the limits alone leaves the chains as they are. */
export function proposeLimits(
  input: ApprovalLimitSet,
  reason: string,
  actorId: string,
  policyInput?: ApprovalPolicy | null
): LimitReview {
  const limits = cleanLimits(input);
  const policy = policyInput ? cleanPolicy(policyInput) : policyAt(Date.now());
  if (reason.trim().length < 3) throw new Error('settings.limits.err.reason');
  if (limitChanges.some((c) => c.status === 'pending')) throw new Error('settings.limits.err.pending');
  if (sameLimits(limits, limitsAt(Date.now())) && samePolicy(policy, policyAt(Date.now())))
    throw new Error('settings.noChanges');
  const id = `alc-${crypto.randomUUID()}`;
  limitChanges.unshift({
    id,
    limits,
    policy,
    reason: reason.trim(),
    status: 'pending',
    proposedBy: actorId,
    proposedAt: new Date().toISOString()
  });
  auditSensitive(actorId, 'security', 'proposed new approval limits', id);
  return reviewLimits();
}

/** The other of the CEO and GM: whoever proposed a change never approves it. */
export function decideLimits(id: string, approve: boolean, actorId: string): LimitReview {
  const change = limitChanges.find((c) => c.id === id);
  if (!change) throw new Error('Change not found');
  if (change.status !== 'pending') throw new Error('settings.limits.err.decided');
  if (change.proposedBy === actorId) throw new Error('settings.limits.err.own');
  Object.assign(change, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: new Date().toISOString()
  });
  auditSensitive(actorId, 'security', approve ? 'approved new approval limits' : 'rejected new approval limits', id);
  return reviewLimits();
}

/** Refuses an approval above the limit of the approver's role. */
export function ensureWithinLimit(
  kind: LimitKind,
  amount: number,
  raisedAt: string | undefined,
  role: RoleId,
  mayApprove?: (roles: RoleId[]) => boolean
) {
  [limitsAt(Date.now()), raisedAt ? limitsAt(Date.parse(raisedAt)) : {}].forEach((limits) => {
    const rule = limits[kind];
    const approvers: RoleId[] = rule?.above === 'ceo' ? ['ceo'] : ['gm', 'ceo'];
    // A limit nobody above it may act on would leave the request unapprovable.
    if (rule && mayApprove && !mayApprove(approvers)) return;
    if (rule && amount > rule.limit && !approvers.includes(role)) throw new Error(`settings.limits.err.${rule.above}`);
  });
}
