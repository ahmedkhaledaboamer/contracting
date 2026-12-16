import { checkOrgRow, type OrgImportContext } from '../hr/orgEngine';
import {
  accountByCode,
  checkLegacyRow,
  legacyFileErrors,
  legacyRowId,
  noLegacyContext,
  type LegacyAccount,
  type LegacyContext,
  type RowTools
} from './legacyRows';
import { checkRecordRow, isRecordEntity, knownRecordCodes, noRecordContext, recordRowId } from './recordRows';
import type { RecordContext } from './recordRows';
import { historySpecs } from './history';
import { checkPriceListRow, priceListRowId } from './priceListRows';
import { budgetRowId, checkBudgetRow, type BudgetImportContext } from '../accounting/budgets';
import type { CatalogProduct } from '../../types/domain';
import { isHistoryEntity, noHistoryContext, type HistoryContext } from './history/spec';
import { cities } from '../../config/cities';
import { excelSerialDate, parseCsv } from '../../lib/readSpreadsheet';
import { projectStatuses } from '../../types/operations';
import { vatTreatments } from '../../types/backoffice';
import {
  importTemplates,
  requiredImportFields,
  type ExistingImportRecord,
  type ImportDryRun,
  type ImportEntity,
  type ImportMapping,
  type ImportRowResult
} from './contracts';

const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
const compact = (value?: string) => normalized(value).replace(/[\s_-]/g, '');
const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

/** What the books and records hold already, for the kinds that link to them (projects, invoices, balances). */
export interface MigrationContext {
  clients: { id: string; code: string; names: string[] }[];
  projects: { id: string; code: string; clientId: string; contractCode?: string }[];
  invoiceNumbers: string[];
  accounts: LegacyAccount[];
  /** The accounting period of the date is closed. */
  isClosed: (date: string) => boolean;
  /** An opening journal entry already exists that this import would duplicate. */
  openingExists: (asOf: string) => boolean;
  /** For another chart, the registers behind its opening balances and project schedules (legacyRows). */
  legacy?: LegacyContext;
  /** For a department's own records (recordRows). */
  records?: RecordContext;
  /** For the history kinds (history/*.ts). */
  history?: HistoryContext;
  /** PRE-02: the catalog, for the price list (priceListRows.ts). */
  catalog?: CatalogProduct[];
  /** ACC-01: the chart, cost centres and lines on file, for the budget (accounting/budgets.ts). */
  budgets?: BudgetImportContext;
  /** ROL-02: the departments and the staff on file, for HR › Organisation (hr/orgEngine.ts). */
  org?: OrgImportContext;
}

const emptyContext: MigrationContext = {
  clients: [],
  projects: [],
  invoiceNumbers: [],
  accounts: [],
  isClosed: () => false,
  openingExists: () => false
};

/** A preview for someone who only adds records: what is on file already is refused instead of updated. */
export function addsOnlyPreview(dryRun: ImportDryRun): ImportDryRun {
  const rows = dryRun.rows.map((row): ImportRowResult =>
    row.action === 'update' ? { ...row, action: 'rejected', errors: ['migration.errors.exists'] } : row
  );
  return { ...dryRun, rows, toUpdate: 0, rejected: rows.filter((row) => row.action === 'rejected').length };
}

/** yyyy-mm-dd, dd/mm/yyyy (the UAE habit) or an Excel date serial, as yyyy-mm-dd; null when it is not a date. */
export function importDate(value: string): string | null {
  const text = value.trim();
  let iso: string | null;
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) iso = text;
  else if (dmy) iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  else iso = excelSerialDate(text);
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** An AED amount: digits with an optional decimal point; thousands separators and "AED" are ignored. */
export function importAmount(value: string): number | null {
  const text = value.replace(/,|AED|د\.إ/gi, '').trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  return round2(Number(text));
}

/** What an old system may call each kind of job, compacted (lower case, no spaces or punctuation). */
const PROJECT_TYPES: Record<string, string> = {
  construction: 'construction',
  building: 'construction',
  buildingconstruction: 'construction',
  newbuild: 'construction',
  fitout: 'fitout',
  renovation: 'fitout',
  fitoutrenovation: 'fitout',
  infrastructure: 'infrastructure',
  siteworks: 'infrastructure',
  infrastructuresiteworks: 'infrastructure'
};
const VAT_ALIASES: Record<string, string> = { zero: 'zeroRated', outofscope: 'outOfScope' };

