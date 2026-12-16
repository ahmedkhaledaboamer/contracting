import type { Allocation, InventoryItem, LotQty, StockLot, StockReturn, WarehouseId } from '../../types/operations';
import { stockLots, stockReturns } from '../../data/procurement';
import { localToday } from '../service/amcTerms';
import { qtyOf } from './quantity';
import { cleanLots, fefoPick, isExpired, sumLots as sum } from './lotRules';
import { trackingOf } from './tracking';

export { cleanLots, fefoPick, isExpired };

/*
 * STR-04: batch (lot) tracking of an item flagged lot-tracked. A receipt names the lot of every unit (with an expiry
 * date when it has one); the balance is kept per lot and warehouse. What leaves names its lots, or takes them first
 * expiry first out (FEFO), then first in (FIFO); never more than a lot holds, and an issue never takes an expired lot.
 * Stock from before lots were kept leaves without one. As the backend's Procurement/Support/Lots.php.
 */

/** Expiry first (none last), then first in, then by number. */
const fefo = (a: StockLot, b: StockLot) =>
  (a.expiry ?? '9999-12-31').localeCompare(b.expiry ?? '9999-12-31') ||
  a.receivedAt.localeCompare(b.receivedAt) ||
  a.lot.localeCompare(b.lot);

/** The lots of an item in a warehouse with something in them, FEFO order. */
export const lotsHere = (itemId: string, warehouseId: WarehouseId) =>
  stockLots.filter((l) => l.itemId === itemId && l.warehouseId === warehouseId && l.qty > 0).sort(fefo);

/**
 * The lots of one received line: every unit in a lot, and a lot keeps one expiry date (every lot has one when the
 * item tracks batches with expiry).
 */
export function receivedLots(item: InventoryItem, given: LotQty[] | undefined, qty: number): LotQty[] {
  if (!item.lotTracked) return [];
  const lots = cleanLots(given);
  if (sum(lots) !== qtyOf(qty)) throw new Error('proc.lot.count');
  // A batch-with-expiry item takes the expiry date of every lot it receives.
  const expiryRequired = trackingOf(item) === 'batchExpiry';
  lots.forEach((l) => {
    if (expiryRequired && !l.expiry) throw new Error('proc.lot.expiryRequired');
    const known = stockLots.find((x) => x.itemId === item.id && x.lot === l.lot && x.expiry);
    if (known && l.expiry && known.expiry !== l.expiry) throw new Error('proc.lot.expiryMismatch');
  });
  return lots;
}

/** The first lots up to a quantity (what is left of a receipt after part of it went back). */
export function lotsUpTo(lots: LotQty[], qty: number): LotQty[] {
  const out: LotQty[] = [];
  let left = qty;
  for (const l of lots) {
    const take = qtyOf(Math.min(l.qty, left));
    if (take <= 0) break;
    out.push({ ...l, qty: take });
    left = qtyOf(left - take);
  }
  return out;
}

/** FEFO: the lots a quantity would take, without taking them. An issue passes over expired lots. */
export const suggestLots = (itemId: string, warehouseId: WarehouseId, qty: number, issue = true): LotQty[] =>
  fefoPick(lotsHere(itemId, warehouseId), qty, issue);

/**
 * Which lots a quantity leaving a warehouse takes (checked, nothing changes): those named, then FEFO for the rest,
 * then stock from before lots were kept. Call it before the balance drops.
 */
export function planLots(
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  given: LotQty[] | undefined,
  issue: boolean
): LotQty[] {
  if (!item.lotTracked) return [];
  const named = cleanLots(given);
  if (sum(named) > qty) throw new Error('proc.lot.count');
  const here = lotsHere(item.id, warehouseId);
  const unmarked = qtyOf((item.stock[warehouseId] ?? 0) - here.reduce((s, l) => s + l.qty, 0));
  const today = localToday();
  const taken = new Map<string, number>();
  named.forEach((g) => {
    const l = here.find((x) => x.lot === g.lot);
    if (!l) throw new Error('proc.lot.notInStock');
    if (g.qty > l.qty) throw new Error('proc.lot.notEnough');
    if (issue && isExpired(l, today)) throw new Error('proc.lot.expired');
    taken.set(l.lot, g.qty);
  });
  let rest = qtyOf(qty - sum(named));
  for (const l of here) {
    if (rest <= 0) break;
    if (issue && isExpired(l, today)) continue;
    const take = qtyOf(Math.min(l.qty - (taken.get(l.lot) ?? 0), rest));
    if (take > 0) {
      taken.set(l.lot, qtyOf((taken.get(l.lot) ?? 0) + take));
      rest = qtyOf(rest - take);
    }
  }
  if (rest > unmarked) throw new Error('proc.lot.notEnough');
  return [...taken].map(([lot, q]) => {
    const expiry = here.find((x) => x.lot === lot)?.expiry;
    return { lot, qty: q, ...(expiry ? { expiry } : {}) };
  });
}

