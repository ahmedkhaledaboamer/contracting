import type { Bill, BillLine, BillLineMatch, BillMatch, DebitNote } from '../../types/backoffice';
import type { PurchaseOrder } from '../../types/operations';
import { bills, payments } from '../../data/finance';
import { purchaseOrders } from '../../data/procurement';
import { accountingSettings } from '../../data/accounting';
import { daysAgo } from '../../lib/dates';
import { must, nextSerial } from '../engineUtils';
import { automationSettings, nextCode } from '../../data/settings';
import { supplierById } from '../../data/suppliers';

/*
 * Supplier bills raised from purchase orders, voided by Accounts, and reduced by debit notes when goods go back to
 * the supplier. The ledger postings follow from these records (accounting/engine.ts `postBills`).
 */

const DAY = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const now = () => new Date().toISOString();
const plusDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();
const notPast = (iso: string) => (iso > now() ? daysAgo(1) : iso);

/** A bill that still counts: not voided. */
const isLiveBill = (b: Pick<Bill, 'voided'>) => !b.voided;

/** The supplier bill of a purchase order that still counts, if any. */
export const liveBillOf = (poId: string) => bills.find((b) => b.poId === poId && isLiveBill(b));

/** Raises the bill of an order in the seeded history (today a bill is the supplier's invoice), due after the order's payment terms. */
export function raisePoBill(o: PurchaseOrder, issuedAt = notPast(o.createdAt)): Bill {
  const terms = /60/.test(o.paymentTerms.en) ? 60 : /advance|Cash/.test(o.paymentTerms.en) ? 7 : 30;
  const n = nextSerial();
  const bill: Bill = {
    id: `bill-${n}`,
    code: nextCode('bill'),
    poId: o.id,
    poCode: o.code,
    supplierId: o.supplierId,
    projectId: o.projectId,
    currency: o.currency,
    amount: o.total,
    paid: 0,
    issueDate: issuedAt,
    dueDate: plusDays(issuedAt, terms),
    status: 'open'
  };
  bills.unshift(bill);
  return bill;
}

/**
 * Accounts voids a supplier bill nothing was paid on. Its amount drops to zero (the original is kept on the bill), and
 * the ledger reverses its posting and any debit notes. Refused while a payment is requested or approved on it, and
 * for a bill a fixed asset was bought on (dispose of or correct the asset instead).
 */