function readRows(entity: ImportEntity, csv: string, mapping: ImportMapping) {
  const [headers = [], ...lines] = parseCsv(csv.trim());
  return lines.map((cells) => {
    const raw = Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? '']));
    return Object.fromEntries(
      importTemplates[entity].map((field) => {
        const column = mapping[field] ?? field;
        return [field, (raw[column] ?? '').trim()];
      })
    );
  });
}

/* ---------- customers, suppliers, inventory, employees: create or update by code, email or phone ---------- */

function masterRow(entity: ImportEntity, values: Record<string, string>, existing: ExistingImportRecord[]) {
  const errors: string[] = [];
  if (!values.code) errors.push('migration.errors.code');
  if (!values.name) errors.push('migration.errors.name');
  if (values.email && !/^\S+@\S+\.\S+$/.test(values.email)) errors.push('migration.errors.email');
  if (values.phone && !/^\+?[\d\s-]{7,}$/.test(values.phone)) errors.push('migration.errors.phone');
  if (entity === 'inventory' && !values.model) errors.push('migration.errors.model');
  const duplicate = existing.find(
    (item) =>
      (values.code && normalized(item.code) === normalized(values.code)) ||
      (values.email && normalized(item.email) === normalized(values.email)) ||
      (values.phone && normalized(item.phone) === normalized(values.phone))
  );
  const duplicateBy: ImportRowResult['duplicateBy'] = duplicate
    ? normalized(duplicate.code) === normalized(values.code)
      ? 'code'
      : normalized(duplicate.email) === normalized(values.email)
        ? 'email'
        : 'phone'
    : undefined;
  return { errors, duplicateBy, action: errors.length ? 'rejected' : duplicate ? 'update' : 'create' } as const;
}

/* ---------- projects, opening balances, invoices: create only; a known code or number is rejected ---------- */

function clientOf(value: string, context: MigrationContext) {
  const key = normalized(value);
  return context.clients.find((c) => normalized(c.code) === key || c.names.some((name) => normalized(name) === key));
}

function checkDate(values: Record<string, string>, field: string, errors: string[]) {
  if (!values[field]) return null;
  const iso = importDate(values[field]);
  if (iso) values[field] = iso;
  else errors.push('migration.errors.date');
  return iso;
}

function checkAmount(values: Record<string, string>, field: string, errors: string[], positive = false) {
  if (!values[field]) return null;
  const amount = importAmount(values[field]);
  if (amount === null || amount < 0 || (positive && amount === 0)) {
    errors.push('migration.errors.amount');
    return null;
  }
  values[field] = String(amount);
  return amount;
}

function checkCity(values: Record<string, string>, errors: string[]) {
  if (!values.city) return;
  const key = normalized(values.city);
  const city = cities.find(
    (c) => normalized(c.id) === key || normalized(c.name.en) === key || c.name.ar.trim() === values.city
  );
  if (city) values.city = city.id;
  else errors.push('migration.errors.city');
}

function projectRow(values: Record<string, string>, errors: string[], context: MigrationContext) {
  if (values.client) {
    const client = clientOf(values.client, context);
    if (client) values.clientId = client.id;
    else errors.push('migration.errors.unknownClient');
  }
  if (values.type) {
    const type = PROJECT_TYPES[compact(values.type)];
    if (type) values.type = type;
    else errors.push('migration.errors.projectType');
  }
  checkCity(values, errors);
  const start = checkDate(values, 'startDate', errors);
  const target = checkDate(values, 'targetDate', errors);
  if (start && target && target < start) errors.push('migration.errors.dateOrder');
  const value = checkAmount(values, 'contractValue', errors, true);
  const baseline = checkAmount(values, 'budgetBaseline', errors);
  if (value !== null && baseline !== null && baseline > value) errors.push('migration.errors.baselineAboveValue');
  if (values.status) {
    const status = projectStatuses.find((s) => compact(s) === compact(values.status));
    if (status) values.status = status;
    else errors.push('migration.errors.status');
  }
}

