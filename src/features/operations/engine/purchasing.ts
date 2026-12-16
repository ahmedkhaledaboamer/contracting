import { supplierRatingBasis } from '../../procurement/supplierRating';
import type {
  PurchaseRequest,
  Supplier,
  Rfq,
  MaterialLine,
  QuoteInput,
  SupplierQuote,
  PurchaseOrder
} from '../../../types/operations';
import { materialRequests, rfqs, purchaseOrders, purchaseRequests } from '../../../data/procurement';
import { nextCode, automationSettings } from '../../../data/settings';
import { suppliers, supplierById } from '../../../data/suppliers';
import { auditSensitive } from '../../security/audit';
import { purchaseOrderBlocker } from '../../procurement/approval';
import { between } from '../../../data/seed';
import { nextSerial, must } from '../../engineUtils';
import { supplierBankChange } from '../../procurement/supplierBank';
import { cleanTrn, assertNewSupplier } from '../../procurement/supplierRules';
import {
  shortageLines,
  quoteComplete,
  remainingLines,
  type AwardLine,
  type DirectOrderInput
} from '../../procurement/quotes';
import {
  prOf,
  assertProcurementDecision,
  roleOfActor,
  notify,
  purchaseRequestLink,
  now,
  mrOf,
  rfqOf,
  DAY,
  purchaseOrderLink,
  poOf,
  moveCase,
  projectOf,
  STEP,
  seeding
} from './shared';
import { acceptReceipts } from './receiving';

/** Who raised a purchase request: its submitter, else the material requester. */
const requesterOf = (pr: PurchaseRequest) =>
  pr.requestedBy ?? materialRequests.find((m) => m.id === pr.mrId)?.requestedBy;

export function decidePurchaseRequest(
  id: string,
  actorId: string,
  approve: boolean,
  comment?: string
): PurchaseRequest {
  const pr = prOf(id);
  if (pr.status !== 'pending') throw new Error('Already decided');
  assertProcurementDecision(actorId, requesterOf(pr));
  // B5: more than the BOQ takes the Technical Manager or management, as for a material request.
  const role = roleOfActor(actorId);
  const mr = materialRequests.find((m) => m.id === pr.mrId);
  if (approve && mr?.overBoq && !mr.decidedBy && role !== 'gm' && role !== 'ceo' && role !== 'technicalManager')
    throw new Error('proc.mr.err.overBoqApprover');
  pr.status = approve ? 'approved' : 'rejected';
  pr.decidedBy = actorId;
  pr.comment = comment;
  return pr;
}

/** A draft (for example raised from minimum stock) goes to the approver; the submitter becomes its requester. */
export function submitPurchaseRequest(id: string, actorId: string): PurchaseRequest {
  const pr = prOf(id);
  if (pr.status !== 'draft') throw new Error('proc.rules.notDraft');
  pr.status = 'pending';
  pr.requestedBy = actorId;
  notify(
    'approval',
    'procurement',
    { en: `Purchase request ${pr.code} needs approval`, ar: `طلب الشراء ${pr.code} بانتظار الاعتماد` },
    { en: 'Submitted from a draft', ar: 'أُرسل من مسودة' },
    purchaseRequestLink(pr.code)
  );
  return pr;
}

/** A rejected request goes back to the approver once it has been corrected. */
export function reopenPurchaseRequest(id: string): PurchaseRequest {
  const pr = prOf(id);
  if (pr.status !== 'rejected') throw new Error('Only rejected requests can be resubmitted');
  pr.status = 'pending';
  pr.decidedBy = undefined;
  pr.comment = undefined;
  return pr;
}

