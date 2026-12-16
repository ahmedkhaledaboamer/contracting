import type { InventoryItem, TrackingMode } from '../../types/operations';

/*
 * STR-04: the tracking rule and barcode of a store item, without records (screens read them too). The checks against
 * other records are in tracking.ts and barcodes.ts. As the API's Procurement/Support/Tracking.php and Barcodes.php.
 *
 * Tracking:
 * - none: a quantity only;
 * - serial: every unit received names its manufacturer serial (as many serials as units), and what leaves names
 *   serials in that store;
 * - batch: every unit received is in a lot (batch), what leaves names lots or takes them FEFO (lots.ts);
 * - batchExpiry: as batch, and every lot received carries its expiry date.
 * The older flags stay in step: serialized = serial, lotTracked = batch or batchExpiry. Input without a mode takes it
 * from those flags, so older callers keep their behaviour.
 *
 * Barcode: left empty, the SKU is the barcode; a barcode names one item.
 */

export const TRACKING_MODES: TrackingMode[] = ['none', 'serial', 'batch', 'batchExpiry'];

export const isBatched = (mode: TrackingMode | undefined) => mode === 'batch' || mode === 'batchExpiry';

/**
 * The mode an input asks for: `tracking` when given, else the older flags. A correction (`item`) that leaves out both
 * `tracking` and `lotTracked` keeps the item's batch tracking (unless it asks for serial numbers).
 */
export function trackingFromInput(
  input: { tracking?: TrackingMode | null; serialized?: boolean; lotTracked?: boolean },
  item?: Pick<InventoryItem, 'serialized' | 'lotTracked' | 'tracking'>
): TrackingMode {
  if (input.tracking) {
    if (!TRACKING_MODES.includes(input.tracking)) throw new Error('opsForms.item.err.tracking');
    return input.tracking;
  }
  if (item && !input.serialized && input.lotTracked === undefined && isBatched(trackingOf(item)))
    return trackingOf(item);
  if (input.serialized && input.lotTracked) throw new Error('opsForms.item.err.lotSerial');
  return input.serialized ? 'serial' : input.lotTracked ? 'batch' : 'none';
}

/** The fields a mode sets. */
export const trackingFields = (mode: TrackingMode) => ({
  tracking: mode,
  serialized: mode === 'serial',
  lotTracked: isBatched(mode)
});

/** The item's mode; the flags decide (records written without a mode keep their behaviour). */
export function trackingOf(item: Pick<InventoryItem, 'serialized' | 'lotTracked' | 'tracking'>): TrackingMode {
  if (item.serialized) return 'serial';
  return item.lotTracked ? (item.tracking === 'batchExpiry' ? 'batchExpiry' : 'batch') : 'none';
}

export const BARCODE_MAX = 60;
export const BARCODE_PATTERN = /^[A-Z0-9][A-Z0-9._\-/]*$/;

/** The barcode to keep: undefined when it is empty or the SKU itself (the SKU is then the barcode). */
export function normalizeBarcode(barcode: string | null | undefined, sku: string): string | undefined {
  const code = (barcode ?? '').trim().toUpperCase();
  if (!code || code === sku.toUpperCase()) return undefined;
  if (code.length > BARCODE_MAX || !BARCODE_PATTERN.test(code)) throw new Error('opsForms.item.err.barcodeFormat');
  return code;
}

export const barcodeOf = (item: Pick<InventoryItem, 'barcode' | 'sku'>) => item.barcode || item.sku;
