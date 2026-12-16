import type { DeptId, L, NotificationType } from '../../types/domain';
import type {
  CostShare,
  LineShareInput,
  MaterialLine,
  PurchaseOrder,
  PurchasePurpose,
  PurchaseRequest,
  Supplier
} from '../../types/operations';
import { fixedLists } from '../../data/settingsStore';
import { materialRequests, purchaseOrders, purchaseRequests, stockReturns } from '../../data/procurement';
import { projects } from '../../data/projects';
import { inventory } from '../../data/inventory';
import { bills } from '../../data/finance';
import { reopenBuying } from '../operations/engine';
import { liveBillOf, poUnitValue } from '../finance/engine';
import { supplierById, suppliers } from '../../data/suppliers';
import { must, nextSerial } from '../engineUtils';
import { SUPPLIER_TECHNICAL_APPROVERS, supplierBankChange } from './supplierBank';
import { assertNewSupplier, cleanTrn, recordSupplierChanges } from './supplierRules';
import { procurementDecisionBlocker } from './approval';
import { roleOfUser } from '../../lib/permissions';
import { auditSensitive } from '../security/audit';
import { automationSettings, nextCode } from '../../data/settings';
import { teamBlocker } from '../projects/team';
import { overBoq } from './boqCover';
import { wastePercentFor } from './waste';
import { normalizeShares } from './lineAllocation';
import { store } from '../../store';
import { pushNotification } from '../../store/notificationsSlice';

/*
 * Procurement records people create or correct by hand: manual purchase requests, supplier details and changes to
 * a purchase order. The automatic chain (material request → PR → RFQ → PO) stays in operations/engine.ts.
 */

const now = () => new Date().toISOString();
const text = (v: string): L => ({ en: v.trim(), ar: v.trim() });

/** `link` opens the record the notification is about. */
function notify(type: NotificationType, dept: DeptId, title: L, body: L, link: string) {
  store.dispatch(
    pushNotification({ id: `n-${nextSerial()}`, type, dept, title, body, link, time: now(), read: false })
  );
}

export interface ManualPurchaseRequestInput {
  /** Optional: without a project the material is bought for stock. */
  projectId?: string;
  neededBy: string;
  reason: string;
  /** Catalogue items and quantities. */
  lines: { itemId: string; qty: number }[];
  /** What it is for; without one: the project, or stock. */
  purpose?: PurchasePurpose;
  /** Who bears it: needed unless it is for a project or for stock. */
  costCentres?: CostShare[];
}

/** SRF-02: active cost centres, their shares adding up to 100. */
function costCentres(rows: CostShare[], required: boolean): CostShare[] {
  const active = fixedLists.costCentres.filter((i) => i.active).map((i) => i.id);
  const out = rows.map((r) => ({ id: r.id, percent: Math.round(Number(r.percent) * 100) / 100 }));
  const total = out.reduce((s, r) => s + r.percent, 0);
  const bad =
    Math.abs(total - 100) > 0.01 ||
    out.some((r) => !(r.percent > 0) || !active.includes(r.id)) ||
    new Set(out.map((r) => r.id)).size !== out.length;
  if ((out.length === 0 && required) || (out.length > 0 && bad)) throw new Error('proc.pr.err.costCentres');
  return out;
}

/**
 * A purchase request raised by hand (not from a material request). It goes straight to the Procurement Manager as
 * pending; the requester is recorded, so they can never approve it themselves (operations/engine `decidePurchaseRequest`).
 */
