import type { CatalogProduct } from '../../types/domain';
import { systemById } from '../../config/systems';
import { assertPricing, currentPrices, type PriceChanges } from '../presales/catalogPricing';
import type { RowTools } from './legacyRows';

/*
 * PRE-02: the catalog price list Pre-Sales brings from Excel (the API's Migration/Services/PriceListRows.php). A row
 * finds its item by code (the model; the brand tells two brands' models apart) and updates its prices, or adds the
 * item when the code is new (then with its name, brand, system and cost). Unlike the other department imports it
 * updates: keeping the price list current is what it is for. Every changed price goes into the item's history.
 */

type Row = Record<string, string>;

const AMOUNTS = [
  'unitCost',
  'referencePrice',
  'sellingPrice',
  'marginPercent',
  'installCost',
  'programmingCost'
] as const;
const MODES: Record<string, string> = { fixed: 'fixed', costplus: 'costPlus', custom: 'custom' };
const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';

/** Tells two rows apart: the brand and the code. */
export const priceListRowId = (v: Row) => `${normalized(v.brand)}|${normalized(v.code)}`;

/** The prices the row gives: an empty cell keeps the item's price. */
export function rowPrices(v: Row): PriceChanges {
  const out: PriceChanges = {};
  for (const field of AMOUNTS) if (v[field] !== '' && v[field] !== undefined) out[field] = Number(v[field]);
  if (v.pricingMode) out.pricingMode = v.pricingMode;
  return out;
}

export function checkPriceListRow(v: Row, errors: string[], catalogue: CatalogProduct[], tools: RowTools) {
  for (const field of AMOUNTS) tools.amount(v, field, errors, field === 'unitCost');
  if (v.pricingMode) {
    const mode = MODES[v.pricingMode.toLowerCase().replace(/[\s_-]/g, '')];
    if (mode) v.pricingMode = mode;
    else errors.push('migration.errors.pricingMode');
  }
  tools.date(v, 'effectiveDate', errors);
  if (v.system) {
    const system = Object.keys(systemById).find((s) => s.toLowerCase() === v.system.trim().toLowerCase());
    if (system) v.system = system;
    else errors.push('migration.errors.system');
  }
  const matches = catalogue.filter(
    (p) => normalized(p.model) === normalized(v.code) && (!v.brand || normalized(p.brand) === normalized(v.brand))
  );
  if (matches.length > 1) {
    errors.push('migration.errors.ambiguousItem');
    return;
  }
  const [item] = matches;
  if (item) v.materialId = item.id;
  else
    for (const field of ['name', 'brand', 'system', 'unitCost'])
      if (!v[field]) errors.push(`migration.missing.${field}`);
  if (errors.length) return;
  try {
    assertPricing({ ...(item ? currentPrices(item) : {}), ...rowPrices(v) });
  } catch (error) {
    errors.push((error as Error).message);
  }
}
