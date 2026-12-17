import { businessDay } from '../../utils/periods';
import { accountOf, type UserAccount } from './accounts';
import { auditSensitive } from './audit';

/**
 * ROL-02 / 06 Roles: the external accountant or auditor ("approved read/report/review scope with limited period; no
 * unrestricted write/export, system admin or employee data"). Deny by default; the backend keeps the same rules in
 * config/access.php (external_auditor) and app/Modules/Core/Services/ExternalAuditorAccess.php:
 *
 *   - only the listed reads of the books, and the app's basic settings; every write is refused
 *   - only while the grant is in force (until `expiresOn`, Dubai day); without one, nothing of the books
 *   - only within the grant's period: a report's from / to / as-of are kept inside it, listed entries outside it are
 *     left out
 *   - every call is recorded as data access (dataAccess.ts)
 */
export const AUDITOR_ROLE = 'externalAuditor';

export const AUDITOR_OPERATIONS = [
  'accounting.listAccounts',
  'accounting.listEntries',
  'accounting.listPeriods',
  'accounting.settings',
  'accounting.ledger',
  'accounting.trialBalance',
  'accounting.balanceSheet',
  'accounting.profitAndLoss',
  'accounting.vatReturn',
  'accounting.corporateTax',
  'accounting.cashFlow'
];

/** Reads every signed-in person makes to use the app at all (no business data). */
export const AUDITOR_BASICS = [
  'insights.settings',
  'insights.companyProfile',
  'insights.securitySettings',
  'insights.fixedLists',
  'security.myTwoFactor'
];

/** Listed rows outside the period are left out, by their date field. */
const DATED_LISTS: Record<string, string> = { 'accounting.listEntries': 'date' };

export const AUDITOR_MAX_DAYS = 366;

export interface AuditGrant {
  from: string;
  to: string;
  /** The last day (Dubai) the grant is in force. */
  expiresOn: string;
}

const today = () => businessDay(Date.now());

export const grantInForce = (grant: AuditGrant | undefined, day = today()): grant is AuditGrant =>
  Boolean(grant && grant.from && grant.to && grant.expiresOn >= day);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * What the auditor's call becomes: refused with a message key, or the input with the report dates kept inside the
 * period.
 */
export function guardAuditor(
  operation: string,
  isRead: boolean,
  input: Record<string, unknown>,
  grant: AuditGrant | undefined,
  actingHeader: string | null,
  day = today()
): { error: string } | { input: Record<string, unknown> } {
  if (actingHeader) return { error: 'common.forbiddenAction' };
  if (!isRead || ![...AUDITOR_OPERATIONS, ...AUDITOR_BASICS].includes(operation))
    return { error: 'common.forbiddenAction' };
  if (AUDITOR_BASICS.includes(operation)) return { input };
  if (!grantInForce(grant, day)) return { error: 'security.auditor.err.expired' };
  const inside = (d: unknown, fallback: string) =>
    typeof d !== 'string' || !DATE.test(d) ? fallback : d < grant.from ? grant.from : d > grant.to ? grant.to : d;
  const from = inside(input.from, grant.from);
  const to = inside(input.to, grant.to);
  const next: Record<string, unknown> = { ...input, from, to: to < from ? from : to };
  if ('asOf' in input || operation === 'accounting.balanceSheet') next.asOf = inside(input.asOf, grant.to);
  return { input: next };
}

/** Leaves out the listed rows dated outside the period. */
export function narrowAuditorRows(operation: string, result: unknown, grant: AuditGrant | undefined): unknown {
  const field = DATED_LISTS[operation];
  if (!field || !Array.isArray(result) || !grant) return result;
  return result.filter((row) => {
    const d = String((row as Record<string, unknown>)[field] ?? '').slice(0, 10);
    return d >= grant.from && d <= grant.to;
  });
}

/**
 * The System Administrator sets the period an external auditor reads and the last day of the grant (recent sign-in).
 * The account must have the external auditor as its main role; nobody sets their own.
 */
export function setAuditorGrant(employeeId: string, input: AuditGrant, actorId: string, day = today()): UserAccount {
  const account = accountOf(employeeId);
  if (!account) throw new Error('security.users.blocked.noAccount');
  if (employeeId === actorId) throw new Error('security.users.blocked.self');
  if (account.role !== AUDITOR_ROLE) throw new Error('security.auditor.err.role');
  const { from, to, expiresOn } = input;
  if (![from, to].every((d) => DATE.test(d ?? '')) || from > to) throw new Error('security.auditor.err.period');
  const latest = businessDay(Date.parse(`${day}T12:00:00Z`) + AUDITOR_MAX_DAYS * 86_400_000);
  if (!DATE.test(expiresOn ?? '') || expiresOn < day || expiresOn > latest)
    throw new Error('security.auditor.err.expiry');
  Object.assign(account, {
    auditGrant: { from, to, expiresOn },
    updatedAt: new Date().toISOString(),
    updatedBy: actorId
  });
  auditSensitive(actorId, 'security', "set the external auditor's period", employeeId);
  return account;
}
