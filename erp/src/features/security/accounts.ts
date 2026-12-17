import type { RoleId } from '../../types/domain';
import { roles } from '../../lib/permissions';

/**
 * User accounts: which employee signs in, with which role, and whether the account is active. The System
 * Administrator assigns roles and deactivates accounts; every change is audit-logged.
 *
 * Each demo role has a built-in account (its `userId` in permissions.ts). With the mock API only those built-in
 * accounts can sign in (`<roleId>@demo.local`), so their role is fixed here; deactivating one does block its
 * sign-in and ends its session. Accounts given to other employees are the contract for the backend.
 */
export interface UserAccount {
  employeeId: string;
  /** The main role. */
  role: RoleId;
  /** ROL-01: roles held besides the main one; the person acts in one at a time. */
  extraRoles?: RoleId[];
  active: boolean;
  /** One of the demo accounts, one per role. */
  builtIn: boolean;
  updatedAt?: string;
  updatedBy?: string;
  /** ROL-02: the external auditor's period and the last day of the grant (externalAuditor.ts). */
  auditGrant?: { from: string; to: string; expiresOn: string };
}

export const userAccounts: UserAccount[] = roles.map((role) => ({
  employeeId: role.userId,
  role: role.id,
  active: true,
  builtIn: true
}));

export const accountOf = (employeeId: string) => userAccounts.find((a) => a.employeeId === employeeId);

/** Every role a person holds, the main one first. */
export const heldRoles = (employeeId: string): RoleId[] => {
  const account = accountOf(employeeId);
  return account ? [account.role, ...(account.extraRoles ?? [])] : [];
};
