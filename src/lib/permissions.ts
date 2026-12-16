import type { Action, DeptId, L, RoleId } from '../types/domain';
import { isFeatureOn, type FeatureId } from '../config/features';
import { areasShowPage, delegatedAreas } from './accessRules';

export interface RoleDef {
  id: RoleId;
  label: L;
  scope: L;
  userId: string;
  access: Partial<Record<DeptId, Action[]>> | 'all';
}

const FULL: Action[] = ['view', 'create', 'edit', 'delete', 'approve', 'export'];
const WORK: Action[] = ['view', 'create', 'edit', 'export'];
const VIEW: Action[] = ['view'];

const clientRoles: RoleDef[] = [
  {
    id: 'ceo',
    label: { en: 'CEO', ar: 'الرئيس التنفيذي' },
    scope: { en: 'All departments', ar: 'جميع الأقسام' },
    userId: 'emp-1',
    access: 'all'
  },
  {
    id: 'gm',
    label: { en: 'General Manager', ar: 'المدير العام' },
    scope: { en: 'All operations', ar: 'جميع العمليات' },
    userId: 'emp-2',
    access: 'all'
  },
  {
    id: 'salesManager',
    label: { en: 'Sales Manager', ar: 'مدير المبيعات' },
    scope: { en: 'Sales & his team', ar: 'المبيعات وفريقه' },
    userId: 'emp-3',
    access: { sales: FULL, marketing: VIEW, presales: VIEW }
  },
  {
    id: 'salesEngineer',
    label: { en: 'Sales Engineer', ar: 'مهندس مبيعات' },
    scope: { en: 'Own clients & quotations', ar: 'عملاؤه وعروضه' },
    userId: 'emp-4',
    access: { sales: WORK, presales: VIEW }
  },
  {
    id: 'marketingManager',
    label: { en: 'Marketing Manager', ar: 'مدير التسويق' },
    scope: { en: 'Marketing & campaigns', ar: 'التسويق والحملات' },
    userId: 'emp-9',
    access: { marketing: FULL, sales: ['view', 'create'] }
  },
  {
    id: 'presalesEngineer',
    label: { en: 'Estimation Engineer', ar: 'مهندس الدراسات والتسعير' },
    scope: { en: 'BOQs, estimates & tenders', ar: 'جداول الكميات والتسعير والعطاءات' },
    userId: 'emp-10',
    access: { presales: WORK, sales: VIEW }
  },
  {
    id: 'technicalManager',
    label: { en: 'Technical Manager', ar: 'المدير الفني' },
    scope: { en: 'Projects & site execution', ar: 'المشاريع والتنفيذ والمواقع' },
    userId: 'emp-11',
    // Pre-sales view: the Technical Manager reviews and approves BOQs there (proposal p.10, p.34).
    access: { technical: FULL, projects: WORK, presales: VIEW }
  },
  {
    id: 'projectManager',
    label: { en: 'Project Manager', ar: 'مدير المشاريع' },
    scope: { en: 'Projects', ar: 'المشاريع' },
    userId: 'emp-12',
    access: { projects: FULL, technical: ['view', 'create'], procurement: VIEW }
  },
  {
    id: 'accountant',
    label: { en: 'Accountant', ar: 'محاسب' },
    scope: { en: 'Accounts & finance', ar: 'الحسابات والمالية' },
    userId: 'emp-13',
    access: { finance: FULL, procurement: VIEW, projects: VIEW }
  },
  {
    id: 'procurementOfficer',
    label: { en: 'Procurement Officer', ar: 'مسؤول المشتريات' },
    scope: { en: 'Procurement & stores', ar: 'المشتريات والمخازن' },
    userId: 'emp-14',
    // Raises and runs purchasing; the Procurement Manager approves (nobody approves their own request).
    access: { procurement: WORK }
  },
  {
    id: 'hrManager',
    label: { en: 'HR Manager', ar: 'مدير الموارد البشرية' },
    scope: { en: 'Employees', ar: 'الموظفين' },
    userId: 'emp-15',
    access: { hr: FULL }
  },
  {
    id: 'maintenanceEngineer',
    label: { en: 'Maintenance Engineer', ar: 'مهندس صيانة' },
    scope: { en: 'Tickets, maintenance & AMC', ar: 'التذاكر والصيانة والعقود' },
    userId: 'emp-16',
    access: { maintenance: WORK }
  }
];

/* ---------- Roles added beyond the client's list of 12 ----------
 * Storekeeper was added so the requester, approver and receiver of a purchase are different people (requirements
 * v0.2 §10). Site Technician was added for the field app. Technical Engineer, Procurement Manager, Maintenance Manager and
 * Customer Service Agent were added so approvals in the proposal are done by a different person than the requester.
 * To remove one, delete it from this block and from RoleId in src/types/domain.ts.
 */