export function voidBill(id: string, reason: string, actorId: string): Bill {
  const bill = must(
    bills.find((b) => b.id === id),
    'Bill'
  );
  if (bill.voided) throw new Error('finForms.void.err.already');
  if ((reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  const own = payments.filter((p) => p.billId === id);
  if (bill.paid > 0 || own.some((p) => p.status === 'recorded')) throw new Error('finForms.void.err.paid');
  if (own.some((p) => p.status === 'pendingApproval' || p.status === 'approved'))
    throw new Error('finForms.void.err.inFlight');
  if (bill.fixedAssetId) throw new Error('finForms.void.err.asset');
  bill.voided = { amount: bill.amount, reason: reason.trim(), by: actorId, at: now() };
  bill.amount = 0;
  bill.status = 'void';
  return bill;
}

/**
 * B8: a supplier return lowers every live bill of the order, oldest first: first what is still unpaid on each, then
 * what was paid, which leaves the paid excess as credit with the supplier. Value beyond all the bills was never billed.
 */
export function returnToBills(
  poId: string,
  input: { value: number; reason: string; returnCode: string; by: string }
): { note?: DebitNote; bill?: Bill; notes: DebitNote[] } {
  // Bills are kept newest first.
  const own = bills.filter((b) => b.poId === poId && isLiveBill(b)).reverse();
  let left = round2(input.value);
  const out: { note?: DebitNote; bill?: Bill; notes: DebitNote[] } = { notes: [] };
  for (const unpaidFirst of [true, false]) {
    for (const bill of own) {
      const room = unpaidFirst ? Math.max(0, bill.amount - bill.paid) : bill.amount;
      const part = round2(Math.min(left, room));
      if (part <= 0) continue;
      const note = addDebitNote(bill, { ...input, value: part });
      out.note ??= note;
      out.bill ??= bill;
      out.notes.push(note);
      left = round2(left - part);
    }
  }
  return out;
}

/**
 * A debit note for goods returned to the supplier: lowers the bill by the returned value (VAT included), never below
 * zero. The ledger posts Dr payables / Cr the bill's debit account and input VAT.
 */
export function addDebitNote(
  bill: Bill,
  input: { value: number; reason: string; returnCode: string; by: string }
): DebitNote {
  if (bill.voided) throw new Error('finForms.void.err.already');
  const before = bill.amount;
  const total = round2(Math.min(input.value, before));
  const rate = accountingSettings.vatRate;
  const vat = (bill.vatTreatment ?? 'standard') === 'standard' ? round2((total * rate) / (100 + rate)) : 0;
  const n = nextSerial();
  const note: DebitNote = {
    id: `dn-${n}`,
    code: nextCode('debitNote'),
    date: now(),
    net: round2(total - vat),
    vat,
    total,
    reason: input.reason,
    returnCode: input.returnCode,
    by: input.by
  };
  // B7: a foreign-currency bill is paid in its own currency, so the note comes off that side in proportion too.
  if (bill.fx && before > 0) {
    const fxCut = total >= before ? bill.fx.amount : round2((total * bill.fx.amount) / before);
    note.fxTotal = fxCut;
    bill.fx = { ...bill.fx, amount: round2(bill.fx.amount - fxCut) };
  }
  bill.debitNotes = [...(bill.debitNotes ?? []), note];
  bill.amount = round2(bill.amount - total);
  if (bill.paid >= bill.amount) bill.status = 'paid';
  else if (bill.paid > 0) bill.status = 'partial';
  return note;
}

/**
 * PRC-05: a supplier's invoice against its order and what arrived of it, over every invoice of the order. Worked out
 * when asked, so a later receipt clears an exception by itself. Older bills (no supplier number) have no match.
 */
export function billMatch(bill: Bill): BillMatch | undefined {
  const po = bill.poId ? purchaseOrders.find((o) => o.id === bill.poId) : undefined;
  if (!po || !bill.invoiceNo || bill.voided) return undefined;
  // Goods count once Technical approved them; what went straight to site once the site confirmed it.
  const arrived = po.directToSite || po.materialApproval === 'approved';
  const received = arrived ? round2(po.lines.reduce((s, l) => s + l.received * poUnitValue(po, l.id), 0)) : 0;
  const billed = round2(bills.filter((b) => b.poId === po.id && isLiveBill(b)).reduce((s, b) => s + b.amount, 0));
  const reasons: BillMatch['reasons'] = [];
  // Settings › Automation: a small difference passes.
  const tolerance = automationSettings.billTolerancePercent;
  const allowed = 1 + tolerance / 100;
  if (billed > po.total * allowed + 0.05) reasons.push('overOrder');
  if (billed > received * allowed + 0.05) reasons.push('overReceived');
  const lines = lineMatch(bill, po, arrived, tolerance);
  if (lines?.some((l) => l.status === 'exception')) reasons.push('lineVariance');
  return {
    status: reasons.length ? 'exception' : 'matched',
    reasons,
    ordered: po.total,
    received,
    billed,
    ...(bill.matchOverride ? { accepted: bill.matchOverride } : {}),
    ...(lines ? { lines } : {})
  };
}

/**
 * PRC-05: the line match. Per invoice line: its order line's quantity, price and what of it arrived; the quantity
 * billed on this invoice and the live ones entered before it (a later invoice never reopens an earlier one); the
 * price and quantity variances, and whether they are within the tolerance.
 */
function lineMatch(bill: Bill, po: PurchaseOrder, arrived: boolean, tolerance: number): BillLineMatch[] | undefined {
  if (!bill.lines?.length) return undefined;
  // Bills are kept newest first: this one and those after it in the list came before it.
  const mine = bills.indexOf(bill);
  const upTo = bills.filter((b, i) => b.poId === po.id && isLiveBill(b) && b.lines && (b === bill || i > mine));
  const billedQty = new Map<string, number>();
  upTo.forEach((b) => b.lines!.forEach((l) => billedQty.set(l.poLineId, (billedQty.get(l.poLineId) ?? 0) + l.qty)));
  return bill.lines.map((l) => {
    const pl = po.lines.find((x) => x.id === l.poLineId);
    const ordered = pl?.qty ?? 0;
    const received = arrived ? (pl?.received ?? 0) : 0;
    const poUnit = pl?.unitPrice ?? 0;
    const billed = Math.round((billedQty.get(l.poLineId) ?? 0) * 1000) / 1000;
    const priceVariance = round2(l.unitPrice - poUnit);
    const pct = poUnit > 0 ? round2((priceVariance * 100) / poUnit) : l.unitPrice > 0 ? 100 : 0;
    const reasons: BillLineMatch['reasons'] = [];
    if (!pl) reasons.push('unknownLine');
    if (pct > tolerance + 0.005) reasons.push('price');
    if (billed > ordered * (1 + tolerance / 100) + 0.0005) reasons.push('qtyOverOrdered');
    if (billed > received * (1 + tolerance / 100) + 0.0005) reasons.push('qtyOverReceived');
    return {
      poLineId: l.poLineId,
      ...(pl ? { name: pl.name, model: pl.model } : {}),
      ordered,
      received,
      invoiced: l.qty,
      billed,
      poUnitPrice: poUnit,
      unitPrice: l.unitPrice,
      priceVariance,
      priceVariancePct: pct,
      qtyVariance: Math.round((billed - received) * 1000) / 1000,
      status: reasons.length ? 'exception' : 'matched',
      reasons
    };
  });
}

/** PRC-05: an invoice with a line outside tolerance does not post to the books until management accepts it. */
export function billHoldsPosting(bill: Bill): boolean {
  if (!bill.lines?.length || bill.matchOverride) return false;
  return (billMatch(bill)?.lines ?? []).some((l) => l.status === 'exception');
}

/** PRC-05: an invoice's lines, each against a line of its purchase order, once; undefined when none are given. */
export function billLines(po: PurchaseOrder | undefined, lines: BillLine[] | undefined): BillLine[] | undefined {
  if (!lines?.length) return undefined;
  if (!po) throw new Error('finance.bill.err.linesNeedPo');
  const seen = new Set<string>();
  return lines.map((l) => {
    if (!po.lines.some((x) => x.id === l.poLineId) || seen.has(l.poLineId))
      throw new Error('finance.bill.err.lineUnknown');
    if (!(Number(l.qty) > 0) || !(Number(l.unitPrice) >= 0)) throw new Error('finance.bill.err.lineInvalid');
    seen.add(l.poLineId);
    return {
      poLineId: l.poLineId,
      qty: Math.round(Number(l.qty) * 1000) / 1000,
      unitPrice: round2(Number(l.unitPrice))
    };
  });
}

/**
 * PRC-05: Accounts enters (or corrects) the lines of a purchase-order invoice while nothing is paid or requested on
 * it. A management acceptance of the earlier match no longer holds: the new lines are matched afresh.
 */
export function setBillLines(id: string, lines: BillLine[], actorId: string): Bill {
  const bill = must(
    bills.find((b) => b.id === id),
    'Bill'
  );
  if (bill.voided) throw new Error('finForms.void.err.already');
  const po = bill.poId ? purchaseOrders.find((o) => o.id === bill.poId) : undefined;
  if (!po || !bill.invoiceNo) throw new Error('finance.bill.err.linesNeedPo');
  const requested = payments.some((p) => p.billId === id && p.status !== 'rejected' && p.status !== 'failed');
  if (bill.paid > 0 || requested) throw new Error('finance.bill.hasPayments');
  const next = billLines(po, lines);
  if (next) bill.lines = next;
  else delete bill.lines;
  delete bill.matchOverride;
  bill.enteredBy ??= actorId;
  return bill;
}

/** An invoice that does not match its order may not be paid until management accepts it. */
export function assertBillMatches(bill: Bill) {
  if (!bill.matchOverride && billMatch(bill)?.status === 'exception') throw new Error('finance.bill.matchException');
}

/** Management accepts an invoice that does not match, with a reason; never whoever entered it. */
export function acceptBillMatch(id: string, reason: string, actorId: string): Bill {
  const bill = must(
    bills.find((b) => b.id === id),
    'Bill'
  );
  if (bill.matchOverride || billMatch(bill)?.status !== 'exception') throw new Error('finance.bill.noException');
  if (bill.enteredBy === actorId) throw new Error('finance.blocked.ownRequest');
  if (reason.trim().length < 3) throw new Error('finForms.err.reason');
  bill.matchOverride = { by: actorId, at: now(), note: reason.trim() };
  return bill;
}

/** A supplier's invoice is entered once. */
export function assertNewInvoice(supplierId: string, number: string, exceptId?: string) {
  const n = number.trim().toLowerCase();
  const used = bills.some(
    (b) =>
      b.id !== exceptId &&
      b.supplierId === supplierId &&
      !b.voided &&
      (b.invoiceNo?.toLowerCase() === n || (!b.poId && b.poCode.toLowerCase() === n))
  );
  if (used) throw new Error('finance.bill.duplicate');
}

/** The VAT-inclusive value of one unit on an order: the line price scaled so the lines add up to the order total. */
export function poUnitValue(po: PurchaseOrder, lineId: string): number {
  const line = po.lines.find((l) => l.id === lineId);
  if (!line) throw new Error('PO line not found');
  const lines = po.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  return lines > 0 ? (line.unitPrice * po.total) / lines : 0;
}

/** The cost of one unit without VAT: suppliers here quote VAT included, those abroad charge none. */
export function poNetUnit(po: PurchaseOrder, lineId: string): number {
  const vat = (supplierById[po.supplierId]?.country ?? 'AE') === 'AE' ? accountingSettings.vatRate : 0;
  return Math.round(((poUnitValue(po, lineId) * 100) / (100 + vat)) * 10_000) / 10_000;
}
