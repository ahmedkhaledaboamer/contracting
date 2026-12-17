import { amcContracts, devices, invoices, payments, pettyCash, preventiveVisits } from '../../data/finance';
import { inventory } from '../../data/inventory';
import { purchaseOrders } from '../../data/procurement';
import { suppliers } from '../../data/suppliers';
import type { FinanceHistoryContext } from '../../features/migration/history/finance';
import { normalized } from '../../features/migration/history/spec';
import { auditSensitive } from '../../features/security/audit';
import type { ImportRowResult } from '../../features/migration/contracts';
import type { PaymentMethod } from '../../types/backoffice';
import type { SystemId } from '../../types/domain';
import type { PurchaseOrder } from '../../types/operations';
import type { HistoryMock } from './types';

/** Midnight of a business day in Dubai. */
const dubaiDay = (day: string) => new Date(`${day}T00:00:00+04:00`).toISOString();
const round2 = (n: number) => Math.round(n * 100) / 100;
const taken = (codes: string[], code: string) => codes.some((c) => normalized(c) === normalized(code));

/** Customer receipts of the old system, for reference: status `imported`, so nothing posts and no invoice changes. */
function importReceipt({ values: v }: ImportRowResult, actorId: string) {
  if (
    taken(
      payments.map((p) => p.code),
      v.number
    )
  )
    return;
  payments.unshift({
    id: `pay-import-${v.number}`,
    code: v.number,
    direction: 'in',
    invoiceId: v.invoiceId || undefined,
    clientId: v.clientId,
    amount: Number(v.amount),
    currency: 'AED',
    method: v.method as PaymentMethod,
    reference: v.reference,
    date: dubaiDay(v.date),
    by: actorId,
    status: 'imported',
    channel: 'manual',
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a customer receipt for reference', v.number);
}

/**
 * The lines of one order arrive as rows with the same number: the first creates the order (approved, outside the
 * approval flow) and the rest add their line. Nothing is received into stock and nothing posts.
 */
function importOrderLine({ values: v }: ImportRowResult, actorId: string) {
  const item = inventory.find((i) => i.id === v.itemId);
  if (!item) return;
  let po = purchaseOrders.find((o) => normalized(o.code) === normalized(v.number));
  if (po && !po.migrated) return;
  if (!po) {
    const supplier = suppliers.find((s) => s.id === v.supplierId);
    po = {
      id: `po-import-${v.number}`,
      code: v.number,
      prId: '',
      mrId: '',
      projectId: v.projectId ?? '',
      supplierId: v.supplierId,
      status: 'approved',
      delivery: 'ordered',
      materialApproval: 'pending',
      lines: [],
      currency: 'AED',
      total: 0,
      paymentTerms: supplier?.paymentTerms ?? { en: '', ar: '' },
      createdAt: dubaiDay(v.orderDate),
      eta: dubaiDay(v.eta),
      requestedBy: actorId,
      decidedBy: actorId,
      migrated: true
    } satisfies PurchaseOrder;
    purchaseOrders.unshift(po);
    auditSensitive(actorId, 'dataImport', `imported a ${v.status} purchase order`, v.number);
  }
  if (po.lines.some((l) => l.id === `${po.id}-${item.id}`)) return;
  const qty = Number(v.qty);
  po.lines.push({
    id: `${po.id}-${item.id}`,
    system: item.system,
    name: item.name,
    brand: item.brand,
    model: item.model,
    qty,
    unitCost: Number(v.unitPrice),
    unitPrice: Number(v.unitPrice),
    received: Number(v.received)
  });
  po.total = round2(po.lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0));
  const received = po.lines.reduce((n, l) => n + l.received, 0);
  po.delivery = po.lines.every((l) => l.received >= l.qty) ? 'delivered' : received > 0 ? 'partial' : 'ordered';
  // What came in under the old system was accepted there; an order with nothing received waits for the usual check.
  po.materialApproval = received > 0 ? 'approved' : 'pending';
}

function importPetty({ values: v }: ImportRowResult, actorId: string) {
  if (
    taken(
      pettyCash.map((p) => p.code),
      v.code
    )
  )
    return;
  pettyCash.unshift({
    id: `pc-import-${v.code}`,
    code: v.code,
    employeeId: v.employeeId,
    projectId: v.projectId || undefined,
    category: { en: v.category, ar: v.category },
    description: { en: v.description || v.category, ar: v.description || v.category },
    amount: Number(v.amount),
    date: dubaiDay(v.date),
    status: 'imported',
    enteredBy: [actorId],
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a petty cash claim for reference', v.code);
}

function importVisit({ values: v }: ImportRowResult, actorId: string) {
  if (
    taken(
      preventiveVisits.map((p) => p.code),
      v.code
    )
  )
    return;
  const at = dubaiDay(v.date);
  preventiveVisits.push({
    id: `pv-import-${v.code}`,
    code: v.code,
    amcId: v.amcId,
    clientId: v.clientId,
    engineerId: v.engineerId ?? '',
    date: at,
    status: 'done',
    note: v.note || undefined,
    doneBy: v.engineerId || undefined,
    doneAt: at,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a preventive visit', v.code);
}

/** Whole months from the install date to the day after the warranty's last day. */
function monthsBetween(start: string, end: string) {
  const after = new Date(`${end}T00:00:00Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  const [ys, ms, ds] = start.split('-').map(Number);
  const months = (after.getUTCFullYear() - ys) * 12 + (after.getUTCMonth() + 1 - ms);
  return Math.max(0, after.getUTCDate() < ds ? months - 1 : months);
}

function importDevice({ values: v }: ImportRowResult, actorId: string) {
  const item = inventory.find((i) => i.id === v.itemId);
  if (
    !item ||
    taken(
      devices.map((d) => d.serial),
      v.serial
    )
  )
    return;
  devices.push({
    serial: v.serial,
    model: `${item.brand} ${item.model}`,
    name: item.name,
    projectId: v.projectId,
    system: (v.system || item.system) as SystemId,
    warrantyStart: v.installDate,
    warrantyMonths: monthsBetween(v.installDate, v.warrantyEnd),
    warrantyEnd: v.warrantyEnd,
    warrantySource: 'imported',
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported installed equipment with its warranty', v.serial);
}

export const financeHistoryMock: HistoryMock = {
  context: (): FinanceHistoryContext & Record<string, unknown> => ({
    invoices: invoices.map((i) => ({
      id: i.id,
      number: i.code,
      clientId: i.clientId,
      paid: i.paid,
      migrated: Boolean(i.migrated)
    })),
    receiptsByInvoice: payments
      .filter((p) => p.status === 'imported' && p.invoiceId)
      .reduce<Record<string, number>>((sum, p) => {
        sum[p.invoiceId as string] = (sum[p.invoiceId as string] ?? 0) + p.amount;
        return sum;
      }, {}),
    poCodes: purchaseOrders.map((o) => o.code),
    items: inventory.map((i) => ({ id: i.id, sku: i.sku, system: i.system })),
    amcs: amcContracts.map((a) => ({ id: a.id, code: a.code, clientId: a.clientId }))
  }),
  known: () => ({
    receipts: payments.map((p) => p.code),
    pettyCash: pettyCash.map((p) => p.code),
    preventiveVisits: preventiveVisits.map((p) => p.code),
    warranties: devices.map((d) => d.serial)
  }),
  apply: (entity, row, actorId) => {
    if (entity === 'receipts') importReceipt(row, actorId);
    else if (entity === 'purchaseOrders') importOrderLine(row, actorId);
    else if (entity === 'pettyCash') importPetty(row, actorId);
    else if (entity === 'preventiveVisits') importVisit(row, actorId);
    else if (entity === 'warranties') importDevice(row, actorId);
    else return false;
    return true;
  }
};
