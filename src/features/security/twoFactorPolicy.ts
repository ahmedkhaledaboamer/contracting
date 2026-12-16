import type { RoleId } from '../../types/domain';

/**
 * Roles that must use two-factor authentication (proposal p.35: "RBAC, Audit Log and 2FA for sensitive roles").
 * This is the only list: the mock API enforces it at sign-in, the profile dialog refuses to turn 2FA off for these
 * roles, and Settings › Security shows it. The backend must enforce the same list.
 *
 * - CEO and General Manager: approve money, prices and every exception.
 * - Accountant: posts to the books and pays.
 * - HR Manager: salaries, documents and payroll.
 * - System Administrator: users, settings and legacy data imports.
 * - Procurement Manager: approves purchase requests and orders.
 *
 * Every other role may turn 2FA on from the profile dialog; it is then required for that user too.
 */
export const SENSITIVE_TWO_FACTOR_ROLES = [
  'ceo',
  'gm',
  'accountant',
  'hrManager',
  'systemAdmin',
  'procurementManager',
  // ROL-02: an external identity reading the books.
  'externalAuditor'
] as const satisfies readonly RoleId[];

export const isSensitiveRole = (role: RoleId) => (SENSITIVE_TWO_FACTOR_ROLES as readonly RoleId[]).includes(role);
