import type { LotQty } from '../../types/operations';
import { localToday } from '../service/amcTerms';
import { qtyOf } from './quantity';

/* STR-04: the lot rules that need no records, for the store engine and the screens alike (see lots.ts). */

export const sumLots = (lots: LotQty[]) => qtyOf(lots.reduce((s, l) => s + l.qty, 0));

/** Lot numbers trimmed and upper-cased; the same lot given twice is added up; empty or zero rows dropped. */
export function cleanLots(given: LotQty[] = []): LotQty[] {
  const out = new Map<string, LotQty>();
  given.forEach((g) => {
    const lot = String(g.lot ?? '')
      .trim()
      .toUpperCase();
    const qty = qtyOf(Number(g.qty) || 0);
    if (!lot || qty <= 0) return;
    const had = out.get(lot);
    const expiry = g.expiry?.trim() || had?.expiry;
    out.set(lot, { lot, qty: qtyOf((had?.qty ?? 0) + qty), ...(expiry ? { expiry } : {}) });
  });
  return [...out.values()];
}

export const isExpired = (l: Pick<LotQty, 'expiry'>, today = localToday()) => Boolean(l.expiry && l.expiry < today);

/** FEFO over lots already in FEFO order (as the inventory list gives them): what a quantity would take. */
export function fefoPick(lots: LotQty[], qty: number, issue = true, today = localToday()): LotQty[] {
  const out: LotQty[] = [];
  let left = qty;
  for (const l of lots) {
    if (left <= 0) break;
    if (issue && isExpired(l, today)) continue;
    const take = qtyOf(Math.min(l.qty, left));
    out.push({ lot: l.lot, qty: take, ...(l.expiry ? { expiry: l.expiry } : {}) });
    left = qtyOf(left - take);
  }
  return out;
}

/**
 * The lots an issue may offer: those in the store it leaves from (a purchase order's receiving store, a material
 * request's reserving store); every store when it is not known.
 */
export const lotsForIssue = <T extends { warehouseId: string }>(lots: T[], warehouseId?: string): T[] =>
  warehouseId ? lots.filter((x) => x.warehouseId === warehouseId) : lots;

/** The store a material request's model leaves from: where its open reservation is (the first, if several). */
export const reservedWarehouse = (
  rows: { mrId: string; model: string; warehouseId: string }[],
  mrId: string,
  model: string
): string | undefined =>
  rows.find((r) => r.mrId === mrId && r.model.toLowerCase() === model.toLowerCase())?.warehouseId;
