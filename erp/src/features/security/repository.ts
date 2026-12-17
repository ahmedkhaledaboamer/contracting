import type { AuditGrant } from './externalAuditor';
import type { LegalHold, LegalHoldInput } from './legalHolds';
import type { RoleId } from '../../types/domain';
import type { SensitiveChange } from './sensitiveChanges';
import { apiClient, createRepository, read, write } from '../../lib/api';
import { documentTemplateKeys, legalTextKeys, userAccountKeys } from '../../lib/api/queryKeys';
import type { ApprovalLimitSet, LimitKind } from '../../lib/accessRules';
import type { ApprovalPolicy, RecordChain, Simulation, SimulationInput } from './approvalPolicy';
import type { Delegation, DelegationInput, LimitReview, PendingItem } from './delegationEngine';
import type { UserAccount } from './engine';
import type { BreakGlassGrant, BreakGlassInput } from './breakGlassEngine';

export const twoFactorKeys = { all: ['security', 'twoFactor'] as const };

export const delegationKeys = { all: ['security', 'delegations'] as const };
export const limitKeys = { all: ['security', 'approvalLimits'] as const };
export const chainKeys = { all: ['security', 'approvalChains'] as const };
export const sensitiveChangeKeys = { all: ['security', 'sensitiveChanges'] as const };
export const breakGlassKeys = { all: ['security', 'breakGlass'] as const };
export const legalHoldKeys = { all: ['security', 'legalHolds'] as const };
export type { BreakGlassAction, BreakGlassGrant } from './breakGlassEngine';
export type { Delegation, DelegatedDecision, LimitChange, LimitReview, PendingItem } from './delegationEngine';

export interface MyTwoFactor {
  enrolled: boolean;
  /** The role is in SENSITIVE_TWO_FACTOR_ROLES: 2FA cannot be turned off. */
  required: boolean;
  recoveryCodesLeft: number;
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUri: string;
}

export interface TwoFactorUserRow {
  userId: string;
  role: RoleId;
  required: boolean;
  enrolled: boolean;
  enrolledAt?: string;
  recoveryCodesLeft: number;
}

export type { UserAccount } from './engine';

/** An account as listed in Settings › Users: with whether its user has set up 2FA. */
export interface UserAccountRow extends UserAccount {
  twoFactor: boolean;
}

