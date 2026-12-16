import type { RoleId } from '../../types/domain';
import { ruleFor } from '../../lib/accessPolicy';
import { roles } from '../../lib/permissions';
import { auditSensitive } from './audit';
import { accountOf } from './accounts';

/**
 * Break-glass access (06 Model: "exceptional access independently approved, time-limited and audited"). The System
 * Administrator asks for specific roles or operations for a few hours, with the reason; the CEO or GM — never the
 * requester — approves it. It starts when approved, ends by itself after its hours or when revoked, and every call
 * made with it (and every write the grantee makes while it is in force) is recorded on the grant and in the audit log
 * with a break-glass marker. The backend keeps the same rules (Core/Services/BreakGlassService.php).
 */
export interface BreakGlassAction {
  operation: string;
  method: string;
  subject?: string;
  /** The HTTP status the call was answered with. */
  status: number;
  /** Made with the grant (a granted role or operation), not in the person's own role. */
  elevated: boolean;
  at: string;
}

export type BreakGlassStatus = 'pending' | 'approved' | 'rejected' | 'revoked' | 'expired';

export interface BreakGlassGrant {
  id: string;
  requesterId: string;
  roles: RoleId[];
  /** "domain.operation", as in the access policy. */
  operations: string[];
  reason: string;
  hours: number;
  /** "expired": approved and its time is up (computed). */
  status: BreakGlassStatus;
  active: boolean;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  startsAt?: string;
  endsAt?: string;
  revokedBy?: string;
  revokedAt?: string;
  /** Newest first, the last 100. */
  actions: BreakGlassAction[];
}

export interface BreakGlassInput {
  roles: RoleId[];
  operations: string[];
  reason: string;
  hours: number;
}

export const BREAK_GLASS_MAX_HOURS = 8;
/** Roles never lent: the approvers themselves and the administrator's own. */
const NOT_GRANTABLE: RoleId[] = ['ceo', 'gm', 'systemAdmin'];
export const GRANTABLE_ROLES: RoleId[] = roles.map((r) => r.id).filter((id) => !NOT_GRANTABLE.includes(id));
/** Calls never made with break-glass access: the grant's own steps and the other second-person approvals. */
export const NEVER_OPERATIONS = [
  'security.requestBreakGlass',
  'security.decideBreakGlass',
  'security.revokeBreakGlass',
  'security.decideDelegation',
  'security.proposeApprovalLimits',
  'security.decideApprovalLimits',
  'security.decideSensitiveChange'
];
const EXEC: RoleId[] = ['ceo', 'gm'];

/** Stored grants; the status is "approved" until revoked, "expired" is worked out on read. */
const grants: BreakGlassGrant[] = [];
export const resetBreakGlassForTests = () => grants.splice(0);

const isExec = (actorId: string) => EXEC.includes(accountOf(actorId)?.role as RoleId);

/** In force now: approved, started, not past its end. */
export const grantInForce = (g: BreakGlassGrant, now = Date.now()) =>
  g.status === 'approved' &&
  Boolean(g.startsAt && g.endsAt) &&
  now >= Date.parse(g.startsAt!) &&
  now < Date.parse(g.endsAt!);

const view = (g: BreakGlassGrant, now = Date.now()): BreakGlassGrant => ({
  ...g,
  status: g.status === 'approved' && g.endsAt && now >= Date.parse(g.endsAt) ? 'expired' : g.status,
  active: grantInForce(g, now),
  actions: g.actions.slice(0, 100)
});

/** The System Administrator sees their own; the CEO and GM see all. */
export const listBreakGlass = (actorId: string, now = Date.now()): BreakGlassGrant[] =>
  grants.filter((g) => isExec(actorId) || g.requesterId === actorId).map((g) => view(g, now));

/** The grant a person holds now, if any. */
export const activeGrantFor = (userId: string, now = Date.now()): BreakGlassGrant | undefined =>
  grants.find((g) => g.requesterId === userId && grantInForce(g, now));

/** The grant sent with the session: the one in force, without its log. */
export const sessionBreakGlass = (userId: string, now = Date.now()): BreakGlassGrant | null => {
  const g = activeGrantFor(userId, now);
  return g ? { ...view(g, now), actions: [] } : null;
};

