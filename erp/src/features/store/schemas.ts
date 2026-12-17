import { z } from 'zod';
import type { LotQty } from '../../types/operations';
import { amount, choice, minText, numberText, quantity, text } from '../../lib/validation';

/** STR-05: a quantity may have decimals as far as the item's unit allows (checked on save). */
const stockQty = (min: number) => numberText({ min });

export const stockOutSchema = z.object({
  itemId: choice(),
  warehouseId: choice(),
  qty: stockQty(0.001),
  reason: minText(3),
  serials: z.string().optional(),
  remnantId: z.string().optional()
});

export const stockReturnSchema = z.object({
  line: choice(),
  qty: quantity(1),
  serials: z.string().optional(),
  lots: z.string().optional()
});

/**
 * STR-04: lots typed one per line as `lot, qty, expiry` (the expiry YYYY-MM-DD, optional): L-2201, 40, 2027-03-31.
 */
export const lotList = (value = ''): LotQty[] =>
  value
    .split(/\n+/)
    .map((row) => row.split(/[,،;\t]+/).map((s) => s.trim()))
    .filter(([lot]) => Boolean(lot))
    .map(([lot, qty, expiry]) => ({
      lot: lot.toUpperCase(),
      qty: Number(qty) || 0,
      ...(expiry && /^\d{4}-\d{2}-\d{2}$/.test(expiry) ? { expiry } : {})
    }));

/** Serial numbers typed or scanned, one per line or separated by commas. */
export const serialList = (value = '') => [
  ...new Set(
    value
      .split(/[\s,،;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  )
];

export const warehouseSchema = z.object({
  nameEn: text(),
  nameAr: text(),
  manager: z.string(),
  active: z.enum(['yes', 'no']),
  cities: z.array(z.string()),
  isDefault: z.enum(['yes', 'no'])
});

/** A catalogue item: SKU, barcode, name, system, brand, model, unit cost (AED), minimum stock and tracking. */
export const inventoryItemSchema = z.object({
  sku: text(),
  name: text(),
  system: choice(),
  brand: text(),
  model: text(),
  unitCost: amount(),
  minStock: quantity(0, 100000),
  /** STR-04: none, serial numbers, batch (lot), or batch with expiry dates. */
  tracking: z.enum(['none', 'serial', 'batch', 'batchExpiry'], { error: 'validation.required' }),
  /** STR-04: its own barcode; empty, the SKU is the barcode. */
  barcode: z
    .string()
    .max(60, 'opsForms.item.err.barcodeFormat')
    .optional()
    .refine((v) => !v?.trim() || /^[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(v.trim()), 'opsForms.item.err.barcodeFormat'),
  /** PRJ-06: the item's own waste allowance (0–50 %); empty takes the setting's. */
  wastePercent: z
    .string()
    .optional()
    .refine((v) => !v?.trim() || (Number(v) >= 0 && Number(v) <= 50), 'opsForms.item.err.waste'),
  unit: z.string().optional(),
  purchaseUnit: z.string().optional(),
  purchaseFactor: z.string().optional(),
  /** The shelf in each warehouse, one per line: warehouse: shelf. */
  bins: z.string().optional()
});

export const reservationMoveSchema = z.object({ toMrId: choice(), qty: quantity(1), reason: minText(3) });

export const stockTransferSchema = z
  .object({
    itemId: choice(),
    from: choice(),
    to: choice(),
    qty: stockQty(0.001),
    serials: z.string().optional(),
    lots: z.string().optional(),
    remnantId: z.string().optional()
  })
  .refine((v) => v.from !== v.to, { path: ['to'], message: 'opsForms.transfer.err.same' });

export const stockCountSchema = z.object({
  itemId: choice(),
  warehouseId: choice(),
  countedQty: stockQty(0),
  reason: minText(3),
  serials: z.string().optional()
});