/**
 * The lots to name first for a quantity going back to the supplier: those received on the order, as far as the
 * warehouse still holds them, in FEFO order; planLots then goes on FEFO for the rest. As the backend's Lots::preferring.
 */
export function preferringLots(
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  received: LotQty[]
): LotQty[] {
  if (!item.lotTracked) return [];
  const mine = new Map(cleanLots(received).map((l) => [l.lot, l.qty]));
  const out: LotQty[] = [];
  let left = qty;
  for (const l of lotsHere(item.id, warehouseId)) {
    if (left <= 0) break;
    const take = qtyOf(Math.min(l.qty, mine.get(l.lot) ?? 0, left));
    if (take > 0) {
      out.push({ lot: l.lot, qty: take });
      left = qtyOf(left - take);
    }
  }
  return out;
}

/** Takes planned lots out of a warehouse. */
export function takeLots(item: InventoryItem, warehouseId: WarehouseId, lots: LotQty[]) {
  lots.forEach((t) => {
    const l = stockLots.find((x) => x.itemId === item.id && x.warehouseId === warehouseId && x.lot === t.lot);
    if (l) l.qty = qtyOf(l.qty - t.qty);
  });
}

/** Plans and takes in one step (when nothing else can fail after it). */
export function takeOut(
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  given: LotQty[] | undefined,
  issue: boolean
): LotQty[] {
  const lots = planLots(item, warehouseId, qty, given, issue);
  takeLots(item, warehouseId, lots);
  return lots;
}

/** Puts lots into a warehouse; a lot keeps the expiry it came with. */
export function putLots(item: InventoryItem, warehouseId: WarehouseId, given: LotQty[] = [], qty?: number): LotQty[] {
  if (!item.lotTracked) return [];
  const lots = cleanLots(given);
  if (qty !== undefined && sum(lots) > qtyOf(qty)) throw new Error('proc.lot.count');
  lots.forEach((g) => {
    const l = stockLots.find((x) => x.itemId === item.id && x.warehouseId === warehouseId && x.lot === g.lot);
    if (l) Object.assign(l, { qty: qtyOf(l.qty + g.qty), ...(l.expiry || !g.expiry ? {} : { expiry: g.expiry }) });
    else
      stockLots.push({
        itemId: item.id,
        warehouseId,
        lot: g.lot,
        qty: g.qty,
        ...(g.expiry ? { expiry: g.expiry } : {}),
        receivedAt: new Date().toISOString()
      });
  });
  return lots;
}

/**
 * The lots going back from a project: among those issued on the line, less what other returns already named; none
 * named, the issue's own lots in order.
 */
export function returnLots(a: Allocation, model: string, qty: number, given?: LotQty[]): LotQty[] {
  const line = a.lines.find((l) => l.model === model);
  const issued = new Map((line?.lots ?? []).map((l) => [l.lot, l.qty]));
  if (!line || issued.size === 0) return [];
  stockReturns
    .filter((r: StockReturn) => r.allocationId === a.id && r.model === model && r.status !== 'rejected')
    .flatMap((r) => r.lots ?? [])
    .forEach((l) => issued.set(l.lot, qtyOf((issued.get(l.lot) ?? 0) - l.qty)));
  let lots = cleanLots(given);
  if (lots.length === 0) {
    let left = qty;
    lots = [];
    issued.forEach((q, lot) => {
      const take = qtyOf(Math.min(q, left));
      if (take > 0) {
        lots.push({ lot, qty: take });
        left = qtyOf(left - take);
      }
    });
  }
  if (sum(lots) > qty) throw new Error('proc.lot.count');
  if (lots.some((g) => g.qty > (issued.get(g.lot) ?? 0))) throw new Error('proc.lot.notIssued');
  const expiry = new Map((line.lots ?? []).map((l) => [l.lot, l.expiry]));
  return lots.map((g) => ({ lot: g.lot, qty: g.qty, ...(expiry.get(g.lot) ? { expiry: expiry.get(g.lot) } : {}) }));
}

/** Per item, every lot with something in it, by warehouse then FEFO (as the inventory list shows it). */
export const lotBalances = (itemId: string): (LotQty & { warehouseId: WarehouseId })[] =>
  stockLots
    .filter((l) => l.itemId === itemId && l.qty > 0)
    .sort((a, b) => a.warehouseId.localeCompare(b.warehouseId) || fefo(a, b))
    .map(({ warehouseId, lot, qty, expiry }) => ({ warehouseId, lot, qty, ...(expiry ? { expiry } : {}) }));