export function createManualPurchaseRequest(input: ManualPurchaseRequestInput, actorId: string): PurchaseRequest {
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 3) throw new Error('opsForms.pr.err.reason');
  if (!/^\d{4}-\d{2}-\d{2}/.test(input.neededBy ?? '')) throw new Error('validation.date');
  const project = input.projectId ? projects.find((p) => p.id === input.projectId) : undefined;
  if (input.projectId && !project) throw new Error('Project not found');
  if (project && project.status === 'completed') throw new Error('opsForms.pr.err.projectClosed');
  // B5: for a project, the same gates as a material request: a running project, its team approved, and more than the
  // BOQ (with its waste allowance) is flagged so that only the Technical Manager or management approves it.
  if (project?.status === 'onHold') throw new Error('proc.mr.err.projectInactive');
  const team = project && teamBlocker(project);
  if (team) throw new Error(team);
  const merged = new Map<string, number>();
  (input.lines ?? []).forEach(({ itemId, qty }) => {
    if (!Number.isInteger(qty) || qty <= 0) throw new Error('proc.stock.invalidQty');
    merged.set(itemId, (merged.get(itemId) ?? 0) + qty);
  });
  if (merged.size === 0) throw new Error('opsForms.pr.err.noLines');
  const purpose = input.purpose ?? (project ? 'project' : 'stock');
  if ((purpose === 'project') !== Boolean(project)) throw new Error('proc.pr.err.purpose');
  const centres = costCentres(input.costCentres ?? [], purpose !== 'project' && purpose !== 'stock');
  const lines: MaterialLine[] = [...merged].map(([itemId, qty]) => {
    const item = must(
      inventory.find((i) => i.id === itemId),
      'Item'
    );
    return {
      id: `ml-${nextSerial()}`,
      system: item.system,
      name: item.name,
      brand: item.brand,
      model: item.model,
      qty,
      unitCost: item.unitCost
    };
  });
  const neededBy = new Date(input.neededBy).toISOString();
  const mrId = `mr-${nextSerial()}`;
  const over =
    project !== undefined &&
    overBoq(
      project,
      lines,
      materialRequests,
      stockReturns,
      wastePercentFor(inventory, automationSettings.boqWastePercent)
    );
  materialRequests.unshift({
    id: mrId,
    code: nextCode('materialRequest'),
    projectId: project?.id ?? '',
    requestedBy: actorId,
    neededBy,
    createdAt: now(),
    status: 'inProcurement',
    currency: 'AED',
    lines,
    ...(over ? { overBoq: true, overReason: 'other' as const, note: reason } : {})
  });
  const pr: PurchaseRequest = {
    id: `pr-${nextSerial()}`,
    code: nextCode('purchaseRequest'),
    mrId,
    projectId: project?.id ?? '',
    status: 'pending',
    createdAt: now(),
    currency: 'AED',
    value: lines.reduce((s, l) => s + l.qty * l.unitCost, 0),
    requestedBy: actorId,
    reason,
    neededBy,
    purpose,
    ...(centres.length ? { costCentres: centres } : {})
  };
  purchaseRequests.unshift(pr);
  if (project)
    project.events.unshift({
      id: `ev-${nextSerial()}`,
      actorId,
      action: { en: 'raised a purchase request', ar: 'أنشأ طلب شراء' },
      target: pr.code,
      time: now(),
      dept: 'procurement'
    });
  notify(
    'approval',
    'procurement',
    { en: `Purchase request ${pr.code} needs approval`, ar: `طلب الشراء ${pr.code} بانتظار الاعتماد` },
    { en: reason, ar: reason },
    `/procurement/requests?open=${encodeURIComponent(pr.id)}`
  );
  return pr;
}

export type SupplierUpdate = Pick<
  Supplier,
  'name' | 'categories' | 'leadDays' | 'paymentTerms' | 'contact' | 'phone' | 'email' | 'country' | 'status'
> &
  Partial<Pick<Supplier, 'currency' | 'bankName' | 'iban' | 'swift' | 'kind' | 'trn' | 'highRisk'>>;

/** Corrects a supplier's details or deactivates it; an inactive supplier is not offered for new RFQs. */
export function updateSupplier(id: string, input: SupplierUpdate, actorId = ''): Supplier {
  const supplier = must(
    suppliers.find((s) => s.id === id),
    'Supplier'
  );
  if (!input.categories?.length) throw new Error('validation.required');
  if (!Number.isInteger(input.leadDays) || input.leadDays < 0) throw new Error('validation.required');
  // PRE-04: new bank details wait for verification; those on record stay in use until then.
  const { bankName, iban, swift, ...fields } = input;
  const details = { ...fields, kind: input.kind ?? supplier.kind, trn: cleanTrn(input.trn ?? supplier.trn) };
  assertNewSupplier(suppliers, details, id);
  // A new supplier stays pending until it is decided; one that was refused is decided again before it is used.
  const refused = supplier.approval?.approved === false;
  if (supplier.status === 'pending' || (input.status === 'active' && refused)) details.status = 'pending';
  else if (input.status === 'pending') details.status = supplier.status;
  if (details.status === 'pending' && supplier.status !== 'pending') {
    supplier.addedBy = actorId;
    delete supplier.technicalApproval;
  }
  const before = { ...supplier };
  const change = supplierBankChange(supplier, { bankName, iban, swift }, actorId);
  const isNew = change !== supplier.bankChange;
  Object.assign(supplier, details, { bankChange: change });
  recordSupplierChanges(before, supplier, actorId, now());
  if (isNew)
    notify(
      'approval',
      'finance',
      { en: `Bank details of ${supplier.code} to verify`, ar: `بيانات بنك المورد ${supplier.code} بانتظار التحقق` },
      supplier.name,
      `/procurement/suppliers?open=${encodeURIComponent(supplier.id)}`
    );
  supplierById[supplier.id] = supplier;
  return supplier;
}

