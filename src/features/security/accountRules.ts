import type { RoleId } from '../../types/domain';

interface AccountState {
  employeeId: string;
  role: RoleId;
  active: boolean;
}

/**
 * Whether changing an account's role or status would leave no active System Administrator. Someone must always be
 * able to manage users, so the last active one can be neither deactivated nor given another role.
 */
export function removesLastAdmin(
  accounts: readonly AccountState[],
  employeeId: string,
  next: { role?: RoleId; active?: boolean }
): boolean {
  const account = accounts.find((a) => a.employeeId === employeeId);
  if (!account || account.role !== 'systemAdmin' || !account.active) return false;
  if ((next.role ?? account.role) === 'systemAdmin' && (next.active ?? account.active)) return false;
  return accounts.filter((a) => a.active && a.role === 'systemAdmin').length <= 1;
}