function invoiceRow(values: Record<string, string>, errors: string[], context: MigrationContext) {
  const client = values.client ? clientOf(values.client, context) : undefined;
  if (values.client && !client) errors.push('migration.errors.unknownClient');
  if (client) values.clientId = client.id;
  if (values.project) {
    const key = normalized(values.project);
    const project = context.projects.find((p) => normalized(p.code) === key || normalized(p.contractCode) === key);
    if (!project) errors.push('migration.errors.unknownProject');
    else if (client && project.clientId !== client.id) errors.push('migration.errors.projectClient');
    else values.projectId = project.id;
  }
  const issue = checkDate(values, 'issueDate', errors);
  const due = checkDate(values, 'dueDate', errors);
  if (issue && due && due < issue) errors.push('migration.errors.dateOrder');
  const amount = checkAmount(values, 'amount', errors, true);
  values.amountPaid ||= '0';
  const paid = checkAmount(values, 'amountPaid', errors);
  if (amount !== null && paid !== null && paid >= amount) errors.push('migration.errors.notOpen');
  if (values.vatTreatment) {
    const key = compact(values.vatTreatment);
    const treatment = vatTreatments.find((v) => compact(v) === key) ?? VAT_ALIASES[key];
    if (treatment) values.vatTreatment = treatment;
    else errors.push('migration.errors.vatTreatment');
  }
}

function openingRow(values: Record<string, string>, errors: string[], context: MigrationContext) {
  if (values.accountCode) {
    const account = accountByCode(context.accounts, values.accountCode);
    if (!account) errors.push('migration.errors.unknownAccount');
    else if (account.isHeader) errors.push('migration.errors.headerAccount');
    else if (!account.active) errors.push('migration.errors.inactiveAccount');
  }
  values.debit ||= '0';
  values.credit ||= '0';
  const debit = checkAmount(values, 'debit', errors);
  const credit = checkAmount(values, 'credit', errors);
  if (debit !== null && credit !== null && debit > 0 === credit > 0) errors.push('migration.errors.debitOrCredit');
  checkDate(values, 'asOfDate', errors);
}

const keyField: Partial<Record<ImportEntity, string>> = {
  projects: 'code',
  invoices: 'number',
  openingBalances: 'accountCode',
  installments: 'label',
  accounts: 'code',
  trialBalance: 'accountCode',
  bills: 'number',
  openStock: 'sku',
  fixedAssets: 'code',
  partners: 'code',
  campaigns: 'code',
  amcContracts: 'code',
  serviceTickets: 'code',
  vehicles: 'code',
  leaveBalances: 'employee',
  payrollHistory: 'employeeCode',
  catalogPrices: 'code',
  budgets: 'accountCode',
  departments: 'code',
  jobTitles: 'code'
};

/** File-level checks for opening balances: one date, balanced, nothing rejected, open period, not posted before. */
function openingFileErrors(rows: ImportRowResult[], context: MigrationContext) {
  const errors: string[] = [];
  const accepted = rows.filter((row) => row.action !== 'rejected');
  const debit = round2(accepted.reduce((sum, row) => sum + Number(row.values.debit), 0));
  const credit = round2(accepted.reduce((sum, row) => sum + Number(row.values.credit), 0));
  const dates = new Set(accepted.map((row) => row.values.asOfDate));
  if (rows.some((row) => row.action === 'rejected')) errors.push('migration.errors.openingHasRejects');
  if (accepted.length < 2) errors.push('migration.errors.openingTooFew');
  if (Math.abs(debit - credit) > 0.005) errors.push('migration.errors.unbalanced');
  if (dates.size > 1) errors.push('migration.errors.asOfMixed');
  const [asOf] = [...dates];
  if (dates.size === 1 && context.isClosed(asOf)) errors.push('migration.errors.periodClosed');
  if (dates.size === 1 && context.openingExists(asOf)) errors.push('migration.errors.openingExists');
  return { errors, totals: { debit, credit } };
}

/**
 * The preview of an import: every row with its action (create, update or rejected) and reasons, without changing
 * anything. Master data (customers, suppliers, inventory, employees) updates a record found by code, email or
 * phone. Projects, invoices and opening balances only create: a code or number that exists, or repeats in the file,
 * is rejected so a re-run never doubles them.
 */
