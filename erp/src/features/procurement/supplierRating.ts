import { goodsReceipts, purchaseOrders, rfqs, supplierReturns } from '../../data/procurement';
import type { Supplier, SupplierRatingBasis } from '../../types/operations';

/** PRE-01: how much on-time delivery, quality (goods sent back) and price count in the rating, as the backend. */
export const RATING_WEIGHTS = { onTime: 50, quality: 30, price: 20 } as const;

const day = (iso: string) => iso.slice(0, 10);
const pct = (x: number | undefined) => (x === undefined ? null : Math.round(x * 100));

/**
 * PRE-01: a supplier's rating (1–5) worked out from what it did: orders delivered by the date promised, goods sent
 * back for quality, and how its quotes compared with the cheapest. One with no history keeps the rating it was given.
 */
export function supplierRatingBasis(
  s: Pick<Supplier, 'id' | 'rating'>,
  today = new Date().toISOString()
): SupplierRatingBasis {
  const mine = purchaseOrders.filter((po) => po.supplierId === s.id && po.status === 'approved' && !po.migrated);
  // Due: delivered, or promised for a day already past.
  const due = mine.filter((po) => po.delivery === 'delivered' || day(po.eta) < day(today));
  const onTime = due.filter((po) => {
    const dates = [
      ...goodsReceipts.filter((g) => g.poId === po.id).map((g) => g.date),
      ...(po.siteReceipt?.deliveries ?? []).map((d) => d.at)
    ].map(day);
    return po.delivery === 'delivered' && dates.length > 0 && dates.sort()[dates.length - 1] <= day(po.eta);
  }).length;
  const received = mine.reduce((sum, po) => sum + po.lines.reduce((n, l) => n + (l.received ?? 0), 0), 0);
  const sentBack = supplierReturns
    .filter((r) => r.supplierId === s.id && r.status === 'approved')
    .reduce((sum, r) => sum + r.lines.reduce((n, l) => n + l.qty, 0), 0);
  const prices = rfqs.flatMap((rfq) => {
    const priced = rfq.quotes.filter((q) => q.price > 0);
    const own = priced.find((q) => q.supplierId === s.id);
    return own && priced.length >= 2 ? [Math.min(...priced.map((q) => q.price)) / own.price] : [];
  });
  const factors: Partial<Record<keyof typeof RATING_WEIGHTS, number>> = {
    ...(due.length ? { onTime: onTime / due.length } : {}),
    ...(received > 0 ? { quality: Math.max(0, 1 - sentBack / received) } : {}),
    ...(prices.length ? { price: prices.reduce((a, b) => a + b, 0) / prices.length } : {})
  };
  const keys = Object.keys(factors) as (keyof typeof RATING_WEIGHTS)[];
  const weight = keys.reduce((sum, k) => sum + RATING_WEIGHTS[k], 0);
  const score = weight > 0 ? keys.reduce((sum, k) => sum + factors[k]! * RATING_WEIGHTS[k], 0) / weight : undefined;
  const quality = pct(factors.quality);
  return {
    rating: score === undefined ? s.rating : Math.round((1 + 4 * score) * 10) / 10,
    onTime: pct(factors.onTime),
    rejects: quality === null ? null : 100 - quality,
    price: pct(factors.price),
    orders: mine.length
  };
}

/** The supplier as listed: its rating worked out from its record. */
export const ratedSupplier = (s: Supplier): Supplier => {
  const ratingBasis = supplierRatingBasis(s);
  return { ...s, rating: ratingBasis.rating, ratingBasis };
};
