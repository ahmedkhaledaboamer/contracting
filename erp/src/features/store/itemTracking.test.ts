import { describe, expect, it } from 'vitest';
import { createInventoryItem, inventoryView, updateInventoryItem, type InventoryItemInput } from './engine';
import { receivedLots } from './lots';
import { itemLabels, lookupSerial } from './barcodes';
import { trackingFromInput, trackingOf } from './itemRules';
import { stockLots, stockSerials } from '../../data/procurement';
import { scan } from '../../mocks/myDay';

const STOREKEEPER = 'emp-43';
const TECHNICIAN = 'emp-24';

let n = 0;
/** A new item with no stock: a unique SKU and model. */
function newItem(over: Partial<InventoryItemInput> = {}) {
  n += 1;
  const code = `TRK-${Date.now()}-${n}`;
  return createInventoryItem({
    sku: code,
    name: 'Tracked part',
    system: 'electrical',
    brand: 'Test',
    model: code,
    unitCost: 10,
    minStock: 0,
    serialized: false,
    ...over
  });
}

const edit = (id: string, over: Partial<InventoryItemInput>) => {
  const i = inventoryView().find((x) => x.id === id)!;
  return updateInventoryItem(id, {
    sku: i.sku,
    name: i.name.en,
    system: i.system,
    brand: i.brand,
    model: i.model,
    unitCost: i.unitCost,
    minStock: 0,
    serialized: i.serialized,
    tracking: i.tracking,
    ...over
  });
};

describe('STR-04: the tracking rule of a store item', () => {
  it('takes the mode, or the older flags, and keeps the flags in step', () => {
    expect(trackingFromInput({ serialized: true })).toBe('serial');
    expect(trackingFromInput({ lotTracked: true })).toBe('batch');
    expect(() => trackingFromInput({ serialized: true, lotTracked: true })).toThrow('opsForms.item.err.lotSerial');
    // A correction that leaves the lot flag out keeps batch tracking.
    expect(
      trackingFromInput({ serialized: false }, { serialized: false, lotTracked: true, tracking: 'batchExpiry' })
    ).toBe('batchExpiry');
    const item = newItem({ tracking: 'batchExpiry' });
    expect([item.tracking, item.lotTracked, item.serialized]).toEqual(['batchExpiry', true, false]);
    expect(trackingOf({ serialized: true, lotTracked: false })).toBe('serial');
  });

  it('asks a batch-with-expiry receipt for the expiry of every lot, and the lot quantities to make the units', () => {
    const item = newItem({ tracking: 'batchExpiry' });
    expect(() => receivedLots(item, [{ lot: 'b1', qty: 2 }], 2)).toThrow('proc.lot.expiryRequired');
    expect(() => receivedLots(item, [{ lot: 'b1', qty: 1, expiry: '2030-01-01' }], 2)).toThrow('proc.lot.count');
    expect(receivedLots(item, [{ lot: 'b1', qty: 2, expiry: '2030-01-01' }], 2)).toEqual([
      { lot: 'B1', qty: 2, expiry: '2030-01-01' }
    ]);
    // A plain batch item may leave the expiry out.
    const batch = newItem({ tracking: 'batch' });
    expect(receivedLots(batch, [{ lot: 'b1', qty: 2 }], 2)).toEqual([{ lot: 'B1', qty: 2 }]);
  });

  it('never changes tracking while serials or lots of the item are in stock', () => {
    const batch = newItem({ tracking: 'batchExpiry' });
    stockLots.push({
      itemId: batch.id,
      warehouseId: 'wh-dubai',
      lot: 'B9',
      qty: 3,
      receivedAt: new Date().toISOString()
    });
    expect(() => edit(batch.id, { tracking: 'none' })).toThrow('opsForms.item.err.trackingInUse');
    expect(() => edit(batch.id, { tracking: 'serial' })).toThrow('opsForms.item.err.trackingInUse');
    expect(edit(batch.id, { tracking: 'batch' }).tracking).toBe('batch');

    const serial = newItem({ tracking: 'serial' });
    stockSerials.push({ itemId: serial.id, serial: 'SN-T1', status: 'inStock', warehouseId: 'wh-dubai' });
    expect(() => edit(serial.id, { tracking: 'none' })).toThrow('opsForms.item.err.trackingInUse');
    expect(() => edit(serial.id, { tracking: 'nope' as never })).toThrow('opsForms.item.err.tracking');
  });
});

describe('STR-04: barcodes, labels and scanning', () => {
  it('reads the SKU as the barcode until the item has its own; one item per code', () => {
    const a = newItem();
    const b = newItem();
    expect(inventoryView().find((i) => i.id === a.id)?.barcode).toBe(a.sku);
    const code = `629${Date.now()}`;
    expect(() => edit(a.id, { barcode: b.sku })).toThrow('opsForms.item.err.barcode');
    expect(() => edit(a.id, { barcode: 'bad code!' })).toThrow('opsForms.item.err.barcodeFormat');
    expect(edit(a.id, { barcode: ` ${code} ` }).barcode).toBe(code);
    expect(() => edit(b.id, { barcode: code })).toThrow('opsForms.item.err.barcode');
    expect(() => edit(b.id, { sku: code })).toThrow('opsForms.item.err.barcode');
    // Left out, it stays; the SKU itself (or empty) clears it.
    expect(edit(a.id, {}).barcode).toBe(code);
    expect(edit(a.id, { barcode: a.sku }).barcode).toBeUndefined();
    expect(() => newItem({ barcode: b.sku })).toThrow('opsForms.item.err.barcode');
  });

  it('prints one label per item, or one per serial in stock, and a scan opens the item or the unit', () => {
    const code = `629${Date.now()}9`;
    const item = newItem({ tracking: 'serial', barcode: code });
    const other = newItem();
    stockSerials.push(
      { itemId: item.id, serial: `${code}-A`, status: 'inStock', warehouseId: 'wh-dubai' },
      { itemId: item.id, serial: `${code}-B`, status: 'issued' }
    );
    const labels = itemLabels([item.id, other.id], false, 2);
    expect(labels).toHaveLength(2);
    expect(labels.map((l) => [l.itemId, l.barcode, l.copies])).toEqual(
      expect.arrayContaining([
        [item.id, code, 2],
        [other.id, other.sku, 2]
      ])
    );
    expect(labels.find((l) => l.itemId === item.id)?.qr).toBe(`${code}|${item.model}`);
    expect(itemLabels([item.id], true).map((l) => [l.serial, l.barcode])).toEqual([[`${code}-A`, `${code}-A`]]);
    expect(itemLabels([item.id], false, 99)[0].copies).toBe(50);

    expect(scan(`${code}|${item.model}`, STOREKEEPER)).toContainEqual(
      expect.objectContaining({ kind: 'item', to: `/store/inventory?open=${item.id}` })
    );
    expect(scan(`${code}-a`, STOREKEEPER)).toContainEqual(
      expect.objectContaining({
        kind: 'serial',
        code: `${code}-A`,
        to: `/store/inventory?open=${item.id}&serial=${encodeURIComponent(`${code}-A`)}`
      })
    );
    expect(scan(code, TECHNICIAN)).toEqual([]);
    expect(lookupSerial(`${code}-a`)).toEqual([
      expect.objectContaining({ itemId: item.id, status: 'inStock', warehouseId: 'wh-dubai', barcode: code })
    ]);
    expect(lookupSerial('NOPE')).toEqual([]);
  });
});
