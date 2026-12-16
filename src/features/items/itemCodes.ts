import type { CatalogProduct, L } from '../../types/domain';
import type { InventoryItem } from '../../types/operations';
import { catalog } from '../../data/catalog';
import { inventory } from '../../data/inventory';
import { SKU_RULES } from '../../config/itemCodes';

/*
 * PRE-03: the shared item code (SKU) of the catalog and the store (backend PreSales/Support/ItemCodes.php). A code
 * names one item: a catalog material and the store item it is linked to share it, nothing else may. The shared
 * fields (code, name, brand, model, system) are kept the same on both; prices are not shared, and the unit and its
 * conversions stay on the store item.
 */

const lower = (s: string | undefined) => (s ?? '').trim().toLowerCase();

export function normalizeSku(sku: string | undefined | null): string | undefined {
  const code = (sku ?? '').trim().toUpperCase();
  return code || undefined;
}

export const SKU_PATTERN = /^[A-Za-z0-9._-]+$/;

/** The next code in the configured format: the prefix and the number after the highest one in use. */
export function nextSku(rules = SKU_RULES): string {
  let max = rules.start - 1;
  const prefix = rules.prefix.toUpperCase();
  for (const sku of [...inventory.map((i) => i.sku), ...catalog.map((p) => p.sku ?? '')]) {
    const code = sku.toUpperCase();
    const rest = code.slice(prefix.length);
    if (code.startsWith(prefix) && /^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  }
  return `${rules.prefix}${String(max + 1).padStart(rules.digits, '0')}`;
}

/** A code is free when no other material and no other store item has it (a linked pair shares its own). */
export function assertSkuFree(sku: string, materialId?: string, itemId?: string) {
  const code = sku.toUpperCase();
  if (
    catalog.some((p) => p.id !== materialId && p.sku?.toUpperCase() === code) ||
    // A store item's own barcode (STR-04) names it too.
    inventory.some((i) => i.id !== itemId && (i.sku.toUpperCase() === code || i.barcode?.toUpperCase() === code))
  )
    throw new Error('itemMaster.err.skuTaken');
}

/** The material linked to a store item. */
export const materialOfItem = (itemId: string) => catalog.find((p) => p.itemId === itemId);

/**
 * Each line with the code of its item: the catalog material it was taken from, else the store item with its model,
 * else the catalog material with its model. `keep` keeps a code the line has when nothing matches.
 */
export function stampSkus<T extends { model?: string; materialId?: string; sku?: string }>(
  lines: T[],
  keep = true
): T[] {
  return lines.map((l) => {
    if (l.model === undefined) return l;
    const model = lower(l.model);
    const sku =
      (l.materialId ? catalog.find((p) => p.id === l.materialId)?.sku : undefined) ??
      inventory.find((i) => lower(i.model) === model)?.sku ??
      catalog.find((p) => p.sku && lower(p.model) === model)?.sku ??
      (keep ? l.sku : undefined);
    const { sku: _old, ...rest } = l;
    void _old;
    return (sku ? { ...rest, sku } : rest) as T;
  });
}

function assertMaterialModelFree(brand: string, model: string, exceptId?: string) {
  if (catalog.some((p) => p.id !== exceptId && lower(p.brand) === lower(brand) && lower(p.model) === lower(model)))
    throw new Error('crmForms.blocked.modelExists');
}

/** The store item's code and shared fields on a material. */
export function copyItem(item: InventoryItem, m: CatalogProduct) {
  Object.assign(m, {
    sku: item.sku,
    name: { en: item.name.en, ar: item.name.ar || item.name.en },
    brand: item.brand,
    model: item.model,
    system: item.system
  });
}

/** Checks before a linked material changes: its model stays unique in the store, its code free. */
export function assertItemSync(m: Pick<CatalogProduct, 'id' | 'itemId' | 'sku'>, model: string) {
  if (!m.itemId) {
    if (m.sku) assertSkuFree(m.sku, m.id);
    return;
  }
  if (inventory.some((i) => i.id !== m.itemId && lower(i.model) === lower(model)))
    throw new Error('opsForms.item.err.model');
  if (m.sku) assertSkuFree(m.sku, m.id, m.itemId);
}

/** The shared fields of a linked material go to its store item. */
export function syncToItem(m: CatalogProduct) {
  const item = m.itemId ? inventory.find((i) => i.id === m.itemId) : undefined;
  if (!item) return;
  Object.assign(item, {
    sku: m.sku ?? item.sku,
    name: { ...m.name },
    brand: m.brand,
    model: m.model,
    system: m.system
  });
  m.sku ??= item.sku;
}

/** Checks before a store item changes: its linked material's brand and model stay unique, its code free. */
export function assertMaterialSync(item: Pick<InventoryItem, 'id' | 'brand' | 'model'>, sku: string) {
  const m = materialOfItem(item.id);
  if (m) assertMaterialModelFree(item.brand, item.model, m.id);
  assertSkuFree(sku, m?.id, item.id);
}

/** The shared fields of a store item go to its linked material. */
export function syncToMaterial(item: InventoryItem) {
  const m = materialOfItem(item.id);
  if (m) copyItem(item, m);
}

export { assertMaterialModelFree };

/** Links every unlinked material to the unlinked store item with its model (the same brand first). */
export function backfillLinks(): number {
  let linked = 0;
  for (const sameBrand of [true, false]) {
    const free = inventory.filter((i) => !materialOfItem(i.id));
    catalog
      .filter((p) => !p.itemId)
      .forEach((p) => {
        const k = free.findIndex(
          (i) => lower(i.model) === lower(p.model) && (!sameBrand || lower(i.brand) === lower(p.brand))
        );
        if (k < 0) return;
        p.itemId = free[k].id;
        p.sku = free[k].sku;
        free.splice(k, 1);
        linked += 1;
      });
  }
  return linked;
}

export interface ItemAlternative {
  itemId: string;
  sku: string;
  model: string;
  name: L;
  brand: string;
  note?: string;
}

/** Each model's approved alternatives that the store keeps (linked to a store item), for material request substitutes. */
export function alternativesByModel(): { model: string; alternatives: ItemAlternative[] }[] {
  return catalog.flatMap((m) => {
    const list = (m.alternatives ?? []).flatMap((a): ItemAlternative[] => {
      const alt = catalog.find((p) => p.id === a.materialId);
      const item = alt?.itemId ? inventory.find((i) => i.id === alt.itemId) : undefined;
      return item
        ? [
            {
              itemId: item.id,
              sku: item.sku,
              model: item.model,
              name: item.name,
              brand: item.brand,
              ...(a.note ? { note: a.note } : {})
            }
          ]
        : [];
    });
    return list.length ? [{ model: m.model, alternatives: list }] : [];
  });
}

/** The approved alternatives of one model, from the list above. */
export const alternativesFor = (
  rows: { model: string; alternatives: ItemAlternative[] }[] | undefined,
  model: string
) => rows?.find((r) => lower(r.model) === lower(model))?.alternatives ?? [];

/** Whether the store item with this model is an approved alternative of the item with that model. */
export const isApprovedAlternative = (forModel: string, model: string) =>
  alternativesFor(alternativesByModel(), forModel).some((a) => lower(a.model) === lower(model));
