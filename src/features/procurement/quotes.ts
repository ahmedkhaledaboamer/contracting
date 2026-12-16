import type {
  MaterialLine,
  MaterialRequest,
  PurchaseOrder,
  PurchaseRoute,
  Rfq,
  SupplierQuote
} from '../../types/operations';
import { shortageOf } from '../../types/operations';

/* Supplier prices per line (PRC-03) and purchases without an RFQ (PRC-02). */

export interface AwardLine {
  lineId: string;
  supplierId: string;
  qty: number;
}

export interface DirectOrderInput {
  route: PurchaseRoute;
  supplierId: string;
  leadDays: number;
  reason: string;
  freight?: number;
  /** PRC-04: the share paid to the supplier in advance, 0–100. */
  advancePercent?: number;
  lines: { lineId: string; unitPrice: number }[];
}

/** What a request still has to buy. */
export const shortageLines = (mr: Pick<MaterialRequest, 'lines'>): MaterialLine[] =>
  mr.lines
    // PRJ-05: a line consolidated into another purchase request is bought there.
    .filter((l) => !l.consolidatedInto && shortageOf(l) > 0)
    .map((l) => ({
      ...l,
      qty: shortageOf(l),
      inStock: undefined,
      issued: undefined,
      sources: undefined,
      substitute: undefined,
      original: undefined
    }));

/** A quote that prices every line in full. Replies recorded before prices were per line count as full. */
export const quoteComplete = (q: Pick<SupplierQuote, 'lines'>, lines: Pick<MaterialLine, 'id' | 'qty'>[]): boolean =>
  !q.lines || lines.every((l) => (q.lines?.find((x) => x.lineId === l.id)?.qty ?? 0) >= l.qty);

/**
 * The lines less what live orders of the RFQ already buy: an order rejected or cancelled is the only part awarded
 * again.
 */
export function remainingLines(rfq: Pick<Rfq, 'id'>, lines: MaterialLine[], orders: PurchaseOrder[]): MaterialLine[] {
  const bought = new Map<string, number>();
  orders
    .filter((o) => o.rfqId === rfq.id && o.status !== 'rejected' && o.status !== 'cancelled')
    .forEach((o) => {
      o.lines.forEach((l) => bought.set(l.id, (bought.get(l.id) ?? 0) + l.qty));
      o.shortClose?.lines.forEach((l) => bought.set(l.lineId, (bought.get(l.lineId) ?? 0) + l.qty));
    });
  return lines.map((l) => ({ ...l, qty: l.qty - (bought.get(l.id) ?? 0) })).filter((l) => l.qty > 0);
}

/** What the store set aside for a request from its own stock and has not issued yet. */
export const waitingToIssue = (mr: Pick<MaterialRequest, 'id' | 'lines'>, issuedBefore: boolean): MaterialLine[] =>
  mr.lines
    // Requests issued before part issues were counted went out whole.
    .map((l) => ({ ...l, qty: l.issued === undefined && issuedBefore ? 0 : (l.inStock ?? 0) - (l.issued ?? 0) }))
    .filter((l) => l.qty > 0);
