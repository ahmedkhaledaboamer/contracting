import type { InventoryItem } from '../../types/operations';

/*
 * PRJ-06: the waste allowed on a BOQ quantity: the item's own percent, or the one in Settings › Automation when it has
 * none. The allowance counts once per model, rounded up. As the backend's Procurement/Support/Waste.php.
 */

/** The percent for a model: the catalogue item's own, else the setting's. */
export function wastePercentFor(
  items: Pick<InventoryItem, 'model' | 'wastePercent'>[],
  fallback: number
): (model: string) => number {
  const own = new Map(
    items.filter((i) => typeof i.wastePercent === 'number').map((i) => [i.model.toLowerCase(), i.wastePercent!])
  );
  return (model) => own.get(model.toLowerCase()) ?? fallback;
}

/** The BOQ quantity with its waste allowance, rounded up. */
export const allowedQty = (boq: number, percent: number) => Math.ceil(Number((boq * (1 + percent / 100)).toFixed(6)));

/**
 * The models that set their own percent, and only that (the material request screen's read: the engineer never sees
 * the stock). As the API's technical/waste-percents.
 */
export const ownWastePercents = (
  items: Pick<InventoryItem, 'model' | 'wastePercent'>[]
): { model: string; wastePercent: number }[] =>
  items
    .filter((i) => typeof i.wastePercent === 'number')
    .map((i) => ({ model: i.model, wastePercent: i.wastePercent! }))
    .sort((a, b) => a.model.localeCompare(b.model));
