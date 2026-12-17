import { vatTreatments } from '../../types/backoffice';
import { accountTypes, type AccountType } from '../../types/accounting';
import { fixedAssetCategories } from '../../types/fixedAssets';
import type { ImportEntity, ImportRowResult } from './contracts';

/*
 * ACC-EXT-02 / GEN-03: the import kinds that bring in another set of books (the backend's LegacyRows). A chart of
 * accounts: each code becomes an account, or stands for one already here ("map to"). Its trial balance, compared with
 * the ledger and never applied. The open registers behind the opening balances (supplier bills, stock counted, fixed
 * assets) and the payment schedule of migrated projects: these post nothing, their amounts are in the opening balances.
 */

type Row = Record<string, string>;

export interface LegacyAccount {
  code: string;
  isHeader: boolean;
  active: boolean;
  type?: AccountType;
  /** Codes of another chart that stand for this account. */
  legacyCodes?: string[];
}

/** What the records hold already, for these kinds. */
export interface LegacyContext {
  accounts: LegacyAccount[];
  suppliers: { id: string; code: string; names: string[] }[];
  /** Supplier id and invoice number of every bill. */
  bills: { supplierId: string; number: string }[];
  /** `stores`: the warehouses that have, or ever had, the item. */
  items: { id: string; sku: string; serialized: boolean; stores: string[] }[];
  warehouses: { id: string; names: string[] }[];
  assetCodes: string[];
  projectByCode: (value: string) => { id: string; openSchedule: boolean } | undefined;
  /** Each account's balance in the ledger on a date, debit positive, by code. */
  balances: (asOf: string) => Map<string, number>;
}

export const noLegacyContext: LegacyContext = {
  accounts: [],
  suppliers: [],
  bills: [],
  items: [],
  warehouses: [],
  assetCodes: [],
  projectByCode: () => undefined,
  balances: () => new Map()
};

/** The checks shared with the other kinds. */
export interface RowTools {
  date: (values: Row, field: string, errors: string[]) => string | null;
  amount: (values: Row, field: string, errors: string[], positive?: boolean) => number | null;
  opening: (values: Row, errors: string[]) => void;
  readDate: (value: string) => string | null;
  /** A UAE city by id, English or Arabic name. */
  city: (values: Row, errors: string[]) => void;
}

const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
const compact = (value?: string) => normalized(value).replace(/[\s_-]/g, '');
const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const isYes = (value: string) => ['yes', 'y', 'true', '1', 'x', 'نعم'].includes(normalized(value));
const bare = (percent: string) => percent.replace(/[%\s]+$/, '');

/** The account with this code, or the one a code of another chart was mapped to. */
export const accountByCode = <T extends { code: string; legacyCodes?: string[] }>(list: readonly T[], code: string) =>
  list.find((a) => a.code === code) ?? list.find((a) => a.legacyCodes?.includes(code));

function accountRow(v: Row, errors: string[], all: Row[], context: LegacyContext) {
  if (v.mapTo) {
    const target = context.accounts.find((a) => a.code === v.mapTo);
    if (!target) errors.push('migration.errors.unknownAccount');
    else if (target.isHeader) errors.push('migration.errors.headerAccount');
    return;
  }
  (['name', 'type'] as const).forEach((field) => {
    if (!v[field]) errors.push(`migration.missing.${field}`);
  });
  if (v.code && !/^\d{2,12}$/.test(v.code)) errors.push('acct.err.code');
  v.type = normalized(v.type);
  if (v.type && !accountTypes.some((t) => t === v.type)) errors.push('migration.errors.accountType');
  v.heading = isYes(v.heading) ? 'yes' : '';
  if (!v.parent) return;
  const known = context.accounts.find((a) => a.code === v.parent);
  const row = all.find((r) => r.code === v.parent && r.code !== v.code && !r.mapTo);
  const parent = known
    ? { header: known.isHeader, type: known.type as string }
    : row && { header: isYes(row.heading), type: normalized(row.type) };
  if (!parent?.header || parent.type !== v.type) errors.push('acct.err.parentType');
}

