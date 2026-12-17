import { systems } from '../../../config/systems';
import type { RowTools } from '../legacyRows';
import { paymentMethods } from '../../../types/backoffice';
import {
  clientOf,
  employeeField,
  normalized,
  notFuture,
  oneOf,
  projectOf,
  supplierOf,
  type HistoryContext,
  type HistorySpec,
  type Row
} from './spec';

/*
 * Finance, procurement and service history (the backend's Migration/Services/History/FinanceHistory.php):
 * - receipts: what customers paid in the old system, for reference. An imported receipt is status `imported`: it posts
 *   nothing, is not cash, not an advance and never changes an invoice. It is linked to an imported invoice (whose
 *   amountPaid already carries it; the receipts of an invoice may not add up to more) or to a client only.
 * - purchaseOrders: one row per line, lines of one order share its number and header. Imported as approved (outside the
 *   approval flow); a closed order is delivered, an open one waits for the rest through the normal goods receipt.
 *   Nothing posts and no stock moves on import; supplier ratings, delays and procurement KPIs skip them.
 * - pettyCash: past claims, status `imported`: no ledger, not in the petty-cash balance or costs.
 * - preventiveVisits: visits done under a maintenance contract, kept as its history; no visit is scheduled from them.
 * - warranties: installed equipment (pumps, AC units, panels…) with the warranty dates of the old system, which the
 *   project's handover does not rewrite.
 */

type FinanceHistoryEntity = 'receipts' | 'purchaseOrders' | 'pettyCash' | 'preventiveVisits' | 'warranties';

/** What this group reads besides the shared lookups (mocks/historyImport/finance.ts builds it). */
export interface FinanceHistoryContext {
  invoices: { id: string; number: string; clientId: string; paid: number; migrated: boolean }[];
  /** Imported receipts already on file, per invoice id. */
  receiptsByInvoice: Record<string, number>;
  poCodes: string[];
  items: { id: string; sku: string; system: string }[];
  amcs: { id: string; code: string; clientId: string }[];
}

const noFinance: FinanceHistoryContext = { invoices: [], receiptsByInvoice: {}, poCodes: [], items: [], amcs: [] };
const financeOf = (context: HistoryContext) => (context.finance as FinanceHistoryContext | undefined) ?? noFinance;
const number = (value: string) => Number(value.replace(/,|AED|د\.إ|\s/gi, '')) || 0;

function maxLength(v: Row, field: string, max: number, errors: string[]) {
  if ((v[field] ?? '').length > max) errors.push('migration.errors.codeTooLong');
}

function whole(v: Row, field: string, errors: string[], min: number) {
  if (!v[field]) return null;
  const text = v[field].replace(/,/g, '');
  if (!/^\d{1,9}$/.test(text) || Number(text) < min) {
    errors.push('migration.errors.quantity');
    return null;
  }
  v[field] = String(Number(text));
  return Number(text);
}

function receiptRow(v: Row, errors: string[], all: Row[], context: HistoryContext, tools: RowTools) {
  const finance = financeOf(context);
  maxLength(v, 'number', 24, errors);
  if (!v.client && !v.invoice) errors.push('migration.missing.client');
  const client = v.client ? clientOf(v.client, context) : undefined;
  if (v.client && !client) errors.push('migration.errors.unknownClient');
  if (client) v.clientId = client.id;
  if (v.invoice) {
    const invoice = finance.invoices.find((i) => normalized(i.number) === normalized(v.invoice));
    if (!invoice) errors.push('migration.errors.unknownInvoice');
    else if (!invoice.migrated) errors.push('migration.errors.invoiceNotImported');
    else if (client && invoice.clientId !== client.id) errors.push('migration.errors.invoiceClient');
    else {
      v.invoiceId = invoice.id;
      v.clientId = invoice.clientId;
      // The invoice's amount paid already counts these receipts: together they may not add up to more.
      const inFile = all
        .filter((r) => normalized(r.invoice) === normalized(v.invoice))
        .reduce((sum, r) => sum + number(r.amount ?? ''), 0);
      if ((finance.receiptsByInvoice[invoice.id] ?? 0) + inFile > invoice.paid + 0.005)
        errors.push('migration.errors.receiptsAbovePaid');
    }
  }
  tools.date(v, 'date', errors);
  notFuture(v, 'date', errors, context);
  tools.amount(v, 'amount', errors, true);
  oneOf(v, 'method', paymentMethods, undefined, 'migration.errors.receiptMethod', errors);
  if ((v.reference ?? '').length > 120) errors.push('migration.errors.reference');
}

