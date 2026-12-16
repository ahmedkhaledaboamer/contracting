import { systems } from '../../config/systems';
import type { ImportEntity } from './contracts';
import type { RowTools } from './legacyRows';

/*
 * The records a department brings from its old system through its table's Import button (the backend's RecordRows):
 * contractors and consultants, campaigns, maintenance contracts, closed service tickets, vehicles, leave balances and
 * past payslips (payroll history). Each is marked as imported and audited; none posts to the ledger or raises an
 * invoice: what was billed or paid in the old system comes in through the opening balances.
 */

type Row = Record<string, string>;

export const recordEntities = [
  'partners',
  'campaigns',
  'amcContracts',
  'serviceTickets',
  'vehicles',
  'leaveBalances',
  'payrollHistory'
] as const satisfies readonly ImportEntity[];
export type RecordEntity = (typeof recordEntities)[number];
export const isRecordEntity = (entity: ImportEntity): entity is RecordEntity =>
  (recordEntities as readonly string[]).includes(entity);

/** What the records hold already, for these kinds. */
export interface RecordContext {
  /** Who imports: a row about oneself is refused. */
  actorId?: string;
  /** Today in Dubai (yyyy-mm-dd). */
  today: string;
  partnerCodes: string[];
  campaignIds: string[];
  amcCodes: string[];
  ticketCodes: string[];
  /** Company and fixed asset codes, which share one numbering. */
  assetCodes: string[];
  serials: string[];
  plates: string[];
  clients: { id: string; code: string; names: string[] }[];
  projects: { id: string; code: string; clientId: string; contractCode?: string }[];
  /** Projects that have a maintenance contract. */
  amcProjectIds: string[];
  /** `profile`: has an HR profile, where leave balances are kept. */
  employees: { id: string; code: string; profile: boolean }[];
  /** `days`: null for a type without a yearly allowance (unpaid). */
  leaveTypes: { id: string; names: string[]; days: number | null }[];
  priorities: string[];
  defaultPriority: string;
  /** Payslips imported already, as `employeeId|yyyy-mm`. */
  payslipKeys: string[];
  /**
   * The first month payroll runs here: the earliest run not cancelled, never later than the current month. Imported
   * history stays before it, so no month is paid twice.
   */
  firstRunMonth: string;
}

/** Payment methods of a past payslip. */
export const payslipMethods = ['bank', 'cash', 'wps'] as const;

export const noRecordContext: RecordContext = {
  today: '',
  partnerCodes: [],
  campaignIds: [],
  amcCodes: [],
  ticketCodes: [],
  assetCodes: [],
  serials: [],
  plates: [],
  clients: [],
  projects: [],
  amcProjectIds: [],
  employees: [],
  leaveTypes: [],
  priorities: ['low', 'medium', 'high', 'critical'],
  defaultPriority: 'medium',
  payslipKeys: [],
  firstRunMonth: '9999-12'
};

const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
const compact = (value?: string) => normalized(value).replace(/[\s_-]/g, '');
const isYes = (value: string) => ['yes', 'y', 'true', '1', 'x', 'نعم'].includes(normalized(value));
const campaignStatuses = ['planned', 'active', 'paused', 'completed'];

/** Codes already on file. */
export function knownRecordCodes(entity: RecordEntity, context: RecordContext): string[] {
  if (entity === 'partners') return context.partnerCodes;
  if (entity === 'campaigns') return context.campaignIds;
  if (entity === 'amcContracts') return context.amcCodes;
  if (entity === 'serviceTickets') return context.ticketCodes;
  if (entity === 'vehicles') return context.assetCodes;
  if (entity === 'payrollHistory') return context.payslipKeys;
  return [];
}

/** What tells one row from another when the key column is not enough. */
export const recordRowId = (entity: ImportEntity, v: Row): string | null =>
  entity === 'leaveBalances'
    ? `${normalized(v.employee)}|${normalized(v.leaveType)}`
    : entity === 'payrollHistory'
      ? // One payslip per employee and month, however the employee is written.
        `${normalized(v.employeeId ?? v.employeeCode)}|${normalized(v.month)}`
      : null;

/** One of the list, matched without case, spaces or dashes; the default when empty. */
function oneOf(v: Row, field: string, values: string[], fallback: string | undefined, error: string, errors: string[]) {
  if (!v[field]) {
    v[field] = fallback ?? '';
    return;
  }
  const found = values.find((x) => x.toLowerCase() === compact(v[field]));
  if (found) v[field] = found;
  else errors.push(error);
}

/** Systems separated by ";" or ","; null when one is not a system. */
function systemsOf(value: string): string[] | null {
  const out: string[] = [];
  for (const part of value
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    const id = systems.find((s) => s.id.toLowerCase() === compact(part))?.id;
    if (!id) return null;
    out.push(id);
  }
  return [...new Set(out)];
}

