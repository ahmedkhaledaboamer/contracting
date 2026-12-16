import type { InventoryItem } from '../../types/operations';
import type { ListItem } from '../../types/settings';

/** STR-05: a whole number stays whole, a part keeps three places at most (12.5 m), as the backend's Quantity. */
export const qtyOf = (v: number) => Math.round(v * 1000) / 1000;

/** Places in a quantity, up to three. */
export function places(qty: number): number {
  for (let p = 0; p < 3; p++) if (Math.abs(Math.round(qty * 10 ** p) / 10 ** p - qty) < 1e-9) return p;
  return 3;
}

/** The places a unit allows (a metre of cable 2, a piece 0); a unit not on the list takes whole numbers. */
export const decimalsOf = (units: ListItem[], unit?: string) => units.find((u) => u.id === unit)?.decimals ?? 0;

/** The places this item's quantities may have: none for a tracked item, else as its unit allows. */
export const itemDecimalsIn = (units: ListItem[], item: Pick<InventoryItem, 'unit' | 'serialized'>) =>
  item.serialized ? 0 : decimalsOf(units, item.unit);

/** Cable or pipe: counted in a unit with decimals and bought in a larger one (a roll of 305 m). */
export const cuttableIn = (units: ListItem[], item: Pick<InventoryItem, 'unit' | 'purchaseFactor'>) =>
  decimalsOf(units, item.unit) > 0 && (item.purchaseFactor ?? 1) > 1;

/** STR-05: a remnant shorter than this many metres is flagged to scrap. */
export const SHORT_REMNANT = 5;

/** The remnants offered to cut from: of the item and store chosen, or all of them. */
export function remnantOptions(
  items: InventoryItem[],
  units: ListItem[],
  itemId?: string | string[],
  warehouseId?: string | string[]
) {
  return items
    .filter((i) => (itemId === undefined || i.id === itemId) && cuttableIn(units, i))
    .flatMap((i) =>
      (i.remnants ?? [])
        .filter((r) => warehouseId === undefined || r.warehouseId === warehouseId)
        .map((r) => ({ ...r, model: i.model, unit: i.unit ?? '' }))
    );
}