/**
 * PRE-04: the Procurement Manager or management approve a new supplier, never whoever added it. A material or
 * equipment supplier is approved by Pre-sales first.
 */
export function decideSupplier(id: string, approve: boolean, note: string, actorId: string): Supplier {
  const supplier = must(
    suppliers.find((s) => s.id === id),
    'Supplier'
  );
  if (supplier.status !== 'pending') throw new Error('proc.rules.alreadyDecided');
  const role = roleOfUser(actorId);
  const buyer = !procurementDecisionBlocker(role, actorId);
  const technical = !!role && SUPPLIER_TECHNICAL_APPROVERS.includes(role);
  const material = (supplier.kind ?? 'both') !== 'service';
  if (supplier.addedBy === actorId) throw new Error('proc.sup.err.own');
  if (!buyer && !(technical && material))
    throw new Error(technical ? 'common.forbiddenAction' : 'proc.rules.approverOnly');
  const reason = note.trim();
  if (!approve && reason.length < 3) throw new Error('proc.sup.err.reason');
  const decision = { by: actorId, at: now(), approved: approve, ...(reason ? { note: reason } : {}) };
  const before = { ...supplier };
  if (material && !supplier.technicalApproval) {
    if (!technical) throw new Error('proc.sup.err.technicalFirst');
    supplier.technicalApproval = decision;
    if (approve && !buyer) {
      auditSensitive(actorId, 'procurement', 'approved a new supplier technically', supplier.code);
      return supplier;
    }
  } else if (!buyer) throw new Error('proc.rules.alreadyDecided');
  supplier.status = approve ? 'active' : 'inactive';
  supplier.approval = decision;
  recordSupplierChanges(before, supplier, actorId, now());
  auditSensitive(actorId, 'procurement', `${approve ? 'approved' : 'refused'} a new supplier`, supplier.code);
  return supplier;
}

/**
 * Accounts (or the GM / CEO) verify a supplier's new bank details with its known contact before anything is paid to
 * them. Never whoever entered them.
 */
export function decideSupplierBank(id: string, approve: boolean, note: string, actorId: string): Supplier {
  const supplier = must(
    suppliers.find((s) => s.id === id),
    'Supplier'
  );
  // PRE-04: an IBAN entered before verification existed is verified as it is on record.
  const legacy = !supplier.bankChange && supplier.iban && !supplier.bankVerified;
  const change =
    supplier.bankChange ??
    (legacy ? { bankName: supplier.bankName, iban: supplier.iban, swift: supplier.swift, by: '', at: '' } : undefined);
  if (!change) throw new Error('proc.sup.bank.err.nothing');
  if (note.trim().length < 3) throw new Error('validation.required');
  if (change.by === actorId) throw new Error('proc.sup.bank.err.own');
  if (approve)
    Object.assign(supplier, {
      bankName: change.bankName,
      iban: change.iban,
      swift: change.swift,
      bankVerified: { by: actorId, at: now(), note: note.trim() }
    });
  delete supplier.bankChange;
  auditSensitive(
    actorId,
    'finance',
    `${approve ? 'approved' : 'rejected'} new supplier bank details: ${note.trim()}`,
    supplier.code
  );
  return supplier;
}

const poOf = (id: string) =>
  must(
    purchaseOrders.find((p) => p.id === id),
    'Purchase order'
  );
const hasReceipt = (po: PurchaseOrder) => po.lines.some((l) => l.received > 0) || Boolean(po.siteReceipt);

/** Moves the expected delivery date of an open order (the supplier confirmed a new date). */
export function updatePurchaseOrder(id: string, input: { eta: string }): PurchaseOrder {
  const po = poOf(id);
  if (po.status === 'rejected' || po.status === 'cancelled' || po.delivery === 'delivered')
    throw new Error('opsForms.po.err.closed');
  if (!/^\d{4}-\d{2}-\d{2}/.test(input.eta ?? '')) throw new Error('validation.date');
  po.eta = new Date(input.eta).toISOString();
  return po;
}

/**
 * Cancels an order nothing has arrived on yet and no supplier bill was raised for. The RFQ goes back to its
 * comparison so another supplier can be awarded, as after a rejection; a request ordered without one is open again.
 */