/** What a trial balance file says of one account here: its mapped codes together. */
function fileBalance(all: Row[], code: string, asOf: string, context: LegacyContext, tools: RowTools) {
  const number = (x: string) => Number(x.replace(/,|AED|د\.إ|\s/gi, '')) || 0;
  return round2(
    all
      .filter(
        (r) => accountByCode(context.accounts, r.accountCode)?.code === code && tools.readDate(r.asOfDate) === asOf
      )
      .reduce((sum, r) => sum + number(r.debit) - number(r.credit), 0)
  );
}

function balanceRow(v: Row, errors: string[], all: Row[], context: LegacyContext, tools: RowTools) {
  const found: string[] = [];
  tools.opening(v, found);
  // An account at zero is a line of a trial balance, though not of an opening entry; an inactive one still has a balance.
  const zero = Number(v.debit) === 0 && Number(v.credit) === 0;
  errors.push(
    ...found.filter(
      (e) => e !== 'migration.errors.inactiveAccount' && !(zero && e === 'migration.errors.debitOrCredit')
    )
  );
  const account = accountByCode(context.accounts, v.accountCode);
  if (errors.length || !account) return;
  const ledger = context.balances(v.asOfDate).get(account.code) ?? 0;
  v.ledger = String(ledger);
  if (Math.abs(fileBalance(all, account.code, v.asOfDate, context, tools) - ledger) > 0.005)
    errors.push('migration.errors.tbDiffers');
}

function billRow(v: Row, errors: string[], context: LegacyContext, tools: RowTools) {
  const key = normalized(v.supplier);
  const supplier = key
    ? context.suppliers.find((s) => normalized(s.code) === key || s.names.some((n) => normalized(n) === key))
    : undefined;
  if (key && !supplier) errors.push('migration.errors.unknownSupplier');
  if (supplier) {
    v.supplierId = supplier.id;
    if (
      v.number &&
      context.bills.some((b) => b.supplierId === supplier.id && normalized(b.number) === normalized(v.number))
    )
      errors.push('migration.errors.exists');
  }
  if (v.project) {
    const project = context.projectByCode(v.project);
    if (project) v.projectId = project.id;
    else errors.push('migration.errors.unknownProject');
  }
  const issue = tools.date(v, 'issueDate', errors);
  const due = tools.date(v, 'dueDate', errors);
  if (issue && due && due < issue) errors.push('migration.errors.dateOrder');
  const amount = tools.amount(v, 'amount', errors, true);
  v.amountPaid ||= '0';
  const paid = tools.amount(v, 'amountPaid', errors);
  if (amount !== null && paid !== null && paid >= amount) errors.push('migration.errors.notOpen');
  if (v.vatTreatment) {
    const vat = compact(v.vatTreatment);
    const treatment = vat === 'zero' ? 'zeroRated' : vatTreatments.find((t) => compact(t) === vat);
    if (treatment) v.vatTreatment = treatment;
    else errors.push('migration.errors.vatTreatment');
  }
}

function stockRow(v: Row, errors: string[], context: LegacyContext, tools: RowTools) {
  const item = v.sku ? context.items.find((i) => normalized(i.sku) === normalized(v.sku)) : undefined;
  if (v.sku && !item) errors.push('migration.errors.unknownItem');
  // Its units are received one by one, by serial number.
  else if (item?.serialized) errors.push('migration.errors.serializedItem');
  const key = normalized(v.warehouse);
  const warehouse = key
    ? context.warehouses.find((w) => normalized(w.id) === key || w.names.some((n) => normalized(n) === key))
    : undefined;
  if (key && !warehouse) errors.push('migration.errors.unknownWarehouse');
  if (v.quantity && !(/^\d{1,9}$/.test(v.quantity) && Number(v.quantity) > 0)) errors.push('migration.errors.quantity');
  tools.amount(v, 'unitCost', errors);
  if (!item || !warehouse) return;
  Object.assign(v, { itemId: item.id, warehouseId: warehouse.id });
  // A store that has the item, or ever had, is corrected by a stock count instead.
  if (item.stores.includes(warehouse.id)) errors.push('migration.errors.exists');
}

