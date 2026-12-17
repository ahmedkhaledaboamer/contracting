import { fixedLists } from '../../data/settingsStore';
import type { InventoryItem } from '../../types/operations';
import { nextSerial } from '../engineUtils';
import { cuttableIn, itemDecimalsIn, places, qtyOf } from './quantity';

/*
 * STR-05: stock quantities in the engines: decimals as the item's unit allows (Settings › Fixed lists › Units), and
 * remnants of cable and pipe. A cut is taken from a remnant (a roll already opened) or from full rolls, whose rest
 * becomes a remnant; a remnant too short to use is scrapped by a count. As the backend's Support/Quantity and
 * Support/Remnants.
 */

export const cuttable = (item: Pick<InventoryItem, 'unit' | 'purchaseFactor'>) => cuttableIn(fixedLists.units, item);

/**
 * A quantity of this item: above zero (or zero, for a count), whole for a tracked item, and with no more decimal
 * places than its unit allows.
 */
export function assertQtyFor(item: Pick<InventoryItem, 'unit' | 'serialized'>, qty: number, zero = false): number {
  if (!Number.isFinite(qty) || qty < 0 || (!zero && qty === 0)) throw new Error('proc.stock.invalidQty');
  if (places(qty) > itemDecimalsIn(fixedLists.units, item)) throw new Error('store.qty.err.decimals');
  return qtyOf(qty);
}

export const remnantsIn = (item: InventoryItem, warehouseId: string) =>
  (item.remnants ?? []).filter((r) => r.warehouseId === warehouseId);

/** Whether the cut can be made, without making it. */
export function planCut(item: InventoryItem, warehouseId: string, qty: number, remnantId?: string) {
  if (remnantId) {
    const r = remnantsIn(item, warehouseId).find((x) => x.id === remnantId);
    if (!r) throw new Error('store.remnant.err.none');
    if (r.length < qty) throw new Error('store.remnant.err.short');
    return;
  }
  const factor = item.purchaseFactor ?? 1;
  const loose = remnantsIn(item, warehouseId).reduce((s, r) => s + r.length, 0);
  const full = Math.floor(((item.stock[warehouseId] ?? 0) - loose) / factor + 1e-9);
  if (Math.ceil(qty / factor - 1e-9) > full) throw new Error('store.remnant.err.noRoll');
}

const piece = (warehouseId: string, length: number, ref: string) => ({
  id: `rem-${nextSerial()}`,
  warehouseId,
  length,
  ref,
  at: new Date().toISOString()
});

/** Takes the length from the remnant, or from full rolls whose rest becomes a remnant. */
export function cutRemnant(
  item: InventoryItem,
  warehouseId: string,
  qty: number,
  remnantId: string | undefined,
  ref: string
) {
  planCut(item, warehouseId, qty, remnantId);
  let all = [...(item.remnants ?? [])];
  if (remnantId)
    all = all
      .map((r) => (r.id === remnantId ? { ...r, length: qtyOf(r.length - qty) } : r))
      .filter((r) => r.length > 0);
  else {
    const factor = item.purchaseFactor ?? 1;
    const rest = qtyOf(Math.ceil(qty / factor - 1e-9) * factor - qty);
    if (rest > 0) all.push(piece(warehouseId, rest, ref));
  }
  item.remnants = all.length ? all : undefined;
}

/** What arrives that is not whole rolls is a remnant in the receiving store. */
export function receiveRemnant(item: InventoryItem, warehouseId: string, qty: number, ref: string) {
  const rest = qtyOf(qty % (item.purchaseFactor ?? 1));
  if (rest > 0) item.remnants = [...(item.remnants ?? []), piece(warehouseId, rest, ref)];
}

export function scrapRemnantOf(item: InventoryItem, remnantId: string) {
  const left = (item.remnants ?? []).filter((r) => r.id !== remnantId);
  item.remnants = left.length ? left : undefined;
}
