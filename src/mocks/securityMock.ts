import { setAuditorGrant } from '../features/security/externalAuditor';
import { legalHolds, releaseLegalHold, setLegalHold } from '../features/security/legalHolds';
import type { MockImplementation } from '../lib/api/contract';
import type { RoleId } from '../types/domain';
import { roles, roleOfUser } from '../lib/permissions';
import { employees } from '../data/employees';
import type { securityContract } from '../features/security/repository';
import { auditSensitive } from '../features/security/audit';
import { generateTotpSecret, otpauthUri } from '../features/security/totp';
import { isSensitiveRole } from '../features/security/twoFactorPolicy';
import {
  disableTwoFactor,
  enrolTwoFactor,
  enrolledAt,
  isEnrolled,
  recoveryCodesLeft,
  resetTwoFactor
} from '../features/security/twoFactor';
import { MockHttpError } from './createHandlers';
import { chainsFor, pendingForDelegation } from './approvalGuard';
import { simulateChain } from './approvalChainEngine';
import { LIMIT_KINDS, type LimitKind } from '../lib/accessRules';
import {
  assignRole,
  checkAssignRole,
  checkUserRoles,
  setUserActive,
  setUserRoles,
  userAccounts
} from '../features/security/engine';
import { decideChange, listChanges, onApproved, proposeChange } from '../features/security/sensitiveChanges';

const accountRole = (employeeId: string) => userAccounts.find((a) => a.employeeId === employeeId)?.role;
onApproved('roleGrant', (employeeId, after, actorId) => {
  if (after.role) assignRole(employeeId, after.role as RoleId, actorId);
  else setUserRoles(employeeId, after.extraRoles as RoleId[], actorId);
});
import {
  createDelegation,
  decideDelegation,
  ensureMaySeePending,
  decideLimits,
  listDelegations,
  proposeLimits,
  reviewLimits,
  revokeDelegation
} from '../features/security/delegationEngine';

import {
  decideBreakGlass,
  listBreakGlass,
  requestBreakGlass,
  revokeBreakGlass
} from '../features/security/breakGlassEngine';

/** Secrets handed out by "set up" and not confirmed yet, per user. */
const pendingSecrets = new Map<string, string>();

const roleOf = (actorId: string) => {
  const role = roleOfUser(actorId);
  if (!role) throw new MockHttpError(403, 'common.forbiddenAction');
  return role;
};

const asHttp = async <T>(run: () => Promise<T>) => {
  try {
    return await run();
  } catch (error) {
    throw new MockHttpError(409, error instanceof Error ? error.message : 'security.2fa.invalid');
  }
};

const asConflict = <T>(run: () => T) => {
  try {
    return run();
  } catch (error) {
    throw new MockHttpError(409, error instanceof Error ? error.message : 'common.errorTitle');
  }
};

/** A broken rule of the approval policy answers 422, as the backend does; the rest keep their status. */
const asRule = <T>(run: () => T) => {
  try {
    return run();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'common.errorTitle';
    if (message.startsWith('settings.policy.err.') || message.startsWith('settings.limits.err.'))
      throw new MockHttpError(message.endsWith('.pending') ? 409 : 422, message);
    throw error;
  }
};