function assetRow(v: Row, errors: string[], tools: RowTools) {
  if (v.category) {
    const category = fixedAssetCategories.find((c) => compact(c) === compact(v.category));
    if (category) v.category = category;
    else errors.push('migration.errors.assetCategory');
  }
  const cost = tools.amount(v, 'cost', errors, true);
  v.residualValue ||= '0';
  v.accumulated ||= '0';
  const residual = tools.amount(v, 'residualValue', errors);
  const accumulated = tools.amount(v, 'accumulated', errors);
  if (cost !== null && residual !== null && accumulated !== null && residual + accumulated - cost > 0.004)
    errors.push('migration.errors.accumulatedAboveCost');
  if (v.usefulLifeMonths && !(/^\d{1,3}$/.test(v.usefulLifeMonths) && Number(v.usefulLifeMonths) > 0))
    errors.push('migration.errors.quantity');
  tools.date(v, 'startDate', errors);
}

function installmentRow(v: Row, errors: string[], all: Row[], context: LegacyContext, tools: RowTools) {
  if (v.project) {
    const project = context.projectByCode(v.project);
    if (!project) errors.push('migration.errors.unknownProject');
    else if (!project.openSchedule) errors.push('migration.errors.scheduleExists');
    else v.projectId = project.id;
    const total = all
      .filter((r) => normalized(r.project) === normalized(v.project))
      .reduce((sum, r) => sum + (Number(bare(r.percent)) || 0), 0);
    if (Math.abs(total - 100) > 0.001) errors.push('migration.errors.percentTotal');
  }
  v.percent = bare(v.percent);
  tools.amount(v, 'percent', errors, true);
}

export function checkLegacyRow(
  entity: ImportEntity,
  v: Row,
  errors: string[],
  all: Row[],
  context: LegacyContext,
  tools: RowTools
) {
  if (entity === 'accounts') accountRow(v, errors, all, context);
  else if (entity === 'trialBalance') balanceRow(v, errors, all, context, tools);
  else if (entity === 'bills') billRow(v, errors, context, tools);
  else if (entity === 'openStock') stockRow(v, errors, context, tools);
  else if (entity === 'fixedAssets') assetRow(v, errors, tools);
  else if (entity === 'installments') installmentRow(v, errors, all, context, tools);
}

/** What tells one row from another, for the kinds that need more than their key column. */
export function legacyRowId(entity: ImportEntity, v: Row): string | null {
  if (entity === 'bills') return `${normalized(v.number)}|${v.supplierId ?? ''}`;
  if (entity === 'openStock') return `${normalized(v.sku)}|${v.warehouseId ?? ''}`;
  if (entity === 'installments') return `${normalized(v.project)}|${normalized(v.label)}`;
  return null;
}

/** Problems with the whole file. */
export function legacyFileErrors(entity: ImportEntity, rows: ImportRowResult[], context: LegacyContext): string[] {
  // A chart or a schedule comes in whole.
  if (entity === 'accounts' || entity === 'installments')
    return rows.some((r) => r.action === 'rejected') ? ['migration.errors.wholeFile'] : [];
  if (entity !== 'trialBalance') return [];
  const dates = [...new Set(rows.map((r) => r.values.asOfDate))];
  if (dates.length !== 1) return ['migration.errors.asOfMixed'];
  const errors: string[] = [];
  const sum = (field: string) => rows.reduce((total, r) => total + (Number(r.values[field]) || 0), 0);
  if (Math.abs(sum('debit') - sum('credit')) > 0.005) errors.push('migration.errors.unbalanced');
  const inFile = new Set(rows.map((r) => accountByCode(context.accounts, r.values.accountCode)?.code));
  if ([...context.balances(dates[0])].some(([code, value]) => Math.abs(value) > 0.005 && !inFile.has(code)))
    errors.push('migration.errors.tbMissing');
  return errors;
}