export const securityContract = {
  /** Every user account with its role and status (System Administrator). */
  listUserAccounts: read<UserAccountRow[]>('/security/users'),
  /** Gives an employee an account with a role, or changes the role of their account. */
  /** ROL-01: a sensitive role given by the System Administrator answers 202 with the change waiting for the CEO or GM. */
  assignRole: write<UserAccount | SensitiveChange, { employeeId: string; role: RoleId }>(
    'PUT',
    '/security/users/:employeeId/role',
    [userAccountKeys.all]
  ),
  /** ROL-01: the roles a person holds besides the main one. */
  setUserRoles: write<UserAccount | SensitiveChange, { employeeId: string; roles: RoleId[] }>(
    'PUT',
    '/security/users/:employeeId/roles',
    [userAccountKeys.all]
  ),
  /** ROL-04: delegations the person gave or was given (CEO, GM and System Administrator: all). */
  listDelegations: read<Delegation[]>('/security/delegations'),
  createDelegation: write<Delegation, DelegationInput>('POST', '/security/delegations', [delegationKeys.all]),
  decideDelegation: write<Delegation, { id: string; approve: boolean; note?: string }>(
    'POST',
    '/security/delegations/:id/decide',
    [delegationKeys.all]
  ),
  revokeDelegation: write<Delegation, { id: string }>('POST', '/security/delegations/:id/revoke', [delegationKeys.all]),
  /** ROL-04: what already waits for the grantor that the delegate may decide now (empty once it ends). */
  delegationPending: read<PendingItem[], { id: string }>('/security/delegations/:id/pending'),
  /** S-5, S-6, ROL-01: changes waiting for a second person, those the reader decides or proposed. */
  listSensitiveChanges: read<SensitiveChange[]>('/security/changes'),
  decideSensitiveChange: write<SensitiveChange, { id: string; approve: boolean; note?: string }>(
    'POST',
    '/security/changes/:id/decide',
    [sensitiveChangeKeys.all, userAccountKeys.all, documentTemplateKeys.all, legalTextKeys.all]
  ),
  /** Break-glass access: the System Administrator's own grants (CEO, GM: all), with what was done with them. */
  listBreakGlass: read<BreakGlassGrant[]>('/security/break-glass'),
  /** The System Administrator asks for roles or operations for a few hours, with the reason. */
  requestBreakGlass: write<BreakGlassGrant, BreakGlassInput>('POST', '/security/break-glass', [breakGlassKeys.all]),
  /** The CEO or GM, never the requester; it starts at once and ends by itself. */
  decideBreakGlass: write<BreakGlassGrant, { id: string; approve: boolean; note?: string }>(
    'POST',
    '/security/break-glass/:id/decide',
    [breakGlassKeys.all]
  ),
  revokeBreakGlass: write<BreakGlassGrant, { id: string }>('POST', '/security/break-glass/:id/revoke', [
    breakGlassKeys.all
  ]),
  /** ROL-06: the approval limits in effect and their changes. */
  approvalLimits: read<LimitReview>('/security/approval-limits'),
  /** With `policy`, the approval chains and extra rules too (kept as they are when left out). */
  proposeApprovalLimits: write<LimitReview, { limits: ApprovalLimitSet; reason: string; policy?: ApprovalPolicy }>(
    'POST',
    '/security/approval-limits',
    [limitKeys.all]
  ),
  /** ROL-06: the chain a request would get, without creating anything (a draft policy may be tried). */
  simulateApprovalPolicy: write<Simulation, SimulationInput>('POST', '/security/approval-policy/simulate', []),
  /** ROL-06: the approval inbox: each record's chain (current and remaining steps) and those decided before. */
  approvalChains: read<RecordChain[], { kind: LimitKind; ids: string }>('/security/approval-chains'),
  decideApprovalLimits: write<LimitReview, { id: string; approve: boolean }>(
    'POST',
    '/security/approval-limits/:id/decide',
    [limitKeys.all]
  ),
  /** Deactivates or reactivates an account; a deactivated user cannot sign in. */
  setUserActive: write<UserAccount, { employeeId: string; active: boolean }>(
    'PUT',
    '/security/users/:employeeId/active',
    [userAccountKeys.all]
  ),
  /** ROL-02: the period an external auditor reads and the last day of the grant (recent sign-in). */
  setAuditorGrant: write<UserAccount, { employeeId: string } & AuditGrant>(
    'PUT',
    '/security/users/:employeeId/auditor-grant',
    [userAccountKeys.all]
  ),
  /** Event integrity: legal holds in force and released (CEO, GM, System Administrator). */
  listLegalHolds: read<LegalHold[]>('/security/legal-holds'),
  /** The CEO keeps a record or a range of days out of the tidy and the audit archive (recent sign-in). */
  setLegalHold: write<LegalHold, LegalHoldInput>('POST', '/security/legal-holds', [legalHoldKeys.all]),
  releaseLegalHold: write<LegalHold, { id: string; reason: string }>('POST', '/security/legal-holds/:id/release', [
    legalHoldKeys.all
  ]),
  myTwoFactor: read<MyTwoFactor>('/security/2fa/me'),
  startTwoFactorSetup: write<TwoFactorSetup, void>('POST', '/security/2fa/setup', []),
  enableTwoFactor: write<{ recoveryCodes: string[] }, { code: string }>('POST', '/security/2fa/enable', [
    twoFactorKeys.all
  ]),
  disableTwoFactor: write<null, { code: string }>('POST', '/security/2fa/disable', [twoFactorKeys.all]),
  listTwoFactorUsers: read<TwoFactorUserRow[]>('/security/2fa/users'),
  resetTwoFactor: write<null, { userId: string }>('POST', '/security/2fa/users/:userId/reset', [
    twoFactorKeys.all,
    userAccountKeys.all
  ])
};

export const securityRepository = createRepository(securityContract, apiClient, 'security');
