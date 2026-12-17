import type { CatalogAlternative, CatalogProduct, L, SystemId } from '../../types/domain';
import type { InventoryItem } from '../../types/operations';
import { catalog } from '../../data/catalog';
import { inventory } from '../../data/inventory';
import { boqs, quotations } from '../../data/chain';
import { projects } from '../../data/projects';
import { materialRequests, purchaseOrders } from '../../data/procurement';
import { ALTERNATIVE_APPROVERS, MAX_ALTERNATIVES } from '../../config/itemCodes';
import { roleOfUser, seesCost } from '../../lib/permissions';
import { auditSensitive } from '../security/audit';
import { must } from '../engineUtils';
import { createInventoryItem } from '../store/engine';
export { alternativesByModel, alternativesFor, isApprovedAlternative, type ItemAlternative } from './itemCodes';
import {
  assertMaterialModelFree,
  assertSkuFree,
  copyItem,
  materialOfItem,
  nextSku,
  normalizeSku,
  stampSkus
} from './itemCodes';

/*
 * PRE-03: one item identity across the pre-sales catalog and the store (backend PreSales/Services/ItemMasterService):
 * the link review, links, counterparts created from either side, approved alternatives and the trace of one code.
 */

export interface ItemLinkRow {
  id: string;
  sku?: string;
  system: SystemId;
  name: L;
  brand: string;
  model: string;
}

export interface ItemLinkReview {
  materials: ItemLinkRow[];
  items: ItemLinkRow[];
  /** Pairs with the same model, to link. */
  suggestions: { materialId: string; itemId: string }[];
}

export interface ItemTrace {
  sku: string;
  materialId?: string;
  itemId?: string;
  boqs: string[];
  quotations: string[];
  projects: string[];
  materialRequests: string[];
  purchaseOrders: string[];
}

const lower = (s: string) => s.trim().toLowerCase();
const materialOf = (id: string) =>
  must(
    catalog.find((p) => p.id === id),
    'Material'
  );
const itemOf = (id: string) =>
  must(
    inventory.find((i) => i.id === id),
    'Item'
  );

/** The unlinked materials and store items, and the pairs with the same model to link. */
export function itemLinkReview(): ItemLinkReview {
  const materials = catalog.filter((p) => !p.itemId);
  const items = inventory.filter((i) => !materialOfItem(i.id)).sort((a, b) => a.sku.localeCompare(b.sku));
  const row = (r: ItemLinkRow): ItemLinkRow => ({
    id: r.id,
    ...(r.sku ? { sku: r.sku } : {}),
    system: r.system,
    name: r.name,
    brand: r.brand,
    model: r.model
  });
  return {
    materials: materials.map(row),
    items: items.map(row),
    suggestions: materials.flatMap((m) => {
      const item = items.find((i) => lower(i.model) === lower(m.model));
      return item ? [{ materialId: m.id, itemId: item.id }] : [];
    })
  };
}

/** Links a material to a store item (it takes the item's code and shared fields), or unlinks it (itemId null). */
export function linkItem(materialId: string, itemId: string | null, actorId: string): CatalogProduct {
  const m = materialOf(materialId);
  if (itemId === null) {
    if (!m.itemId) throw new Error('itemMaster.err.notLinked');
    delete m.itemId;
    delete m.sku;
    auditSensitive(actorId, 'procurement', 'unlinked catalog item', m.id);
    return m;
  }
  const item = itemOf(itemId);
  if (m.itemId || materialOfItem(item.id)) throw new Error('itemMaster.err.linked');
  assertMaterialModelFree(item.brand, item.model, m.id);
  m.itemId = item.id;
  copyItem(item, m);
  auditSensitive(actorId, 'procurement', `linked catalog item to store item ${item.sku}`, m.id);
  return m;
}

/** The store item of an unlinked material, with its code (else the one given, else a new one) and shared fields. */
export function createItemFromMaterial(
  materialId: string,
  input: { sku?: string; minStock?: number; serialized?: boolean; unit?: string },
  actorId: string
): InventoryItem {
  const m = materialOf(materialId);
  if (m.itemId) throw new Error('itemMaster.err.linked');
  const sku = m.sku ?? normalizeSku(input.sku) ?? nextSku();
  const item = createInventoryItem(
    {
      sku,
      name: m.name.en,
      system: m.system,
      brand: m.brand,
      model: m.model,
      unitCost: m.unitCost,
      minStock: Number(input.minStock ?? 0),
      serialized: Boolean(input.serialized),
      unit: input.unit
    },
    m.id
  );
  item.name = { ...m.name };
  m.itemId = item.id;
  m.sku = item.sku;
  auditSensitive(actorId, 'procurement', `created store item ${item.sku} from catalog item`, item.id);
  return item;
}

