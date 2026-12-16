import type { RoleId } from '../../types/domain';
import { employees, externalPeople } from '../../data/employees';
import { profiles } from '../../data/hr';
import { getRole, roles } from '../../lib/permissions';
import { accountOf, heldRoles, userAccounts, type UserAccount } from './accounts';
import { auditSensitive } from './audit';
import { rolesConflict } from '../../lib/accessRules';
import { removesLastAdmin } from './accountRules';

export { heldRoles, userAccounts, type UserAccount };

/** ROL-02: the day after the last working day, an account is closed (the demo accounts, one per role, stay). */
const hasLeft = (employeeId: string) => {
  const leaveDate = profiles.find((p) => p.employeeId === employeeId)?.leaveDate;
  return Boolean(leaveDate && leaveDate.slice(0, 10) < new Date().toISOString().slice(0, 10));
};

/** An employee without an account, or with an active one, may use the app. */
export const isAccountActive = (employeeId: string) => {
  const account = accountOf(employeeId);
  return (account?.active ?? true) && (account?.builtIn === true || !hasLeft(employeeId));
};

/** Gives an employee an account with a role, or changes the role of their account. */
export function assignRole(employeeId: string, role: RoleId, actorId: string): UserAccount {
  const account = checkAssignRole(employeeId, role, actorId);
  if (account?.role === role) return account;
  const at = new Date().toISOString();
  const saved: UserAccount = account ?? { employeeId, role, active: true, builtIn: false };
  // A new job starts without the roles of the old one.
  Object.assign(saved, { role, extraRoles: undefined, updatedAt: at, updatedBy: actorId });
  if (!account) userAccounts.push(saved);
  auditSensitive(actorId, 'security', `assigned the role ${getRole(role).label.en}`, employeeId);
  return saved;
}

/** The checks of assignRole, also run before a grant is sent for a second approval (ROL-01). */
export function checkAssignRole(employeeId: string, role: RoleId, actorId: string): UserAccount | undefined {
  if (![...employees, ...externalPeople].some((e) => e.id === employeeId))
    throw new Error('security.users.blocked.employee');
  if (!roles.some((r) => r.id === role)) throw new Error('security.users.blocked.role');
  const account = accountOf(employeeId);
  if (account?.role === role) return account;
  if (account?.builtIn) throw new Error('security.users.blocked.builtIn');
  if (employeeId === actorId) throw new Error('security.users.blocked.self');
  if (removesLastAdmin(userAccounts, employeeId, { role })) throw new Error('security.users.blocked.lastAdmin');
  return account;
}

/**
 * ROL-01: the roles a person holds besides the main one. Nobody changes their own, and roles that check each other
 * are never held by one person.
 */
export function setUserRoles(employeeId: string, wanted: RoleId[], actorId: string): UserAccount {
  const { account, extraRoles } = checkUserRoles(employeeId, wanted, actorId);
  Object.assign(account, { extraRoles, updatedAt: new Date().toISOString(), updatedBy: actorId });
  auditSensitive(actorId, 'security', `changed the additional roles: ${extraRoles.join(', ') || 'none'}`, employeeId);
  return account;
}

/** The checks of setUserRoles, also run before a grant is sent for a second approval (ROL-01). */
export function checkUserRoles(employeeId: string, wanted: RoleId[], actorId: string) {
  const account = accountOf(employeeId);
  if (!account) throw new Error('security.users.blocked.noAccount');
  if (employeeId === actorId) throw new Error('security.users.blocked.self');
  if (wanted.some((id) => !roles.some((r) => r.id === id))) throw new Error('security.users.blocked.role');
  const extraRoles = [...new Set(wanted)].filter((id) => id !== account.role);
  if (rolesConflict([account.role, ...extraRoles])) throw new Error('security.users.blocked.conflict');
  return { account, extraRoles };
}

/** Deactivates (the user can no longer sign in, and an open session ends) or reactivates an account. */
export function setUserActive(employeeId: string, active: boolean, actorId: string): UserAccount {
  const account = accountOf(employeeId);
  if (!account) throw new Error('security.users.blocked.noAccount');
  if (account.active === active) return account;
  if (!active && employeeId === actorId) throw new Error('security.users.blocked.self');
  if (removesLastAdmin(userAccounts, employeeId, { active })) throw new Error('security.users.blocked.lastAdmin');
  Object.assign(account, { active, updatedAt: new Date().toISOString(), updatedBy: actorId });
  auditSensitive(
    actorId,
    'security',
    active ? 'reactivated the user account' : 'deactivated the user account',
    employeeId
  );
  return account;
}
