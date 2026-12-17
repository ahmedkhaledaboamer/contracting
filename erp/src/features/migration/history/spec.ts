import type { RoleId } from '../../../types/domain';
import type { RowTools } from '../legacyRows';

/*
 * History imports (the backend's Migration/Services/History): the records a department kept in its old system and
 * brings in through its table's Import button — leads, quotations, receipts, purchase orders, surveys, HR records and
 * the like. Each kind is described once here (template, required fields, example row, who imports it) and checked by
 * its group file (sales.ts, finance.ts, hr.ts). Everything they create is marked `migrated`: reference and history
 * only, skipped by the ledger, stock quantities, approval flows and KPIs. Balances come in only through the
 * approved opening balances and the open-stock import.
 */

export type Row = Record<string, string>;

export const historyEntities = [
  // Sales and pre-sales
  'leads',
  'quotations',
  'followUps',
  'salesContracts',
  'siteSurveys',
  // Finance, procurement and service
  'receipts',
  'purchaseOrders',
  'pettyCash',
  'preventiveVisits',
  'warranties',
  // HR
  'attendance',
  'employeeDocuments',
  'evaluations',
  'trainingRecords',
  'candidates',
  'companyAssets'
] as const;
export type HistoryEntity = (typeof historyEntities)[number];
export const isHistoryEntity = (entity: string): entity is HistoryEntity =>
  (historyEntities as readonly string[]).includes(entity);

/** Lookups every kind may need; each group adds its own under its key (built by the mock, mocks/historyImport*.ts). */
export interface HistoryContext {
  /** Who imports: a row about oneself is refused where it matters (HR). */
  actorId?: string;
  /** Today in Dubai (yyyy-mm-dd). */
  today: string;
  clients: { id: string; code: string; names: string[] }[];
  projects: { id: string; code: string; clientId: string; contractCode?: string }[];
  employees: { id: string; code: string; profile: boolean }[];
  suppliers: { id: string; code: string; names: string[] }[];
  items: { id: string; sku: string }[];
  /** Codes (or row ids) already on file, per kind, compared without case. */
  known: Partial<Record<HistoryEntity, string[]>>;
  /** Group-specific lookups. */
  sales?: Record<string, unknown>;
  finance?: Record<string, unknown>;
  hr?: Record<string, unknown>;
}

export const noHistoryContext: HistoryContext = {
  today: '',
  clients: [],
  projects: [],
  employees: [],
  suppliers: [],
  items: [],
  known: {}
};

export interface HistorySpec {
  template: string[];
  required: string[];
  example: string[][];
  /** Besides the System Administrator, CEO and GM: the head of the department that keeps the records. */
  roles: RoleId[];
  /** The column that names a row in the preview (and dedupes it unless `rowId` says otherwise). */
  key: string;
  /** What tells one row from another when the key column is not enough (normalized). */
  rowId?: (v: Row) => string;
  /** Checks one row: fixes its values in place (dates, links as ids) and adds reasons to `errors`. */
  check: (v: Row, errors: string[], all: Row[], context: HistoryContext, tools: RowTools) => void;
}

export const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
export const compact = (value?: string) => normalized(value).replace(/[\s_-]/g, '');

/** One of the list, matched without case, spaces or dashes; the default when empty. */
export function oneOf(
  v: Row,
  field: string,
  values: readonly string[],
  fallback: string | undefined,
  error: string,
  errors: string[]
) {
  if (!v[field]) {
    v[field] = fallback ?? '';
    return;
  }
  const found = values.find((x) => compact(x) === compact(v[field]));
  if (found) v[field] = found;
  else errors.push(error);
}

export const clientOf = (value: string, context: HistoryContext) =>
  context.clients.find(
    (c) => normalized(c.code) === normalized(value) || c.names.some((n) => normalized(n) === normalized(value))
  );

export const employeeOf = (value: string, context: HistoryContext) =>
  context.employees.find((e) => normalized(e.code) === normalized(value) || normalized(e.id) === normalized(value));

export const supplierOf = (value: string, context: HistoryContext) =>
  context.suppliers.find(
    (s) => normalized(s.code) === normalized(value) || s.names.some((n) => normalized(n) === normalized(value))
  );

export const projectOf = (value: string, context: HistoryContext) =>
  context.projects.find(
    (p) => normalized(p.code) === normalized(value) || normalized(p.contractCode) === normalized(value)
  );

/** `client` (code or name) as `clientId`, and `project` (if given) as `projectId` when it is that client's. */
export function clientAndProject(v: Row, errors: string[], context: HistoryContext) {
  const client = v.client ? clientOf(v.client, context) : undefined;
  if (v.client && !client) errors.push('migration.errors.unknownClient');
  if (client) v.clientId = client.id;
  if (!v.project) return;
  const project = projectOf(v.project, context);
  if (!project) errors.push('migration.errors.unknownProject');
  else if (client && project.clientId !== client.id) errors.push('migration.errors.projectClient');
  else {
    v.projectId = project.id;
    if (!client) v.clientId = project.clientId;
  }
}

/** `field` (employee code or id) as `<field>Id`; refused when unknown. */
export function employeeField(v: Row, field: string, errors: string[], context: HistoryContext) {
  if (!v[field]) return undefined;
  const employee = employeeOf(v[field], context);
  if (!employee) errors.push('migration.errors.unknownEmployee');
  else v[`${field}Id`] = employee.id;
  return employee;
}

/** A dated record cannot lie in the future. */
export function notFuture(v: Row, field: string, errors: string[], context: HistoryContext) {
  if (v[field] && context.today && v[field] > context.today) errors.push('migration.errors.futureDate');
}