/** The catalog material of an unlinked store item, with its code and shared fields; its cost is the item's. */
export function createMaterialFromItem(
  itemId: string,
  input: { unitCost?: number; spec?: string },
  actorId: string
): CatalogProduct {
  const item = itemOf(itemId);
  if (materialOfItem(item.id)) throw new Error('itemMaster.err.linked');
  assertMaterialModelFree(item.brand, item.model);
  assertSkuFree(item.sku, undefined, item.id);
  const role = roleOfUser(actorId);
  const cost = input.unitCost !== undefined && role && seesCost(role) ? Number(input.unitCost) : item.unitCost;
  if (!(cost > 0)) throw new Error('crmForms.blocked.unitCost');
  const m: CatalogProduct = {
    id: `p-${catalog.length + 1}`,
    system: item.system,
    name: item.name,
    brand: item.brand,
    model: item.model,
    unitCost: cost,
    itemId: item.id,
    ...(input.spec?.trim() ? { spec: input.spec.trim() } : {})
  };
  copyItem(item, m);
  catalog.unshift(m);
  auditSensitive(actorId, 'procurement', `created catalog item from store item ${item.sku}`, m.id);
  return m;
}

/**
 * The approved alternatives of a material: other catalog items, each with a note; who approved it and when are
 * recorded when it is added and kept while it stays. Only the configured approvers.
 */
export function saveAlternatives(
  materialId: string,
  list: { materialId: string; note?: string }[],
  actorId: string
): CatalogProduct {
  if (!ALTERNATIVE_APPROVERS.includes(roleOfUser(actorId) ?? '')) throw new Error('common.forbiddenAction');
  const m = materialOf(materialId);
  const ids = list.map((a) => a.materialId);
  if (ids.length > MAX_ALTERNATIVES) throw new Error('itemMaster.err.tooMany');
  if (ids.includes(m.id)) throw new Error('itemMaster.err.self');
  if (new Set(ids).size !== ids.length) throw new Error('itemMaster.err.duplicate');
  if (!ids.every((id) => catalog.some((p) => p.id === id))) throw new Error('itemMaster.err.unknown');
  const at = new Date().toISOString();
  const alternatives: CatalogAlternative[] = list.map((a) => {
    const kept = m.alternatives?.find((x) => x.materialId === a.materialId);
    const note = a.note?.trim();
    return {
      materialId: a.materialId,
      ...(note ? { note } : {}),
      approvedBy: kept?.approvedBy ?? actorId,
      approvedAt: kept?.approvedAt ?? at
    };
  });
  if (alternatives.length) m.alternatives = alternatives;
  else delete m.alternatives;
  auditSensitive(actorId, 'procurement', 'approved alternatives of a catalog item', m.id);
  return m;
}

/** One item end to end: its catalog and store records and the documents whose lines carry its code. */
export function traceItem(code: string): ItemTrace {
  const sku = normalizeSku(code);
  const m = sku ? catalog.find((p) => p.sku?.toUpperCase() === sku) : undefined;
  const item = sku ? inventory.find((i) => i.sku.toUpperCase() === sku) : undefined;
  if (!m && !item) throw new Error('common.notFound');
  const found = (m?.sku ?? item?.sku) as string;
  // Lines saved before codes were carried get theirs worked out the same way (as the backend stamps them on save).
  const has = (lines: { sku?: string; model?: string; materialId?: string }[] | undefined) =>
    stampSkus(lines ?? []).some((l) => l.sku === found);
  const codes = (rows: { code: string }[]) => [...new Set(rows.map((r) => r.code))].sort();
  return {
    sku: found,
    ...(m ? { materialId: m.id } : {}),
    ...(item ? { itemId: item.id } : {}),
    boqs: codes(boqs.filter((b) => has(b.items))),
    quotations: codes(quotations.filter((q) => has(q.items))),
    projects: codes(projects.filter((p) => has(p.boqItems))),
    materialRequests: codes(materialRequests.filter((r) => has(r.lines))),
    purchaseOrders: codes(purchaseOrders.filter((o) => has(o.lines)))
  };
}