export function dryRunLegacyImport(
  entity: ImportEntity,
  csv: string,
  mapping: ImportMapping,
  existing: ExistingImportRecord[],
  context: MigrationContext = emptyContext
): ImportDryRun {
  const legacy = context.legacy ?? noLegacyContext;
  const records = context.records ?? noRecordContext;
  const history = context.history ?? noHistoryContext;
  const spec = isHistoryEntity(entity) ? historySpecs[entity] : undefined;
  const seen = new Set<string>();
  const key = spec?.key ?? keyField[entity];
  const known = new Set(
    (entity === 'projects'
      ? context.projects.map((p) => p.code)
      : entity === 'invoices'
        ? context.invoiceNumbers
        : entity === 'accounts'
          ? legacy.accounts.flatMap((a) => [a.code, ...(a.legacyCodes ?? [])])
          : entity === 'fixedAssets'
            ? legacy.assetCodes
            : isRecordEntity(entity)
              ? knownRecordCodes(entity, records)
              : isHistoryEntity(entity)
                ? (history.known[entity] ?? [])
                : entity === 'budgets'
                  ? (context.budgets?.known ?? [])
                  : entity === 'departments' || entity === 'jobTitles'
                    ? (context.org?.known?.[entity] ?? [])
                    : []
    ).map(normalized)
  );
  const all = readRows(entity, csv, mapping);
  // Checked against the rows as they came: checking one rewrites its dates and amounts.
  const raw = all.map((values) => ({ ...values }));
  const tools: RowTools = {
    date: checkDate,
    amount: checkAmount,
    opening: (values, errors) => openingRow(values, errors, context),
    readDate: importDate,
    city: checkCity
  };
  const rows = all.map((values, index): ImportRowResult => {
    const row = index + 2;
    if (!key) return { row, values, ...masterRow(entity, values, existing) };
    const errors = requiredImportFields[entity]
      .filter((field) => !values[field])
      .map((field) => `migration.missing.${field}`);
    if (entity === 'projects') projectRow(values, errors, context);
    else if (entity === 'invoices') invoiceRow(values, errors, context);
    else if (entity === 'openingBalances') openingRow(values, errors, context);
    else if (entity === 'catalogPrices') checkPriceListRow(values, errors, context.catalog ?? [], tools);
    else if (entity === 'budgets')
      checkBudgetRow(values, errors, context.budgets ?? { accounts: [], centres: [], known: [] }, checkAmount);
    else if (entity === 'departments' || entity === 'jobTitles')
      checkOrgRow(
        entity,
        values,
        errors,
        context.org ?? { departments: [], employees: [] },
        raw.slice(0, index).map((r) => r.code ?? '')
      );
    else if (isRecordEntity(entity)) checkRecordRow(entity, values, errors, raw, records, tools);
    else if (spec) spec.check(values, errors, raw, history, tools);
    else checkLegacyRow(entity, values, errors, raw, legacy, tools);
    let duplicateBy: ImportRowResult['duplicateBy'];
    const id =
      (entity === 'catalogPrices' ? priceListRowId(values) : undefined) ??
      (entity === 'budgets' ? budgetRowId(values) : undefined) ??
      spec?.rowId?.(values) ??
      legacyRowId(entity, values) ??
      recordRowId(entity, values) ??
      normalized(values[key]);
    if (id && known.has(id)) {
      errors.push('migration.errors.exists');
      duplicateBy = 'code';
    } else if (id && seen.has(id)) {
      errors.push('migration.errors.duplicateInFile');
      duplicateBy = 'code';
    }
    if (id) seen.add(id);
    const action = errors.length
      ? 'rejected'
      : entity === 'trialBalance'
        ? 'matched'
        : entity === 'leaveBalances' || (entity === 'catalogPrices' && values.materialId)
          ? 'update'
          : 'create';
    return { row, values, errors: [...new Set(errors)], duplicateBy, action };
  });
  const result: ImportDryRun = {
    entity,
    rows,
    toCreate: rows.filter((row) => row.action === 'create').length,
    toUpdate: rows.filter((row) => row.action === 'update').length,
    rejected: rows.filter((row) => row.action === 'rejected').length
  };
  if (entity !== 'openingBalances') {
    const problems = legacyFileErrors(entity, rows, legacy);
    return problems.length ? { ...result, fileErrors: problems } : result;
  }
  const { errors, totals } = openingFileErrors(rows, context);
  return { ...result, fileErrors: errors, totals };
}
