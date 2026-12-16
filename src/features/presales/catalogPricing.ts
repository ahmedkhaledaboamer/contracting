import type { BoqItem, CatalogPriceChange, CatalogPricingMode, CatalogProduct } from '../../types/domain';
import { businessDay } from '../../utils/periods';
import { nextSerial } from '../engineUtils';

/*
 * PRE-02: a catalog item's prices, kept apart from one another (cost, reference price, selling price, installation
 * and programming cost), how a new BOQ line takes its defaults from them, and the history of every price change.
 * Saved BOQ lines and quotations keep their own copy, so a price change never reaches them (PRE-02-AC01).
 * Same rules as the API's PreSales/Support/CatalogPricing.php.
 */

export const PRICING_MODES: CatalogPricingMode[] = ['fixed', 'costPlus', 'custom'];

/** The highest line margin a BOQ takes (config presales.boq.max_margin). */
export const MAX_LINE_MARGIN = 200;

/** The standard margin of a new BOQ line and the standard service shares of the material cost. */
export const STANDARD_LINE_MARGIN = 28;
export const SERVICE_RATIOS = { labor: 0.12, programming: 0.05, other: 0.03 };

export type PriceField = CatalogPriceChange['field'];
export const PRICE_FIELDS: PriceField[] = [
  'unitCost',
  'referencePrice',
  'sellingPrice',
  'pricingMode',
  'marginPercent',
  'installCost',
  'programmingCost'
];

/** The prices beside the cost, which only roles that see costs read and change. */
export const CATALOG_PRICE_KEYS = [
  'referencePrice',
  'sellingPrice',
  'pricingMode',
  'marginPercent',
  'installCost',
  'programmingCost'
] as const;

/** The prices a change may carry: a number, a mode, or null to clear one. */
export type PriceChanges = Partial<Record<PriceField, number | string | null>>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The pricing as it would be after the changes: a fixed price needs a selling price not below cost. */
export function assertPricing(next: PriceChanges) {
  const mode = next.pricingMode ?? null;
  if (mode !== null && !PRICING_MODES.includes(mode as CatalogPricingMode)) throw new Error('presales.pricing.mode');
  if (mode === 'fixed') {
    if (!(Number(next.sellingPrice ?? 0) > 0)) throw new Error('presales.pricing.sellingRequired');
    if (Number(next.sellingPrice) < Number(next.unitCost ?? 0)) throw new Error('presales.pricing.belowCost');
  }
  const margin = next.marginPercent;
  if (margin !== null && margin !== undefined && (Number(margin) < 0 || Number(margin) > MAX_LINE_MARGIN))
    throw new Error('presales.pricing.margin');
  for (const field of ['referencePrice', 'sellingPrice', 'installCost', 'programmingCost'] as const) {
    const v = next[field];
    if (v !== null && v !== undefined && !(Number(v) >= 0)) throw new Error('presales.pricing.amount');
  }
}

/** The item's price fields as they are now (null when not set). */
export function currentPrices(p: CatalogProduct): Record<PriceField, number | string | null> {
  return Object.fromEntries(PRICE_FIELDS.map((f) => [f, p[f] ?? null])) as Record<PriceField, number | string | null>;
}

/** The Dubai business date. */
export const pricingToday = () => businessDay(Date.now());

const valueOf = (field: PriceField, raw: number | string | null | undefined) =>
  raw === null || raw === undefined || raw === '' ? null : field === 'pricingMode' ? String(raw) : round2(Number(raw));

/**
 * Sets the given price fields (null clears one) and keeps one entry in `history` for each that changed. `effective` is
 * the Dubai date the new price applies from (today when not given). A new item's first prices are not changes. A date
 * after today schedules the change instead: the item keeps its prices until that date (applyDuePrices), and the
 * change can be cancelled until then.
 */