export function addSupplier(
  input: Pick<
    Supplier,
    'name' | 'categories' | 'leadDays' | 'paymentTerms' | 'contact' | 'phone' | 'email' | 'country'
  > &
    Partial<Pick<Supplier, 'currency' | 'bankName' | 'iban' | 'swift' | 'kind' | 'trn'>>,
  actorId = ''
): Supplier {
  const trn = cleanTrn(input.trn);
  assertNewSupplier(suppliers, { name: input.name, trn });
  const n = suppliers.length + 1;
  const { bankName, iban, swift, ...details } = input;
  const supplier: Supplier = {
    ...details,
    kind: input.kind ?? 'both',
    trn,
    addedBy: actorId,
    // PRE-04: bank details always wait for verification, also those of a new supplier.
    bankChange: supplierBankChange({}, { bankName, iban, swift }, actorId),
    currency: input.currency ?? 'AED',
    id: `sup-${n}`,
    code: nextCode('supplier'),
    rating: 3,
    warrantyMonths: 12,
    // PRE-04: nothing is bought from it until someone else approves it (decideSupplier).
    status: 'pending'
  };
  suppliers.unshift(supplier);
  supplierById[supplier.id] = supplier;
  if (supplier.bankChange)
    notify(
      'approval',
      'finance',
      { en: `Bank details of ${supplier.code} to verify`, ar: `بيانات بنك المورد ${supplier.code} بانتظار التحقق` },
      supplier.name,
      `/procurement/suppliers?open=${encodeURIComponent(supplier.id)}`
    );
  return supplier;
}

/* ---------- RFQ → Comparison → PO ---------- */

export function createRfq(prId: string, supplierIds: string[], dueDate: string): Rfq {
  const pr = prOf(prId);
  if (pr.status !== 'approved') throw new Error('Purchase request must be approved');
  if (supplierIds.length === 0) throw new Error('Pick at least one supplier');
  // B9: only active suppliers, as the backend.
  if (supplierIds.some((id) => supplierById[id]?.status !== 'active')) throw new Error('proc.rules.noSuppliers');
  const rfq: Rfq = {
    id: `rfq-${nextSerial()}`,
    code: nextCode('rfq'),
    prId,
    mrId: pr.mrId,
    projectId: pr.projectId,
    status: 'sent',
    createdAt: now(),
    dueDate,
    currency: pr.currency,
    supplierIds,
    quotes: [],
    lines: shortageLines(mrOf(pr.mrId))
  };
  rfqs.unshift(rfq);
  pr.status = 'rfq';
  return rfq;
}

const rfqLines = (rfq: Rfq): MaterialLine[] => rfq.lines ?? shortageLines(mrOf(rfq.mrId));

/** One supplier's reply, its price worked out from its lines. */
function quoteRow(q: QuoteInput, lines: MaterialLine[], currency?: string): SupplierQuote {
  const s = supplierById[q.supplierId];
  // PRC-03: a reply in another currency is converted at the rate given, so every reply compares in the RFQ's.
  const quoted = q.currency?.trim().toUpperCase() || currency;
  const fx = currency && quoted !== currency ? (q.fxRate ?? 0) : 1;
  if (!(fx > 0)) throw new Error('proc.rfq.err.fxRate');
  const priced = q.lines.map(({ lineId, unitPrice, qty }) => {
    const line = lines.find((l) => l.id === lineId);
    const count = qty ?? line?.qty ?? 0;
    if (!line || count > line.qty || q.lines.filter((x) => x.lineId === lineId).length > 1)
      throw new Error('proc.rfq.err.line');
    return { lineId, unitPrice: cents(unitPrice * fx), qty: count };
  });
  const goods = priced.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  const freight = cents((q.freight ?? 0) * fx);
  const discount = cents((q.discount ?? 0) * fx);
  if (discount >= goods) throw new Error('proc.rfq.err.discount');
  return {
    supplierId: q.supplierId,
    lines: priced,
    freight,
    discount,
    technicalFit: q.technicalFit ?? true,
    price: cents(goods + freight - discount),
    leadDays: q.leadDays,
    warrantyMonths: q.warrantyMonths ?? s.warrantyMonths,
    paymentTerms: s.paymentTerms,
    ...(fx !== 1 ? { currency: quoted, fxRate: fx } : {})
  };
}

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Records the suppliers' replies to the RFQ, as the backend does: a unit price per line, freight, discount, lead time
 * and warranty. A revision keeps the replies it replaces. Without replies (demo data and the scripted case study) it
 * stands in for the suppliers with made-up quotes.
 */