const PO_HEADER = ['supplier', 'project', 'orderDate', 'eta', 'status'] as const;

function purchaseOrderRow(v: Row, errors: string[], all: Row[], context: HistoryContext, tools: RowTools) {
  const finance = financeOf(context);
  maxLength(v, 'number', 24, errors);
  if (finance.poCodes.some((code) => normalized(code) === normalized(v.number))) errors.push('migration.errors.exists');
  // The lines of one order repeat its header.
  const header = (r: Row) => PO_HEADER.map((field) => normalized(r[field])).join('|');
  if (all.some((r) => normalized(r.number) === normalized(v.number) && header(r) !== header(v)))
    errors.push('migration.errors.poHeaderMismatch');
  if (v.supplier) {
    const supplier = supplierOf(v.supplier, context);
    if (supplier) v.supplierId = supplier.id;
    else errors.push('migration.errors.unknownSupplier');
  }
  if (v.project) {
    const project = projectOf(v.project, context);
    if (project) v.projectId = project.id;
    else errors.push('migration.errors.unknownProject');
  }
  const ordered = tools.date(v, 'orderDate', errors);
  notFuture(v, 'orderDate', errors, context);
  if (!v.eta && ordered) v.eta = ordered;
  const eta = tools.date(v, 'eta', errors);
  if (ordered && eta && eta < ordered) errors.push('migration.errors.dateOrder');
  oneOf(v, 'status', ['open', 'closed'], undefined, 'migration.errors.poStatus', errors);
  if (v.itemCode) {
    const item = finance.items.find((i) => normalized(i.sku) === normalized(v.itemCode));
    if (item) v.itemId = item.id;
    else errors.push('migration.errors.unknownItem');
  }
  const qty = whole(v, 'qty', errors, 1);
  tools.amount(v, 'unitPrice', errors, true);
  if (!v.received && qty !== null) v.received = v.status === 'closed' ? String(qty) : '0';
  const received = whole(v, 'received', errors, 0);
  if (qty !== null && received !== null) {
    if (received > qty) errors.push('migration.errors.receivedAboveQty');
    else if (v.status === 'closed' && received < qty) errors.push('migration.errors.closedNotReceived');
  }
}

function pettyRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  maxLength(v, 'code', 24, errors);
  employeeField(v, 'employee', errors, context);
  if (v.project) {
    const project = projectOf(v.project, context);
    if (project) v.projectId = project.id;
    else errors.push('migration.errors.unknownProject');
  }
  tools.amount(v, 'amount', errors, true);
  tools.date(v, 'date', errors);
  notFuture(v, 'date', errors, context);
}

function visitRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  maxLength(v, 'code', 16, errors);
  if (v.amcContract) {
    const amc = financeOf(context).amcs.find((a) => normalized(a.code) === normalized(v.amcContract));
    if (amc) {
      v.amcId = amc.id;
      v.clientId = amc.clientId;
    } else errors.push('migration.errors.unknownAmc');
  }
  tools.date(v, 'date', errors);
  // Only visits already done come in: what is due is scheduled here.
  notFuture(v, 'date', errors, context);
  employeeField(v, 'engineer', errors, context);
  if ((v.note ?? '').length > 500) errors.push('migration.errors.reference');
}

function deviceRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  v.serial = v.serial.trim().toUpperCase();
  maxLength(v, 'serial', 60, errors);
  const item = v.itemCode
    ? financeOf(context).items.find((i) => normalized(i.sku) === normalized(v.itemCode))
    : undefined;
  if (v.itemCode && !item) errors.push('migration.errors.unknownItem');
  if (item) v.itemId = item.id;
  if (v.project) {
    const project = projectOf(v.project, context);
    if (project) v.projectId = project.id;
    else errors.push('migration.errors.unknownProject');
  }
  if (v.system) {
    const system = systems.find((s) => normalized(s.id) === normalized(v.system.replace(/[\s_-]/g, '')));
    if (system) v.system = system.id;
    else errors.push('migration.errors.system');
  } else if (item) v.system = item.system;
  const start = tools.date(v, 'installDate', errors);
  notFuture(v, 'installDate', errors, context);
  const end = tools.date(v, 'warrantyEnd', errors);
  if (start && end && end < start) errors.push('migration.errors.dateOrder');
}

export const financeHistory: Record<FinanceHistoryEntity, HistorySpec> = {
  receipts: {
    template: ['number', 'client', 'invoice', 'date', 'amount', 'method', 'reference'],
    required: ['number', 'date', 'amount', 'method'],
    example: [['RCT-L-0001', 'CUS-002', 'INV-L-0001', '2026-09-15', '50000', 'bank', 'TRF-EXAMPLE-01']],
    roles: ['accountant'],
    key: 'number',
    check: (v, errors, all, context, tools) => receiptRow(v, errors, all, context, tools)
  },
  purchaseOrders: {
    template: [
      'number',
      'supplier',
      'project',
      'orderDate',
      'eta',
      'status',
      'itemCode',
      'qty',
      'unitPrice',
      'received'
    ],
    required: ['number', 'supplier', 'orderDate', 'status', 'itemCode', 'qty', 'unitPrice'],
    example: [
      ['PO-L-0001', 'SUP-901', '', '2026-08-01', '2026-08-20', 'closed', 'SKU-9001', '10', '80.50', '10'],
      ['PO-L-0002', 'SUP-901', '', '2026-11-01', '2026-12-30', 'open', 'SKU-9001', '20', '80.50', '5']
    ],
    roles: ['procurementManager', 'procurementOfficer'],
    key: 'number',
    rowId: (v) => `${normalized(v.number)}|${normalized(v.itemCode)}`,
    check: (v, errors, all, context, tools) => purchaseOrderRow(v, errors, all, context, tools)
  },
  pettyCash: {
    template: ['code', 'employee', 'project', 'category', 'description', 'amount', 'date'],
    required: ['code', 'employee', 'category', 'amount', 'date'],
    example: [['PC-L-0001', 'EMP-901', '', 'Fuel', 'Site visit fuel', '150', '2026-06-10']],
    roles: ['accountant'],
    key: 'code',
    check: (v, errors, _all, context, tools) => pettyRow(v, errors, context, tools)
  },
  preventiveVisits: {
    template: ['code', 'amcContract', 'date', 'engineer', 'note'],
    required: ['code', 'amcContract', 'date'],
    example: [['PV-L-0001', 'AMC-L-01', '2026-03-15', '', 'Quarterly check, all pumps running']],
    roles: ['maintenanceManager'],
    key: 'code',
    check: (v, errors, _all, context, tools) => visitRow(v, errors, context, tools)
  },
  warranties: {
    template: ['serial', 'itemCode', 'project', 'system', 'installDate', 'warrantyEnd'],
    required: ['serial', 'itemCode', 'project', 'installDate', 'warrantyEnd'],
    example: [['SN-EXAMPLE-0001', 'SKU-9001', 'PRJ-L-001', 'hvac', '2025-06-01', '2027-05-31']],
    roles: ['maintenanceManager'],
    key: 'serial',
    check: (v, errors, _all, context, tools) => deviceRow(v, errors, context, tools)
  }
};
