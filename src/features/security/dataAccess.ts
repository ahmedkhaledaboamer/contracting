import type { RoleId } from '../../types/domain';
import type { ExportLogEntry } from '../alerts/engine';

/**
 * 08 Event integrity: who viewed or exported sensitive data (payslips, salaries, personal documents, bank accounts,
 * PDFs and exports) and every read of the external auditor. The backend keeps the same map in config/security.php
 * (data_access) and app/Modules/Core/Services/DataAccessLog.php. Shown on its own tab (Insights › Audit log › Data
 * access), never mixed with the changes.
 */
export type DataAccessCategory =
  'payslip' | 'salary' | 'personalDoc' | 'bankAccount' | 'report' | 'document' | 'export' | 'auditorRead';

/** operation → [category, kind, only these roles' reads] */
export const DATA_ACCESS: Record<string, [DataAccessCategory, 'view' | 'export', RoleId[]?]> = {
  'hr.payslipPdf': ['payslip', 'export'],
  'hr.myPay': ['payslip', 'view'],
  // Sensitive only for those who get salaries and identity numbers with it.
  'hr.listProfiles': ['salary', 'view', ['hrManager', 'accountant']],
  'hr.listSalaryChanges': ['salary', 'view'],
  'hr.settlement': ['salary', 'view'],
  'finance.payrollLines': ['salary', 'view'],
  'hr.listDocuments': ['personalDoc', 'view'],
  'accounting.listBankAccounts': ['bankAccount', 'view'],
  'accounting.ledgerPdf': ['report', 'export'],
  'accounting.profitAndLossPdf': ['report', 'export'],
  'finance.invoicePdf': ['document', 'export'],
  'finance.voucherPdf': ['document', 'export']
};

export interface DataAccessEntry {
  id: string;
  at: string;
  actorId?: string;
  category: DataAccessCategory;
  kind: 'view' | 'export';
  /** The call ("hr.listProfiles"), or the name of the export. */
  operation: string;
  target?: string;
  role?: RoleId;
  format?: string;
  rows?: number;
  /** The auditor's period the report was kept to. */
  period?: string;
}

/** The mock's log. Screens read it through the API (insights.dataAccessLog). */
export const dataAccessLog: DataAccessEntry[] = [];

/** The category and kind a call is recorded under, or undefined when it is not a sensitive read for this reader. */
export function dataAccessCategory(
  operation: string,
  role: RoleId,
  primaryRole: RoleId
): [DataAccessCategory, 'view' | 'export'] | undefined {
  if (primaryRole === 'externalAuditor') return ['auditorRead', 'view'];
  const rule = DATA_ACCESS[operation];
  if (!rule || (rule[2] && !rule[2].includes(role))) return undefined;
  return [rule[0], rule[1]];
}

export function recordDataAccess(
  actorId: string,
  role: RoleId,
  primaryRole: RoleId,
  operation: string,
  subject?: string,
  query: Record<string, unknown> = {}
): DataAccessEntry | undefined {
  const found = dataAccessCategory(operation, role, primaryRole);
  if (!found) return undefined;
  const from = typeof query.from === 'string' ? query.from : '';
  const to = typeof query.to === 'string' ? query.to : typeof query.asOf === 'string' ? query.asOf : '';
  const entry: DataAccessEntry = {
    id: `access-${Date.now()}-${dataAccessLog.length}`,
    at: new Date().toISOString(),
    actorId,
    category: found[0],
    kind: found[1],
    operation,
    role,
    ...(subject ? { target: subject } : {}),
    ...(from || to ? { period: [from, to].filter(Boolean).join(' – ') } : {})
  };
  dataAccessLog.unshift(entry);
  return entry;
}

/** Data access and exports, newest first. */
export function dataAccessRows(exports: ExportLogEntry[], log: DataAccessEntry[] = dataAccessLog): DataAccessEntry[] {
  const fromExports = exports.map((e, i): DataAccessEntry => ({
    id: `export-${e.at}-${i}`,
    at: e.at,
    actorId: e.actorId,
    category: 'export',
    kind: 'export',
    operation: e.name,
    format: e.format,
    ...(e.rows === null ? {} : { rows: e.rows })
  }));
  return [...log, ...fromExports].sort((a, b) => b.at.localeCompare(a.at));
}