export function collectQuotes(id: string, replies?: QuoteInput[]): Rfq {
  const rfq = rfqOf(id);
  if (rfq.status === 'awarded') throw new Error('proc.rules.alreadyDecided');
  const lines = rfqLines(rfq);
  let quotes: SupplierQuote[];
  if (replies && replies.length > 0) {
    quotes = replies.map((q) => {
      if (!rfq.supplierIds.includes(q.supplierId)) throw new Error('proc.rules.noSuppliers');
      return quoteRow(q, lines, rfq.currency);
    });
  } else {
    const seed = nextSerial();
    quotes = rfq.supplierIds.map((sid, i) => {
      const rate = 0.9 + between(i * 7 + seed, 0, 22) / 100;
      return quoteRow(
        {
          supplierId: sid,
          leadDays: supplierById[sid].leadDays + between(i, 0, 4),
          lines: lines.map((l) => ({ lineId: l.id, unitPrice: Math.max(0.01, l.unitCost * rate) }))
        },
        lines
      );
    });
  }
  if (rfq.quotes.length) rfq.quoteHistory = [{ at: now(), quotes: rfq.quotes }, ...(rfq.quoteHistory ?? [])];
  rfq.quotes = quotes;
  rfq.status = 'quoted';
  return rfq;
}

/**
 * Weighted score: price 50%, lead time 25%, rating 15%, warranty 10%. Only offers that fit technically and price every
 * line are compared.
 */
export function scoreQuotes(rfq: Pick<Rfq, 'quotes' | 'lines'>): { supplierId: string; score: number }[] {
  const q = rfq.quotes.filter((x) => x.technicalFit !== false && quoteComplete(x, rfq.lines ?? []));
  if (q.length === 0) return [];
  const minPrice = Math.min(...q.map((x) => x.price));
  const minLead = Math.min(...q.map((x) => x.leadDays));
  const maxWarranty = Math.max(...q.map((x) => x.warrantyMonths));
  return q
    .map((x) => ({
      supplierId: x.supplierId,
      price: x.price,
      exact:
        // PRC-03: the weights come from Settings › Automation.
        (minPrice / x.price) * automationSettings.scoreWeightPrice +
        (minLead / Math.max(x.leadDays, 1)) * automationSettings.scoreWeightLead +
        // PRE-01: the rating worked out from the supplier's record.
        (supplierRatingBasis(supplierById[x.supplierId]).rating / 5) * automationSettings.scoreWeightRating +
        (x.warrantyMonths / Math.max(maxWarranty, 1)) * automationSettings.scoreWeightWarranty
    }))
    .sort((a, b) => b.exact - a.exact || a.price - b.price)
    .map((x) => ({ supplierId: x.supplierId, score: Math.round(x.exact) }));
}

/**
 * Awards what the RFQ still has to buy to one supplier. PRC-04: the advance paid to the supplier (0–100 %) is kept on
 * the order, as on a direct one, so the approval chain adds its step when it is over the policy's threshold.
 */
export function awardRfq(id: string, supplierId: string, actorId?: string, advancePercent?: number): PurchaseOrder {
  const rfq = rfqOf(id);
  const lines = remainingLines(rfq, rfqLines(rfq), purchaseOrders);
  return placeOrders(
    rfq,
    lines.map((l) => ({ lineId: l.id, supplierId, qty: l.qty })),
    actorId,
    advancePercent
  )[0];
}

/**
 * PRC-03: awards the RFQ to several suppliers, an order each. Together they cover exactly what is still to buy. The
 * advance percentage applies to each order.
 */
export const splitAwardRfq = (
  id: string,
  rows: AwardLine[],
  actorId?: string,
  advancePercent?: number
): PurchaseOrder[] => placeOrders(rfqOf(id), rows, actorId, advancePercent);