export function applyPrices(
  p: CatalogProduct,
  changes: PriceChanges,
  by: string | undefined,
  source: CatalogPriceChange['source'],
  options: { effectiveDate?: string; note?: string; isNew?: boolean; history?: CatalogPriceChange[] } = {}
) {
  const before = currentPrices(p);
  assertPricing({ ...before, ...changes });
  const effectiveDate = options.effectiveDate || pricingToday();
  const scheduled = !options.isNew && effectiveDate > pricingToday();
  const at = new Date().toISOString();
  const note = options.note?.trim().slice(0, 500) || undefined;
  for (const field of PRICE_FIELDS) {
    if (!(field in changes)) continue;
    const next = valueOf(field, changes[field]);
    const old = before[field];
    if (old === next) continue;
    if (!scheduled)
      (p as unknown as Record<string, unknown>)[field] = next ?? (field === 'unitCost' ? p.unitCost : null);
    if (options.isNew || !options.history) continue;
    options.history.unshift({
      id: `cph-${nextSerial()}`,
      materialId: p.id,
      field,
      ...(old === null ? {} : { oldValue: old }),
      ...(next === null ? {} : { newValue: next }),
      effectiveDate,
      source,
      ...(note ? { note } : {}),
      ...(by ? { by } : {}),
      at,
      status: scheduled ? 'scheduled' : 'applied',
      ...(scheduled ? {} : { appliedAt: at })
    });
  }
}

/**
 * Applies the scheduled changes whose date has come (of one item, or all), oldest date first: the item takes the new
 * value, and the entry records the value it replaced then. Run before the catalog is read (the API also runs it
 * nightly), so a change is never late. Returns how many it applied.
 */
export function applyDuePrices(
  catalog: CatalogProduct[],
  history: CatalogPriceChange[],
  materialId?: string,
  today = pricingToday()
): number {
  const due = history
    .filter((h) => h.status === 'scheduled' && h.effectiveDate <= today && (!materialId || h.materialId === materialId))
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate) || a.at.localeCompare(b.at));
  const at = new Date().toISOString();
  for (const h of due) {
    const p = catalog.find((x) => x.id === h.materialId);
    if (!p) continue;
    const old = currentPrices(p)[h.field];
    const next = valueOf(h.field, h.newValue);
    // An item always has a cost.
    if (!(h.field === 'unitCost' && next === null)) (p as unknown as Record<string, unknown>)[h.field] = next;
    h.status = 'applied';
    h.appliedAt = at;
    if (old === null) delete h.oldValue;
    else h.oldValue = old;
  }
  return due.length;
}

/** Cancels a scheduled change before its date; one that applied or is due already cannot be. */
export function cancelScheduledPrice(
  catalog: CatalogProduct[],
  history: CatalogPriceChange[],
  materialId: string,
  changeId: string,
  by: string
) {
  applyDuePrices(catalog, history, materialId);
  const h = history.find((x) => x.materialId === materialId && x.id === changeId);
  if (!h) throw new Error('common.notFound');
  if (h.status !== 'scheduled') throw new Error('presales.pricing.notScheduled');
  h.status = 'cancelled';
  h.cancelledBy = by;
  h.cancelledAt = new Date().toISOString();
}

/**
 * The margin a new BOQ line of this item starts at: a fixed price's own margin on cost; cost plus the item's margin,
 * else the Settings default when one is set; else (custom, or nothing set) the standard line margin.
 */
export function lineMargin(p: CatalogProduct, fallback: number, settingsDefault = 0): number {
  if (p.pricingMode === 'fixed' && p.sellingPrice != null && p.unitCost > 0)
    return Math.min(MAX_LINE_MARGIN, Math.max(0, round2((p.sellingPrice / p.unitCost - 1) * 100)));
  if (p.pricingMode === 'costPlus') {
    if (p.marginPercent != null) return p.marginPercent;
    return settingsDefault > 0 ? settingsDefault : fallback;
  }
  return fallback;
}

/**
 * Labour, programming and other cost of the lines: an item's own installation / programming cost for each unit when
 * the catalog has one, else the standard share of its material cost (as before when none is set).
 */
export function serviceCosts(
  items: Pick<BoqItem, 'qty' | 'unitCost' | 'materialId'>[],
  products: Record<string, CatalogProduct | undefined>,
  ratios = SERVICE_RATIOS
) {
  const sum = { labor: 0, programming: 0, other: 0 };
  for (const i of items) {
    const p = i.materialId ? products[i.materialId] : undefined;
    const material = i.qty * i.unitCost;
    sum.labor += p?.installCost != null ? i.qty * p.installCost : material * ratios.labor;
    sum.programming += p?.programmingCost != null ? i.qty * p.programmingCost : material * ratios.programming;
    sum.other += material * ratios.other;
  }
  return { labor: Math.round(sum.labor), programming: Math.round(sum.programming), other: Math.round(sum.other) };
}
