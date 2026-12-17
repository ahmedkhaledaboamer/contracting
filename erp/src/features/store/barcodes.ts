import type { ItemLabel, SerialLookup } from '../../types/operations';
import { goodsReceipts, stockSerials } from '../../data/procurement';
import { inventory } from '../../data/inventory';
import { barcodeOf, trackingOf } from './itemRules';

/*
 * STR-04 / PRE-03: the barcode of a store item, apart from its SKU, against the records (the API's
 * Procurement/Support/Barcodes.php; the barcode itself is in itemRules.ts). Left empty, the SKU is the barcode; a
 * barcode names one item, so it may be neither another item's barcode nor its SKU.
 * Labels print the barcode (CODE128) and a QR of "barcode|model" (the Scan page reads either), one label per item,
 * or one per serial number in stock for a serial-tracked item.
 */

export { BARCODE_MAX, BARCODE_PATTERN, barcodeOf, normalizeBarcode } from './itemRules';

/** No other item reads as this code, by barcode or SKU. */
export function assertBarcodeFree(code: string, itemId?: string) {
  const c = code.toUpperCase();
  if (inventory.some((i) => i.id !== itemId && (i.sku.toUpperCase() === c || barcodeOf(i).toUpperCase() === c)))
    throw new Error('opsForms.item.err.barcode');
}

/** The labels of some items (all when none are named); with serials, one per serial in stock of a serial item. */
export function itemLabels(ids: string[] | undefined, serials = false, copies = 1): ItemLabel[] {
  const n = Math.max(1, Math.min(50, Math.round(Number(copies) || 1)));
  const items = inventory.filter((i) => !ids?.length || ids.includes(i.id)).sort((a, b) => a.sku.localeCompare(b.sku));
  return items.flatMap((item) => {
    const barcode = barcodeOf(item);
    const tracking = trackingOf(item);
    const base: ItemLabel = {
      itemId: item.id,
      sku: item.sku,
      barcode,
      qr: `${barcode}|${item.model}`,
      name: item.name,
      brand: item.brand,
      model: item.model,
      tracking,
      copies: n
    };
    const units =
      serials && tracking === 'serial'
        ? stockSerials
            .filter((s) => s.itemId === item.id && s.status === 'inStock')
            .sort((a, b) => a.serial.localeCompare(b.serial))
        : [];
    if (!units.length) return [base];
    return units.map((s) => ({ ...base, serial: s.serial, barcode: s.serial, qr: `${s.serial}|${item.model}` }));
  });
}

/** Where a serial number is: its item, status, store, project and receipt. */
export function lookupSerial(serial: string): SerialLookup[] {
  const code = serial.trim().toUpperCase();
  return stockSerials
    .filter((s) => s.serial.toUpperCase() === code)
    .map((s) => {
      const item = inventory.find((i) => i.id === s.itemId);
      const receipt = s.receiptId ? goodsReceipts.find((g) => g.id === s.receiptId) : undefined;
      return {
        serial: s.serial,
        status: s.status,
        itemId: s.itemId,
        ...(item ? { sku: item.sku, barcode: barcodeOf(item), name: item.name, model: item.model } : {}),
        ...(s.warehouseId ? { warehouseId: s.warehouseId } : {}),
        ...(s.projectId ? { projectId: s.projectId } : {}),
        ...(s.receiptId ? { receiptId: s.receiptId } : {}),
        ...(receipt ? { receiptCode: receipt.code, poId: receipt.poId } : {}),
        ...(s.allocationId ? { allocationId: s.allocationId } : {})
      };
    });
}
