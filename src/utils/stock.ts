import type { InventoryItem, WarehouseId } from '../types/operations';

export const totalStock = (i: InventoryItem) => Object.values(i.stock).reduce((s, n) => s + n, 0);
export const isLowStock = (i: InventoryItem) => totalStock(i) < i.minStock;
export const stockValue = (i: InventoryItem) => totalStock(i) * i.unitCost;
export const warehouseValue = (rows: InventoryItem[], w: WarehouseId) =>
  rows.reduce((s, i) => s + (i.stock[w] ?? 0) * i.unitCost, 0);

const sum = (by?: Record<WarehouseId, number>) => Object.values(by ?? {}).reduce((s, n) => s + n, 0);
/** Received, not approved by Technical yet: not part of the stock. */
export const quarantined = (i: InventoryItem) => sum(i.quarantine);
/** Set aside for projects: on hand, but nobody else's. */
export const reservedStock = (i: InventoryItem) => sum(i.reserved);
export const availableStock = (i: InventoryItem) => Math.max(0, totalStock(i) - reservedStock(i));

export const agingBuckets = ['0-30', '31-90', '91-180', '180+'] as const;

export function agingBucket(i: InventoryItem): (typeof agingBuckets)[number] {
  const days = (Date.now() - new Date(i.lastMovement).getTime()) / 86_400_000;
  return days <= 30 ? '0-30' : days <= 90 ? '31-90' : days <= 180 ? '91-180' : '180+';
}

/* ---------- inventory valuation report (proposal p.13) ---------- */

/** One item in one warehouse: quantity × unit cost (AED). `low` is the item's minimum-stock flag across warehouses. */
export interface ValuationRow {
  id: string;
  itemId: string;
  sku: string;
  name: InventoryItem['name'];
  system: InventoryItem['system'];
  warehouseId: WarehouseId;
  qty: number;
  unitCost: number;
  value: number;
  low: boolean;
}

/** Item × warehouse rows. Warehouses without the item are left out; an item with no stock at all keeps one zero row. */
export function valuationRows(items: InventoryItem[]): ValuationRow[] {
  return items.flatMap((item) => {
    const low = isLowStock(item);
    const warehouseIds = Object.keys(item.stock);
    const held = warehouseIds.filter((w) => item.stock[w] > 0);
    return (held.length ? held : warehouseIds.slice(0, 1)).map((w) => ({
      id: `${item.id}-${w}`,
      itemId: item.id,
      sku: item.sku,
      name: item.name,
      system: item.system,
      warehouseId: w,
      qty: item.stock[w],
      unitCost: item.unitCost,
      value: item.stock[w] * item.unitCost,
      low
    }));
  });
}

export interface ValuationTotals {
  total: number;
  qty: number;
  byWarehouse: Partial<Record<WarehouseId, number>>;
  bySystem: Partial<Record<InventoryItem['system'], number>>;
  /** Items (not rows) under their minimum stock. */
  lowItems: number;
}

export function valuationTotals(rows: ValuationRow[]): ValuationTotals {
  const totals: ValuationTotals = { total: 0, qty: 0, byWarehouse: {}, bySystem: {}, lowItems: 0 };
  rows.forEach((r) => {
    totals.total += r.value;
    totals.qty += r.qty;
    totals.byWarehouse[r.warehouseId] = (totals.byWarehouse[r.warehouseId] ?? 0) + r.value;
    totals.bySystem[r.system] = (totals.bySystem[r.system] ?? 0) + r.value;
  });
  totals.lowItems = new Set(rows.filter((r) => r.low).map((r) => r.itemId)).size;
  return totals;
}