function whole(v: Row, field: string, errors: string[], error: string, min = 0, max?: number) {
  if (!v[field]) return null;
  const text = v[field].replace(/,/g, '');
  const n = Number(text);
  if (!/^\d{1,12}$/.test(text) || n < min || (max !== undefined && n > max)) {
    errors.push(error);
    return null;
  }
  v[field] = String(n);
  return n;
}

const clientOf = (value: string, context: RecordContext) =>
  context.clients.find(
    (c) => normalized(c.code) === normalized(value) || c.names.some((n) => normalized(n) === normalized(value))
  );

const employeeOf = (value: string, context: RecordContext) =>
  context.employees.find((e) => normalized(e.code) === normalized(value) || normalized(e.id) === normalized(value));

/** Client by code or name, and the project (if given) that is that client's. */
function clientAndProject(v: Row, errors: string[], context: RecordContext) {
  const client = v.client ? clientOf(v.client, context) : undefined;
  if (v.client && !client) errors.push('migration.errors.unknownClient');
  if (client) v.clientId = client.id;
  if (!v.project) return;
  const key = normalized(v.project);
  const project = context.projects.find((p) => normalized(p.code) === key || normalized(p.contractCode) === key);
  if (!project) errors.push('migration.errors.unknownProject');
  else if (client && project.clientId !== client.id) errors.push('migration.errors.projectClient');
  else v.projectId = project.id;
}

function partnerRow(v: Row, errors: string[], tools: RowTools) {
  oneOf(v, 'partnerType', ['contractor', 'consultant'], undefined, 'migration.errors.partnerType', errors);
  oneOf(v, 'status', ['active', 'inactive'], 'active', 'migration.errors.partnerStatus', errors);
  if (v.phone && !/^\+?[\d\s-]{7,}$/.test(v.phone)) errors.push('migration.errors.phone');
  tools.city(v, errors);
  const specialty = systemsOf(v.specialty);
  if (specialty === null) errors.push('migration.errors.system');
  else v.specialty = specialty.join(';');
}

function campaignRow(v: Row, errors: string[], context: RecordContext, tools: RowTools) {
  const start = tools.date(v, 'startDate', errors);
  const end = tools.date(v, 'endDate', errors);
  if (start && end && end < start) errors.push('migration.errors.dateOrder');
  const budget = tools.amount(v, 'budget', errors);
  v.spent ||= '0';
  const spent = tools.amount(v, 'spent', errors);
  if (budget !== null && spent !== null && spent > budget) errors.push('migration.errors.spentAboveBudget');
  (['impressions', 'clicks'] as const).forEach((field) => {
    v[field] ||= '0';
    whole(v, field, errors, 'migration.errors.count');
  });
  // Without a status: by its dates.
  const byDates =
    start && end ? (end < context.today ? 'completed' : start > context.today ? 'planned' : 'active') : undefined;
  oneOf(v, 'status', campaignStatuses, byDates, 'migration.errors.campaignStatus', errors);
}

function amcRow(v: Row, errors: string[], all: Row[], context: RecordContext, tools: RowTools) {
  clientAndProject(v, errors, context);
  if (v.projectId) {
    if (context.amcProjectIds.includes(v.projectId)) errors.push('migration.errors.amcExists');
    if (all.filter((r) => normalized(r.project) === normalized(v.project)).length > 1)
      errors.push('migration.errors.duplicateInFile');
  }
  if (!v.project && v.siteAddress.trim().length < 3) errors.push('migration.missing.siteAddress');
  const coverage = systemsOf(v.coverage);
  if (coverage === null) errors.push('migration.errors.system');
  else if (coverage.length === 0 && !v.project) errors.push('migration.missing.coverage');
  else v.coverage = coverage.join(';');
  const start = tools.date(v, 'startDate', errors);
  const end = tools.date(v, 'endDate', errors);
  if (start && end && end < start) errors.push('migration.errors.dateOrder');
  tools.amount(v, 'value', errors);
  whole(v, 'visitsPerYear', errors, 'migration.errors.visits', 1, 52);
  if (v.responseHours && !(/^\d+(\.\d+)?$/.test(v.responseHours) && Number(v.responseHours) > 0))
    errors.push('migration.errors.responseHours');
  v.partsIncluded = isYes(v.partsIncluded) ? 'yes' : '';
}

function ticketRow(v: Row, errors: string[], context: RecordContext, tools: RowTools) {
  clientAndProject(v, errors, context);
  oneOf(v, 'ticketKind', ['ticket', 'complaint', 'request'], 'ticket', 'migration.errors.ticketKind', errors);
  oneOf(v, 'priority', context.priorities, context.defaultPriority, 'migration.errors.priority', errors);
  if (v.system) {
    const system = systemsOf(v.system);
    if (system?.length === 1) v.system = system[0];
    else errors.push('migration.errors.system');
  }
  const opened = tools.date(v, 'openedAt', errors);
  const resolved = tools.date(v, 'resolvedAt', errors);
  if (opened && resolved && resolved < opened) errors.push('migration.errors.dateOrder');
  if (resolved && resolved > context.today) errors.push('migration.errors.futureDate');
  if (v.technician) {
    const tech = employeeOf(v.technician, context);
    if (tech) v.techId = tech.id;
    else errors.push('migration.errors.unknownEmployee');
  }
  whole(v, 'csat', errors, 'migration.errors.csat', 1, 5);
}