function placeOrders(rfq: Rfq, rows: AwardLine[], actorId?: string, advancePercent?: number): PurchaseOrder[] {
  if (rfq.status !== 'quoted') throw new Error('proc.rules.noQuotes');
  const advance = advancePercent ?? 0;
  if (!(advance >= 0 && advance <= 100)) throw new Error('validation.invalid');
  const pr = prOf(rfq.prId);
  const left = remainingLines(rfq, rfqLines(rfq), purchaseOrders);
  const given = (lineId: string, list = rows) => list.filter((r) => r.lineId === lineId).reduce((s, r) => s + r.qty, 0);
  if (
    left.length === 0 ||
    rows.some((r) => !left.some((l) => l.id === r.lineId)) ||
    left.some((l) => given(l.id) !== l.qty)
  )
    throw new Error('proc.rfq.err.coverage');
  const orders = [...new Set(rows.map((r) => r.supplierId))].map((supplierId): PurchaseOrder => {
    const mine = rows.filter((r) => r.supplierId === supplierId);
    const quote = must(
      rfq.quotes.find((q) => q.supplierId === supplierId),
      'Quote'
    );
    if (quote.technicalFit === false) throw new Error('proc.rfq.err.notFit');
    if (supplierById[supplierId]?.status !== 'active') throw new Error('proc.rules.supplierInactive');
    const lines = left
      .filter((l) => given(l.id, mine) > 0)
      .map((l) => {
        const qty = given(l.id, mine);
        const offer = quote.lines?.find((x) => x.lineId === l.id);
        if (quote.lines && (!offer || qty > offer.qty)) throw new Error('proc.rfq.err.incomplete');
        // A reply recorded as one total, before prices were per line.
        const unitPrice = offer?.unitPrice ?? cents(l.unitCost * (pr.value > 0 ? quote.price / pr.value : 1));
        return { ...l, qty, unitPrice, received: 0 };
      });
    // The discount is for the supplier's whole offer; freight is charged with each order.
    const whole = (quote.lines ?? []).every((o) => given(o.lineId, mine) >= o.qty);
    const discount = whole ? (quote.discount ?? 0) : 0;
    const goods = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
    return {
      id: `po-${nextSerial()}`,
      code: '',
      rfqId: rfq.id,
      prId: pr.id,
      mrId: rfq.mrId,
      projectId: rfq.projectId,
      supplierId,
      status: 'pendingApproval',
      delivery: 'ordered',
      materialApproval: 'pending',
      lines,
      currency: rfq.currency,
      total: quote.lines ? cents(goods + (quote.freight ?? 0) - discount) : quote.price,
      freight: quote.freight || undefined,
      discount: discount || undefined,
      paymentTerms: quote.paymentTerms,
      createdAt: now(),
      eta: new Date(new Date(now()).getTime() + quote.leadDays * DAY).toISOString(),
      requestedBy: actorId,
      ...(advance > 0 ? { advancePercent: cents(advance) } : {})
    };
  });
  orders.forEach(addOrder);
  rfq.status = 'awarded';
  rfq.awardedTo = orders.length === 1 ? orders[0].supplierId : undefined;
  pr.status = 'ordered';
  return orders;
}

/** Numbers a checked order, keeps it and asks for its approval. */
function addOrder(po: PurchaseOrder) {
  po.code = nextCode('purchaseOrder');
  purchaseOrders.unshift(po);
  const { code } = po;
  notify(
    'approval',
    'management',
    po.route === 'emergency'
      ? { en: `Emergency order ${code} needs approval`, ar: `أمر شراء طارئ ${code} بانتظار الاعتماد` }
      : { en: `Purchase order ${code} needs approval`, ar: `أمر الشراء ${code} بانتظار الاعتماد` },
    supplierById[po.supplierId].name,
    purchaseOrderLink(code)
  );
}

/**
 * PRC-02: an order without an RFQ, with its reason. Direct: an approved request up to the limit of Settings ›
 * Automation, counting the supplier's direct orders of the last week so a purchase is not split to fit. Emergency: any
 * value, even before the request is approved, but only the GM or CEO approves the order.
 */
