import type { WarehouseId } from '../../types/operations';

type Named = { id: WarehouseId; name: { en: string; ar: string } };

/** The shelves of an item as the form shows them: a line per warehouse, "Dubai: A-3". */
export const binsText = (bins: Record<WarehouseId, string> | undefined, warehouses: Named[], lang: 'en' | 'ar') =>
  warehouses
    .filter((w) => bins?.[w.id])
    .map((w) => `${w.name[lang]}: ${bins?.[w.id]}`)
    .join('\n');

/** Reads those lines back; a line without a known warehouse is taken as the first warehouse's shelf. */
export function readBins(text: string, warehouses: Named[]): Record<WarehouseId, string> {
  const out: Record<WarehouseId, string> = {};
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line) => {
      const at = line.indexOf(':');
      const name = line.slice(0, Math.max(0, at)).trim().toLowerCase();
      const w = warehouses.find((x) => [x.name.en, x.name.ar, x.id].some((n) => n.toLowerCase() === name));
      const target = w ?? warehouses[0];
      if (target) out[target.id] = (w ? line.slice(at + 1) : line).trim();
    });
  return out;
}