function vehicleRow(v: Row, errors: string[], all: Row[], context: RecordContext, tools: RowTools) {
  const s = normalized(v.serial);
  if (
    s &&
    (context.serials.some((x) => normalized(x) === s) || all.filter((r) => normalized(r.serial) === s).length > 1)
  )
    errors.push('migration.errors.serialTaken');
  const p = normalized(v.plate);
  if (p && (context.plates.some((x) => normalized(x) === p) || all.filter((r) => normalized(r.plate) === p).length > 1))
    errors.push('migration.errors.plateTaken');
  (['licenceExpiry', 'insuranceExpiry', 'purchaseDate'] as const).forEach((field) => tools.date(v, field, errors));
  v.mileage ||= '0';
  whole(v, 'mileage', errors, 'migration.errors.count');
}

function leaveRow(v: Row, errors: string[], context: RecordContext, tools: RowTools) {
  if (v.employee) {
    const employee = employeeOf(v.employee, context);
    if (!employee?.profile) errors.push('migration.errors.unknownEmployee');
    else if (employee.id === context.actorId) errors.push('migration.errors.ownRecord');
    else v.employeeId = employee.id;
  }
  if (v.leaveType) {
    const type = context.leaveTypes.find(
      (t) => compact(t.id) === compact(v.leaveType) || t.names.some((n) => normalized(n) === normalized(v.leaveType))
    );
    // A type without a yearly allowance (unpaid) keeps no balance.
    if (type && type.days !== null) v.leaveType = type.id;
    else errors.push('migration.errors.leaveType');
  }
  tools.amount(v, 'days', errors);
}

/** yyyy-mm, yyyy/mm, mm/yyyy or any import date, as yyyy-mm; null when it is not a month. */
export function importMonth(value: string, readDate: (value: string) => string | null): string | null {
  const text = value.trim();
  let y: number;
  let m: number;
  const ym = /^(\d{4})[-/.](\d{1,2})$/.exec(text);
  const my = /^(\d{1,2})[-/.](\d{4})$/.exec(text);
  const iso = ym || my ? null : readDate(text);
  if (ym) [y, m] = [Number(ym[1]), Number(ym[2])];
  else if (my) [y, m] = [Number(my[2]), Number(my[1])];
  else if (iso) [y, m] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))];
  else return null;
  return m >= 1 && m <= 12 && y >= 1990 ? `${y}-${String(m).padStart(2, '0')}` : null;
}

function payslipRow(v: Row, errors: string[], context: RecordContext, tools: RowTools) {
  if (v.employeeCode) {
    const employee = employeeOf(v.employeeCode, context);
    if (!employee) errors.push('migration.errors.unknownEmployee');
    else if (employee.id === context.actorId) errors.push('migration.errors.ownRecord');
    else v.employeeId = employee.id;
  }
  let month: string | null = null;
  if (v.month) {
    month = importMonth(v.month, tools.readDate);
    if (!month) errors.push('migration.errors.month');
    else {
      v.month = month;
      if (month >= context.firstRunMonth) errors.push('migration.errors.payrollOverlap');
    }
  }
  (['allowances', 'overtime', 'deductions'] as const).forEach((field) => {
    v[field] ||= '0';
  });
  const amounts = (['basic', 'allowances', 'overtime', 'deductions', 'net'] as const).map((field) =>
    tools.amount(v, field, errors)
  );
  if (amounts.every((a) => a !== null)) {
    const [basic, allowances, overtime, deductions, net] = amounts as number[];
    // Counted in fils: a difference of up to 0.01 is rounding in the old system.
    if (Math.abs(Math.round((basic + allowances + overtime - deductions - net) * 100)) > 1)
      errors.push('migration.errors.netMismatch');
  }
  const paid = tools.date(v, 'paidDate', errors);
  if (paid && paid > context.today) errors.push('migration.errors.futureDate');
  else if (paid && month && paid < `${month}-01`) errors.push('migration.errors.paidBeforeMonth');
  oneOf(v, 'paymentMethod', [...payslipMethods], undefined, 'migration.errors.paymentMethod', errors);
  if (v.reference.length > 120) errors.push('migration.errors.reference');
}

export function checkRecordRow(
  entity: RecordEntity,
  v: Row,
  errors: string[],
  all: Row[],
  context: RecordContext,
  tools: RowTools
) {
  if (entity === 'partners') partnerRow(v, errors, tools);
  else if (entity === 'campaigns') campaignRow(v, errors, context, tools);
  else if (entity === 'amcContracts') amcRow(v, errors, all, context, tools);
  else if (entity === 'serviceTickets') ticketRow(v, errors, context, tools);
  else if (entity === 'vehicles') vehicleRow(v, errors, all, context, tools);
  else if (entity === 'payrollHistory') payslipRow(v, errors, context, tools);
  else leaveRow(v, errors, context, tools);
}