export function orderDirect(prId: string, input: DirectOrderInput, actorId: string): PurchaseOrder {
  const pr = prOf(prId);
  const emergency = input.route === 'emergency';
  if (pr.status !== 'approved' && !(emergency && pr.status === 'pending')) throw new Error('proc.rules.prNotApproved');
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 3) throw new Error('proc.direct.err.reason');
  const supplier = supplierById[input.supplierId];
  if (supplier?.status !== 'active') throw new Error('proc.rules.noSuppliers');
  const lines = shortageLines(mrOf(pr.mrId)).map((l) => {
    const price = input.lines.find((x) => x.lineId === l.id)?.unitPrice ?? 0;
    if (!(price > 0)) throw new Error('proc.direct.err.prices');
    return { ...l, unitPrice: cents(price), received: 0 };
  });
  if (lines.length === 0) throw new Error('proc.direct.err.prices');
  const freight = cents(input.freight ?? 0);
  const total = cents(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0) + freight);
  const advance = input.advancePercent ?? 0;
  if (!(advance >= 0 && advance <= 100)) throw new Error('validation.invalid');
  if (!emergency) {
    const limit = automationSettings.directPurchaseLimit;
    if (total > limit) throw new Error('proc.direct.err.limit');
    const weekAgo = new Date(new Date(now()).getTime() - 7 * DAY).toISOString();
    const recent = purchaseOrders
      .filter(
        (o) =>
          o.supplierId === supplier.id &&
          o.route === 'direct' &&
          o.status !== 'rejected' &&
          o.status !== 'cancelled' &&
          o.createdAt >= weekAgo
      )
      .reduce((s, o) => s + o.total, 0);
    if (recent + total > limit) throw new Error('proc.direct.err.split');
  }
  const po: PurchaseOrder = {
    id: `po-${nextSerial()}`,
    code: '',
    route: input.route,
    routeReason: reason,
    prId: pr.id,
    mrId: pr.mrId,
    projectId: pr.projectId,
    supplierId: supplier.id,
    status: 'pendingApproval',
    delivery: 'ordered',
    materialApproval: 'pending',
    lines,
    currency: pr.currency,
    total,
    freight: freight || undefined,
    paymentTerms: supplier.paymentTerms,
    createdAt: now(),
    eta: new Date(new Date(now()).getTime() + input.leadDays * DAY).toISOString(),
    requestedBy: actorId,
    ...(advance > 0 ? { advancePercent: cents(advance) } : {})
  };
  addOrder(po);
  pr.status = 'ordered';
  auditSensitive(actorId, 'procurement', `placed ${po.route} order without an RFQ: ${reason}`, po.code);
  return po;
}

/** A rejected or cancelled order: its RFQ goes back to the comparison; without one its request is open again. */
export function reopenBuying(po: PurchaseOrder) {
  const pr = purchaseRequests.find((r) => r.id === po.prId);
  const rfq = rfqs.find((r) => r.id === po.rfqId);
  if (rfq) {
    rfq.status = 'quoted';
    rfq.awardedTo = undefined;
    if (pr) pr.status = 'rfq';
  } else if (pr) {
    pr.status = pr.decidedBy ? 'approved' : 'pending';
  }
}

export function decidePurchaseOrder(id: string, actorId: string, approve: boolean): PurchaseOrder {
  const po = poOf(id);
  if (po.status !== 'pendingApproval') throw new Error('Already decided');
  assertProcurementDecision(actorId, po.requestedBy);
  if (po.route) {
    // Without an RFQ, whoever asked for the material is not who approves buying it.
    const pr = prOf(po.prId);
    assertProcurementDecision(actorId, pr.requestedBy);
    const blocked = purchaseOrderBlocker(po, roleOfActor(actorId), actorId);
    if (blocked) throw new Error(blocked);
    if (approve && po.route === 'emergency') pr.decidedBy ??= actorId;
  }
  if (approve && supplierById[po.supplierId]?.status !== 'active') throw new Error('proc.rules.supplierInactive');
  po.status = approve ? 'approved' : 'rejected';
  po.decidedBy = actorId;
  // Stock replenishment orders (minimum stock, manual requests without a project) have no project workflow.
  if (approve) {
    if (po.projectId) moveCase(projectOf(po.projectId), STEP.payment, po.code);
  } else {
    reopenBuying(po);
  }
  return po;
}

/**
 * The Technical Manager accepts or rejects an order's material, once. Accepted, what was received leaves quarantine
 * for the stock; rejected, it stays there until it goes back to the supplier.
 */
export function decideMaterialApproval(id: string, approve: boolean, actorId: string): PurchaseOrder {
  const po = poOf(id);
  if (po.materialApproval !== 'pending') throw new Error('proc.rules.alreadyDecided');
  po.materialApproval = approve ? 'approved' : 'rejected';
  po.materialDecidedBy = actorId;
  po.materialDecidedAt = now();
  if (approve) acceptReceipts(po);
  if (!seeding)
    auditSensitive(actorId, 'procurement', `${approve ? 'approved' : 'rejected'} the material of an order`, po.code);
  return po;
}
