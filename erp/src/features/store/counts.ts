import { inventory } from '../../data/inventory';
import { stockAdjustments, stockCounts } from '../../data/procurement';
import { nextCode } from '../../data/settings';
import { warehouses } from '../../data/suppliers';
import { stockCountKinds, type StockAdjustment, type StockCount, type StockCountKind } from '../../types/operations';
import { must, nextSerial } from '../engineUtils';
import { adjustmentSerials, requestStockAdjustment } from './engine';
import { qtyOf } from './quantity';
import { assertQtyFor } from './stockQty';

const now = () => new Date().toISOString();
const countOf = (id: string) =>
  must(
    stockCounts.find((c) => c.id === id),
    'Count'
  );
const itemOf = (id: string) =>
  must(
    inventory.find((i) => i.id === id),
    'Item'
  );
function assertOpen(c: StockCount) {
  if (c.status !== 'open') throw new Error('proc.rules.alreadyDecided');
}

/**
 * STR-03: counting a warehouse. A full count takes every item, a cycle count the items chosen, a blind count hides
 * the books from whoever counts until it is submitted. As the backend's StockCountService.
 */
export function startStockCount(
  input: { warehouseId: string; kind: StockCountKind; itemIds?: string[] },
  by: string
): StockCount {
  if (!warehouses.some((w) => w.id === input.warehouseId && w.active !== false)) throw new Error('Warehouse not found');
  if (!stockCountKinds.includes(input.kind)) throw new Error('validation.required');
  if (stockCounts.some((c) => c.warehouseId === input.warehouseId && c.status === 'open'))
    throw new Error('store.count.err.open');
  const ids = [...new Set(input.itemIds ?? [])];
  if (input.kind === 'cycle' && !ids.length) throw new Error('store.count.err.items');
  const items = input.kind !== 'full' && ids.length ? ids.map(itemOf) : inventory;
  const count: StockCount = {
    id: `cnt-${nextSerial()}`,
    code: nextCode('stockCount'),
    warehouseId: input.warehouseId,
    kind: input.kind,
    status: 'open',
    lines: [...items]
      .sort((a, b) => a.sku.localeCompare(b.sku))
      .map((i) => ({ itemId: i.id, model: i.model, name: i.name, bookQty: qtyOf(i.stock[input.warehouseId] ?? 0) })),
    startedBy: by,
    startedAt: now()
  };
  stockCounts.unshift(count);
  return count;
}

/** What was counted so far; a line counted again takes the new figure. */
export function recordStockCount(
  id: string,
  lines: { itemId: string; countedQty: number; serials?: string[] }[]
): StockCount {
  const count = countOf(id);
  assertOpen(count);
  lines.forEach((l) => {
    const line = count.lines.find((x) => x.itemId === l.itemId);
    if (!line) throw new Error('store.count.err.notInCount');
    line.countedQty = assertQtyFor(itemOf(l.itemId), Number(l.countedQty), true);
    if (l.serials?.length) line.serials = l.serials;
  });
  return count;
}

/**
 * Every line counted; each difference goes for approval (never by whoever counted) against the books when the count
 * started, so what moved since stays moved.
 */
export function submitStockCount(id: string, by: string): StockCount {
  const count = countOf(id);
  assertOpen(count);
  if (count.lines.some((l) => l.countedQty === undefined)) throw new Error('store.count.err.incomplete');
  const differ = count.lines.filter((l) => l.countedQty !== l.bookQty);
  if (
    stockAdjustments.some(
      (a) => a.status === 'pending' && a.warehouseId === count.warehouseId && differ.some((l) => l.itemId === a.itemId)
    )
  )
    throw new Error('opsForms.count.err.pending');
  const codes = differ.map((l) => {
    const item = itemOf(l.itemId);
    const serials = adjustmentSerials(item, count.warehouseId, qtyOf(l.countedQty! - l.bookQty!), l.serials);
    const adjustment: StockAdjustment = {
      id: `adj-${nextSerial()}`,
      code: nextCode('stockAdjustment'),
      itemId: item.id,
      warehouseId: count.warehouseId,
      bookQty: l.bookQty!,
      countedQty: l.countedQty!,
      reason: `Count ${count.code} (${count.kind})`,
      ...(serials.length ? { serials } : {}),
      status: 'pending',
      requestedBy: by,
      requestedAt: now()
    };
    stockAdjustments.unshift(adjustment);
    return adjustment.code;
  });
  Object.assign(count, { status: 'submitted', submittedBy: by, submittedAt: now(), adjustments: codes });
  return count;
}

/** STR-05: a remnant too short to use is scrapped by a count, approved like any other. */
export function scrapRemnant(itemId: string, remnantId: string, reason: string, by: string): StockAdjustment {
  const item = itemOf(itemId);
  const r = (item.remnants ?? []).find((x) => x.id === remnantId);
  if (!r) throw new Error('store.remnant.err.none');
  if (reason.trim().length < 3) throw new Error('opsForms.count.err.reason');
  const book = qtyOf(item.stock[r.warehouseId] ?? 0);
  return requestStockAdjustment(
    {
      itemId,
      warehouseId: r.warehouseId,
      countedQty: qtyOf(book - r.length),
      reason,
      remnant: { id: remnantId, scrap: true }
    },
    by
  );
}

/** The line without the book quantity, so a blind count is not led by it. */
function withoutBook(line: StockCount['lines'][number]) {
  const copy = { ...line };
  delete copy.bookQty;
  return copy;
}

/** A blind count shows no books while it is open. */
export const stockCountView = (c: StockCount): StockCount =>
  c.kind === 'blind' && c.status === 'open' ? { ...c, lines: c.lines.map(withoutBook) } : c;