export const securityMock: MockImplementation<typeof securityContract> = {
  listUserAccounts: () => userAccounts.map((account) => ({ ...account, twoFactor: isEnrolled(account.employeeId) })),
  // ROL-01: a sensitive role given by the System Administrator waits for the CEO or GM.
  assignRole: ({ employeeId, role }, { actorId }) =>
    asConflict(() =>
      roleOf(actorId) === 'systemAdmin' &&
      isSensitiveRole(role) &&
      checkAssignRole(employeeId, role, actorId)?.role !== role
        ? proposeChange('roleGrant', employeeId, { role: accountRole(employeeId) ?? null }, { role }, actorId)
        : assignRole(employeeId, role, actorId)
    ),
  setUserActive: ({ employeeId, active }, { actorId }) => asConflict(() => setUserActive(employeeId, active, actorId)),
  setAuditorGrant: ({ employeeId, ...grant }, { actorId }) =>
    asConflict(() => setAuditorGrant(employeeId, grant, actorId)),
  listLegalHolds: () => legalHolds,
  setLegalHold: (input, { actorId }) => asConflict(() => setLegalHold(input, actorId)),
  releaseLegalHold: ({ id, reason }, { actorId }) => asConflict(() => releaseLegalHold(id, reason, actorId)),
  setUserRoles: ({ employeeId, roles: wanted }, { actorId }) =>
    asConflict(() => {
      const held = checkUserRoles(employeeId, wanted, actorId).account.extraRoles ?? [];
      return roleOf(actorId) === 'systemAdmin' && wanted.some((r) => !held.includes(r) && isSensitiveRole(r))
        ? proposeChange('roleGrant', employeeId, { extraRoles: held }, { extraRoles: wanted }, actorId)
        : setUserRoles(employeeId, wanted, actorId);
    }),
  listSensitiveChanges: (_, { actorId }) => listChanges(actorId, roleOf(actorId)),
  decideSensitiveChange: ({ id, approve, note }, { actorId }) =>
    asConflict(() => decideChange(id, approve, actorId, roleOf(actorId), note)),
  listDelegations: (_, { actorId }) => listDelegations(actorId),
  createDelegation: (input, { actorId }) => createDelegation(input, actorId, roleOf(actorId)),
  decideDelegation: ({ id, approve, note = '' }, { actorId }) => decideDelegation(id, approve, note, actorId),
  revokeDelegation: ({ id }, { actorId }) => revokeDelegation(id, actorId),
  delegationPending: ({ id }, { actorId }) => {
    try {
      return pendingForDelegation(ensureMaySeePending(id, actorId));
    } catch (error) {
      if (error instanceof Error && error.message === 'common.forbiddenAction')
        throw new MockHttpError(403, error.message);
      throw error;
    }
  },
  listBreakGlass: (_, { actorId }) => listBreakGlass(actorId),
  requestBreakGlass: (input, { actorId }) => asConflict(() => requestBreakGlass(input, actorId)),
  decideBreakGlass: ({ id, approve, note = '' }, { actorId }) =>
    asConflict(() => decideBreakGlass(id, approve, note, actorId)),
  revokeBreakGlass: ({ id }, { actorId }) => {
    try {
      return revokeBreakGlass(id, actorId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'common.errorTitle';
      throw new MockHttpError(
        message === 'common.forbiddenAction' ? 403 : /not found$/i.test(message) ? 404 : 409,
        message
      );
    }
  },
  approvalLimits: () => reviewLimits(),
  proposeApprovalLimits: ({ limits, reason, policy }, { actorId }) =>
    asRule(() => {
      // A named approver is a member of staff (as the backend checks).
      const named = Object.values(policy?.chains ?? {}).flatMap((bands) =>
        (bands ?? []).flatMap((b) => b.steps.flatMap((s) => s.users ?? []))
      );
      if (named.some((u) => !employees.some((e) => e.id === u))) throw new Error('settings.policy.err.user');
      return proposeLimits(limits, reason, actorId, policy);
    }),
  simulateApprovalPolicy: (input) =>
    asRule(() => {
      if (!LIMIT_KINDS.includes(input.kind)) throw new Error('settings.policy.err.kind');
      if (!(Number(input.amount) >= 0)) throw new Error('settings.limits.err.amount');
      return simulateChain(input);
    }),
  approvalChains: ({ kind, ids }) => {
    if (!LIMIT_KINDS.includes(kind as LimitKind)) throw new MockHttpError(422, 'validation.invalid');
    return chainsFor(
      kind as LimitKind,
      String(ids ?? '')
        .split(',')
        .filter(Boolean)
    );
  },
  decideApprovalLimits: ({ id, approve }, { actorId }) => decideLimits(id, approve, actorId),
  myTwoFactor: (_, { actorId }) => ({
    enrolled: isEnrolled(actorId),
    required: isSensitiveRole(roleOf(actorId)),
    recoveryCodesLeft: recoveryCodesLeft(actorId)
  }),
  startTwoFactorSetup: (_, { actorId }) => {
    if (isEnrolled(actorId)) throw new MockHttpError(409, 'security.2fa.alreadyEnrolled');
    const secret = generateTotpSecret();
    pendingSecrets.set(actorId, secret);
    const email = employees.find((item) => item.id === actorId)?.email ?? actorId;
    return { secret, otpauthUri: otpauthUri(secret, email) };
  },
  enableTwoFactor: ({ code }, { actorId }) =>
    asHttp(async () => {
      const secret = pendingSecrets.get(actorId);
      if (!secret) throw new Error('security.2fa.noSetup');
      const recoveryCodes = await enrolTwoFactor(actorId, secret, code);
      pendingSecrets.delete(actorId);
      auditSensitive(actorId, 'security', 'enabled two-factor authentication', actorId);
      return { recoveryCodes };
    }),
  disableTwoFactor: ({ code }, { actorId }) =>
    asHttp(async () => {
      await disableTwoFactor(actorId, roleOf(actorId), code);
      auditSensitive(actorId, 'security', 'disabled two-factor authentication', actorId);
      return null;
    }),
  listTwoFactorUsers: () =>
    roles.map((role) => ({
      userId: role.userId,
      role: role.id,
      required: isSensitiveRole(role.id),
      enrolled: isEnrolled(role.userId),
      enrolledAt: enrolledAt(role.userId),
      recoveryCodesLeft: recoveryCodesLeft(role.userId)
    })),
  resetTwoFactor: ({ userId }, { actorId }) => {
    if (!roles.some((role) => role.userId === userId)) throw new MockHttpError(404, 'User not found');
    resetTwoFactor(userId);
    pendingSecrets.delete(userId);
    auditSensitive(actorId, 'security', 'reset two-factor authentication', userId);
    return null;
  }
};
