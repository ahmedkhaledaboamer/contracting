import type { DeptId, Employee, RoleId } from '../../types/domain';
import { roles } from '../../lib/permissions';

/**
 * The role that heads each department. A new hire reports to the person in that role by default, so a new sales
 * engineer joins the Sales Manager's team (sales row scope follows `EmployeeProfile.managerId`, see salesTeamOf).
 * Departments without their own head (Pre-Sales) report to the General Manager; Management to the CEO.
 */
const headRole: Partial<Record<DeptId, RoleId>> = {
  sales: 'salesManager',
  marketing: 'marketingManager',
  technical: 'technicalManager',
  projects: 'projectManager',
  procurement: 'procurementManager',
  maintenance: 'maintenanceManager',
  hr: 'hrManager',
  finance: 'accountant',
  management: 'ceo'
};

const userOf = (role: RoleId) => roles.find((r) => r.id === role)?.userId;

/** The employee id of the department's head: the default manager of a new hire. */
export function departmentManagerOf(dept: DeptId): string {
  const head = headRole[dept];
  return (head && userOf(head)) || userOf('gm') || 'emp-2';
}

/**
 * Why `managerId` cannot manage someone in `dept`, as a translation key: the manager must be on the staff list and
 * work in the same department or in management.
 */
export function managerBlocker(
  dept: DeptId,
  managerId: string,
  staff: Pick<Employee, 'id' | 'dept'>[]
): string | undefined {
  const manager = staff.find((e) => e.id === managerId);
  if (!manager) return 'hr.hire.managerUnknown';
  if (manager.dept !== dept && manager.dept !== 'management') return 'hr.hire.managerDept';
  return undefined;
}