export function cancelPurchaseOrder(id: string, reason: string, actorId: string): PurchaseOrder {
  const po = poOf(id);
  if (po.status === 'rejected' || po.status === 'cancelled') throw new Error('opsForms.po.err.closed');
  if (hasReceipt(po)) throw new Error('opsForms.po.err.received');
  if (liveBillOf(po.id)) throw new Error('opsForms.po.err.billed');
  if ((reason ?? '').trim().length < 3) throw new Error('validation.rejectReason');
  po.status = 'cancelled';
  po.cancelReason = reason.trim();
  po.cancelledBy = actorId;
  reopenBuying(po);
  notify(
    'approval',
    'procurement',
    { en: `Purchase order ${po.code} cancelled`, ar: `تم إلغاء أمر الشراء ${po.code}` },
    text(reason),
    `/procurement/orders?open=${encodeURIComponent(po.id)}`
  );
  return po;
}

/**
 * PRC-01: splits order lines across projects, cost centres and general stock, adding up to each line exactly. Only
 * while nothing of the line has arrived; an empty list puts the line back on the order's own project (or stock).
 * Goods delivered straight to site are never general stock.
 */
export function setPurchaseOrderAllocations(
  id: string,
  lines: { lineId: string; allocations: LineShareInput[] }[],
  actorId: string
): PurchaseOrder {
  const po = poOf(id);
  if (po.status !== 'pendingApproval' && po.status !== 'approved') throw new Error('opsForms.po.err.closed');
  const active = fixedLists.costCentres.filter((i) => i.active).map((i) => i.id);
  // Checked in full before anything changes.
  const next = lines.map((given) => {
    const line = must(
      po.lines.find((l) => l.id === given.lineId),
      'PO line'
    );
    if (line.received > 0) throw new Error('proc.alloc.err.received');
    const rows = normalizeShares(given.allocations ?? [], line.qty);
    rows.forEach((r) => {
      if (r.projectId) {
        const status = projects.find((p) => p.id === r.projectId)?.status;
        if (!status || status === 'completed' || status === 'onHold') throw new Error('proc.alloc.err.project');
      } else if (r.costCentre) {
        if (!active.includes(r.costCentre)) throw new Error('proc.pr.err.costCentres');
      } else if (po.directToSite) throw new Error('proc.alloc.err.stockOnSite');
    });
    return { line, rows };
  });
  next.forEach(({ line, rows }) => {
    if (rows.length) line.allocations = rows;
    else delete line.allocations;
  });
  auditSensitive(actorId, 'procurement', 'split the lines of an order', po.code);
  return po;
}

/**
 * Closes an order short: the quantity not received is cancelled with the supplier and the order total drops to what
 * arrived. Refused while the supplier has billed more than that.
 */
export function closePurchaseOrderShort(id: string, reason: string, actorId: string): PurchaseOrder {
  const po = poOf(id);
  if (po.status !== 'approved') throw new Error('opsForms.po.err.closed');
  if (po.directToSite) throw new Error('finForms.closeShort.err.directToSite');
  if (!hasReceipt(po)) throw new Error('finForms.closeShort.err.noReceipt');
  const open = po.lines.filter((l) => l.received < l.qty);
  if (open.length === 0) throw new Error('finForms.closeShort.err.complete');
  if ((reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  const previousTotal = po.total;
  const value = po.lines.reduce((s, l) => s + l.received * poUnitValue(po, l.id), 0);
  const billed = bills.filter((b) => b.poId === po.id && !b.voided).reduce((s, b) => s + b.amount, 0);
  if (billed > value + 0.05) throw new Error('finForms.closeShort.err.billed');
  po.shortClose = {
    reason: reason.trim(),
    by: actorId,
    at: now(),
    lines: open.map((l) => ({ lineId: l.id, qty: l.qty - l.received })),
    previousTotal
  };
  open.forEach((l) => {
    l.qty = l.received;
    // PRC-01: each share of a split line drops to what arrived of it.
    l.allocations?.forEach((r) => (r.qty = r.received));
  });
  po.total = Math.round(value * 100) / 100;
  po.delivery = 'delivered';
  const mr = materialRequests.find((m) => m.id === po.mrId);
  const waiting = purchaseOrders.some(
    (o) => o.mrId === po.mrId && o.status !== 'rejected' && o.status !== 'cancelled' && o.delivery !== 'delivered'
  );
  if (mr && mr.status === 'inProcurement' && !waiting) mr.status = 'received';
  notify(
    'approval',
    'procurement',
    { en: `Purchase order ${po.code} closed short`, ar: `أُغلق أمر الشراء ${po.code} على الكمية المستلمة` },
    text(reason),
    `/procurement/orders?open=${encodeURIComponent(po.id)}`
  );
  return po;
}
