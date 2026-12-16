import { useMemo } from 'react';
import type { Action, DeptId, Employee, RoleId } from '../types/domain';
import { useAppSelector } from '../store';
import { can, canSeeNav, getRole, seesCost } from '../lib/permissions';
import { navItems } from '../config/navigation';
import { rowScopeKind } from '../lib/accessPolicy';
import { useEmployeeById } from './useLookups';

/**
 * The signed-in person, known from the session before the staff list loads. It is replaced by the full
 * employee record once that arrives, so screens never wait on it.
 */
function sessionUser(role: RoleId, userId: string): Employee {
  const def = getRole(role);
  return {
    id: userId,
    code: '',
    name: def.label,
    title: def.label,
    dept: 'management',
    email: '',
    phone: '',
    branch: 'dubai'
  };
}

export function usePermission() {
  const employeeById = useEmployeeById();
  const role = useAppSelector((s) => s.auth.role);
  const session = useAppSelector((s) => s.auth.user);
  const delegated = useAppSelector((s) => s.auth.acting?.delegation);
  const userId = session?.id ?? getRole(role).userId;
  return useMemo(
    () => ({
      role,
      roleDef: getRole(role),
      user: employeeById(userId) ?? session ?? sessionUser(role, userId),
      isExec: role === 'ceo' || role === 'gm',
      /** The API already returns only his own records (row scope in accessPolicy.ts); screens keep the filter as a guard. */
      ownDataOnly: rowScopeKind(role) === 'own',
      /** The API leaves cost and margin out for every other role (src/mocks/rowScope.ts). */
      canSeeCost: seesCost(role),
      canNav: (id: string) => {
        const item = navItems.find((i) => i.id === id);
        return item ? canSeeNav(role, item) : false;
      },
      /** Acting for someone else, the buttons are those of a decision only. */
      can: (dept: DeptId, action: Action = 'view') =>
        (!delegated || action === 'view' || action === 'approve') && can(role, dept, action)
    }),
    [role, userId, session, employeeById, delegated]
  );
}