const extraRoles: RoleDef[] = [
  {
    id: 'technicalEngineer',
    label: { en: 'Site Engineer', ar: 'مهندس موقع' },
    scope: { en: 'Project tasks & material requests', ar: 'مهام المشروع وطلبات المواد' },
    userId: 'emp-19',
    // No procurement access: engineers request materials but never see stock balances.
    access: { technical: ['view', 'create', 'edit'], projects: VIEW }
  },
  {
    id: 'procurementManager',
    label: { en: 'Procurement Manager', ar: 'مدير المشتريات' },
    scope: { en: 'Purchasing approvals & stock returns', ar: 'اعتماد المشتريات وإرجاع المخزون' },
    userId: 'emp-46',
    access: { procurement: FULL }
  },
  {
    id: 'storekeeper',
    label: { en: 'Storekeeper', ar: 'أمين المخزن' },
    scope: { en: 'Goods receipt, issue / return & stock counts', ar: 'استلام البضائع والصرف والإرجاع والجرد' },
    userId: 'emp-43',
    // Runs the store only: sees purchasing to receive against orders, but never raises or approves them. Store
    // actions are granted by role in accessPolicy.ts, so the procurement officer who orders never receives.
    access: { procurement: VIEW }
  },
  {
    id: 'maintenanceManager',
    label: { en: 'Maintenance Manager', ar: 'مدير الصيانة' },
    scope: { en: 'Ticket priority & maintenance team assignment', ar: 'أولوية البلاغات وتوزيع فرق الصيانة' },
    userId: 'emp-47',
    access: { maintenance: FULL }
  },
  {
    id: 'customerServiceAgent',
    label: { en: 'Customer Service Agent', ar: 'موظف خدمة العملاء' },
    scope: { en: 'Open tickets & confirm closure', ar: 'فتح البلاغات وتأكيد الإغلاق' },
    userId: 'emp-48',
    access: { maintenance: ['view', 'create', 'edit'] }
  },
  {
    id: 'technician',
    label: { en: 'Site Foreman', ar: 'ملاحظ موقع' },
    scope: { en: 'My tasks on site', ar: 'مهامي في الموقع' },
    userId: 'emp-24',
    access: { technical: ['view', 'edit'] }
  },
  {
    id: 'systemAdmin',
    label: { en: 'System Administrator', ar: 'مسؤول النظام' },
    scope: { en: 'Security, settings & data import', ar: 'الأمان والإعدادات واستيراد البيانات' },
    userId: 'emp-45',
    access: { management: ['view', 'create', 'edit', 'export'] }
  },
  {
    // ROL-02 / 06 Roles: an external identity. No department access: only the reads of the books the access policy
    // lists for it, within the period of its grant (features/security/externalAuditor.ts).
    id: 'externalAuditor',
    label: { en: 'External Auditor', ar: 'مدقق خارجي' },
    scope: { en: 'Books of the granted period, read only', ar: 'دفاتر الفترة الممنوحة، قراءة فقط' },
    userId: 'ext-1',
    access: {}
  }
];

/** Menu items an extra role sees on top of its department access, by navigation item id. */
const extraRoleMenu: Partial<Record<RoleId, string[]>> = {
  technician: ['field'],
  technicalEngineer: ['field', 'material-requests']
};

/** Roles that see only the tasks assigned to them. */
const ownTasksOnly: RoleId[] = ['technician'];

/* ---------- end of extra roles ---------- */

export const roles: RoleDef[] = [...clientRoles, ...extraRoles];

/** Cost and margin figures stay with management, sales management, pre-sales, purchasing and whoever runs the project. */
const costRoles: RoleId[] = [
  'ceo',
  'gm',
  'salesManager',
  'presalesEngineer',
  'projectManager',
  'technicalManager',
  'procurementOfficer',
  'procurementManager',
  'accountant'
];
export const seesCost = (roleId: RoleId) => costRoles.includes(roleId);

export const seesOnlyOwnTasks = (roleId: RoleId) => ownTasksOnly.includes(roleId);

/** ROL-01: the role the mock's current request acts in, when it is not the person's main one. */
let acting: { userId: string; role: RoleId } | null = null;

/** Runs a mock operation with its person acting in `role`. */
export function actingAs<T>(userId: string, role: RoleId, run: () => T): T {
  const before = acting;
  acting = { userId, role };
  try {
    return run();
  } finally {
    acting = before;
  }
}

/** The role a person acts in: their demo account's, or the one the mock's current request names. */
export const roleOfUser = (userId: string | undefined): RoleId | undefined =>
  acting && acting.userId === userId ? acting.role : roles.find((r) => r.userId === userId)?.id;

/** Nobody signed in, or a role this version does not know: it sees and may do nothing. Never another role's access. */
export const NO_ROLE = 'none' as RoleId;

export function getRole(id: RoleId): RoleDef {
  return (
    roles.find((r) => r.id === id) ?? {
      id,
      label: { en: 'No role', ar: 'بدون دور' },
      scope: { en: 'No access', ar: 'بدون صلاحيات' },
      userId: '',
      access: {}
    }
  );
}

export function can(roleId: RoleId, dept: DeptId, action: Action = 'view'): boolean {
  const role = getRole(roleId);
  if (role.access === 'all') return true;
  return role.access[dept]?.includes(action) ?? false;
}

/** Whether a role sees a nav item: department access plus the item's own role list. */
export function canSeeNav(
  roleId: RoleId,
  item: { id?: string; dept: DeptId | null; roles?: RoleId[]; exclusive?: boolean; feature?: FeatureId }
): boolean {
  if (item.feature && !isFeatureOn(item.feature)) return false;
  if (!roles.some((r) => r.id === roleId)) return false;
  // Acting for someone else: only the pages of what they delegated.
  const areas = delegatedAreas();
  if (areas && !areasShowPage(areas, item.id)) return false;
  if (item.exclusive) return Boolean(item.roles?.includes(roleId));
  if (item.dept && !can(roleId, item.dept, 'view')) return false;
  if (roleId === 'ceo' || roleId === 'gm' || !item.roles) return true;
  return item.roles.includes(roleId) || Boolean(item.id && extraRoleMenu[roleId]?.includes(item.id));
}