/** Whether a grant lets its holder make a call outside their own role. */
export const grantCovers = (g: BreakGlassGrant, operation: string) =>
  !NEVER_OPERATIONS.includes(operation) && g.operations.includes(operation);

const knownOperation = (name: string) => {
  const [domain, operation] = name.split('.');
  return Boolean(domain && operation && (ruleFor(domain, operation, true) || ruleFor(domain, operation, false)));
};

export function requestBreakGlass(input: BreakGlassInput, actorId: string, now = new Date()): BreakGlassGrant {
  if (accountOf(actorId)?.role !== 'systemAdmin') throw new Error('common.forbiddenAction');
  const wantedRoles = [...new Set(input.roles ?? [])];
  const operations = [...new Set((input.operations ?? []).map((o) => o.trim()).filter(Boolean))];
  if (
    wantedRoles.length + operations.length === 0 ||
    wantedRoles.some((r) => !GRANTABLE_ROLES.includes(r)) ||
    operations.some((o) => NEVER_OPERATIONS.includes(o) || !knownOperation(o))
  )
    throw new Error('security.breakGlass.err.scope');
  const reason = (input.reason ?? '').trim();
  if (reason.length < 10) throw new Error('security.breakGlass.err.reason');
  if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > BREAK_GLASS_MAX_HOURS)
    throw new Error('security.breakGlass.err.hours');
  if (grants.some((g) => g.requesterId === actorId && (g.status === 'pending' || grantInForce(g, now.getTime()))))
    throw new Error('security.breakGlass.err.open');
  const made: BreakGlassGrant = {
    id: `bg-${crypto.randomUUID()}`,
    requesterId: actorId,
    roles: wantedRoles,
    operations,
    reason: reason.slice(0, 500),
    hours: input.hours,
    status: 'pending',
    active: false,
    createdAt: now.toISOString(),
    actions: []
  };
  grants.unshift(made);
  auditSensitive(actorId, 'security', 'asked for break-glass access', made.id);
  return view(made, now.getTime());
}

const find = (id: string) => {
  const found = grants.find((g) => g.id === id);
  if (!found) throw new Error('Grant not found');
  return found;
};

/** The CEO or GM, never the requester. It starts at once and lasts its hours. */
export function decideBreakGlass(id: string, approve: boolean, note: string, actorId: string, now = new Date()) {
  const g = find(id);
  if (g.requesterId === actorId) throw new Error('security.breakGlass.err.own');
  if (g.status !== 'pending') throw new Error('security.breakGlass.err.decided');
  const trimmed = (note ?? '').trim();
  if (!approve && trimmed.length < 3) throw new Error('security.breakGlass.err.note');
  Object.assign(g, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: now.toISOString(),
    note: trimmed || undefined,
    ...(approve
      ? { startsAt: now.toISOString(), endsAt: new Date(now.getTime() + g.hours * 3_600_000).toISOString() }
      : {})
  });
  auditSensitive(actorId, 'security', approve ? 'approved break-glass access' : 'rejected break-glass access', id);
  return view(g, now.getTime());
}

/** Ends it early: the requester (their own), the CEO or the GM. */
export function revokeBreakGlass(id: string, actorId: string, now = new Date()) {
  const g = find(id);
  if (g.requesterId !== actorId && !isExec(actorId)) throw new Error('common.forbiddenAction');
  if (g.status !== 'pending' && !grantInForce(g, now.getTime())) throw new Error('security.breakGlass.err.decided');
  Object.assign(g, { status: 'revoked', revokedBy: actorId, revokedAt: now.toISOString() });
  auditSensitive(actorId, 'security', 'revoked break-glass access', id);
  return view(g, now.getTime());
}

/** Records a call on the grant and in the audit log, with the break-glass marker. */
export function recordBreakGlassAction(
  g: BreakGlassGrant,
  actorId: string,
  action: Omit<BreakGlassAction, 'at'>,
  now = new Date()
) {
  const stored = grants.find((x) => x.id === g.id) ?? g;
  stored.actions.unshift({ ...action, at: now.toISOString() });
  if (stored.actions.length > 500) stored.actions.length = 500;
  auditSensitive(
    actorId,
    'security',
    `[break-glass ${g.id}] ${action.operation}${action.elevated ? ' (elevated)' : ''} → ${action.status}`,
    action.subject ?? g.id
  );
}
