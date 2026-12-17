import { afterEach, describe, expect, it } from 'vitest';
import { inventory } from '../../data/inventory';
import { stockAdjustments } from '../../data/procurement';
import { fixedLists } from '../../data/settingsStore';
import { storeMock } from '../../mocks/operationsMock';
import { updateListItem } from '../settings/engine';
import { recordStockCount, scrapRemnant, startStockCount, submitStockCount } from './counts';
import {
  createInventoryItem,
  decideStockAdjustment,
  receiveTransfer,
  requestStockAdjustment,
  requestStockOut,
  transferStock
} from './engine';

const KEEPER = 'emp-43';
const MANAGER = 'emp-46';
const approve = (id: string) => decideStockAdjustment(id, true, MANAGER);
type Ctx = Parameters<typeof storeMock.listCounts>[1];

describe('STR-03 transfers in transit and counts', () => {
  it('keeps a transfer in transit until received, and a shortfall waits for approval', () => {
    const item = inventory.find((i) => !i.serialized && (i.stock['wh-dubai'] ?? 0) >= 5)!;
    const [dubai, sharjah] = [item.stock['wh-dubai'], item.stock['wh-sharjah'] ?? 0];
    const { id } = transferStock({ itemId: item.id, from: 'wh-dubai', to: 'wh-sharjah', qty: 5 }, KEEPER);
    expect([item.stock['wh-dubai'], item.stock['wh-sharjah'] ?? 0]).toEqual([dubai - 5, sharjah]);
    expect(() => receiveTransfer(id, { receivedQty: 6 }, KEEPER)).toThrow('store.transfer.err.received');
    expect(() => receiveTransfer(id, { receivedQty: 3 }, KEEPER)).toThrow('store.transfer.err.note');
    const t = receiveTransfer(id, { receivedQty: 3, note: 'Two cartons crushed' }, KEEPER);
    expect(t).toMatchObject({ status: 'received', receivedQty: 3 });
    expect(item.stock['wh-sharjah']).toBe(sharjah + 5);
    const short = stockAdjustments.find((a) => a.id === t.adjustmentId)!;
    expect(short.countedQty - short.bookQty).toBe(-2);
    approve(short.id);
    expect(item.stock['wh-sharjah']).toBe(sharjah + 3);
  });

  it('counts full, cycle and blind; only differences go for approval', () => {
    const [a, b] = inventory.filter((i) => !i.serialized && (i.stock['wh-abudhabi'] ?? 0) > 1);
    expect(() => startStockCount({ warehouseId: 'wh-abudhabi', kind: 'cycle' }, KEEPER)).toThrow(
      'store.count.err.items'
    );
    const blind = startStockCount({ warehouseId: 'wh-abudhabi', kind: 'blind', itemIds: [a.id, b.id] }, KEEPER);
    const listed = (storeMock.listCounts(undefined, { actorId: KEEPER } as Ctx) as (typeof blind)[]).find(
      (c) => c.id === blind.id
    )!;
    expect(listed.lines[0]).not.toHaveProperty('bookQty');
    expect(() => startStockCount({ warehouseId: 'wh-abudhabi', kind: 'full' }, KEEPER)).toThrow('store.count.err.open');
    recordStockCount(blind.id, [{ itemId: a.id, countedQty: a.stock['wh-abudhabi'] - 1 }]);
    expect(() => submitStockCount(blind.id, KEEPER)).toThrow('store.count.err.incomplete');
    expect(() => recordStockCount(blind.id, [{ itemId: 'nope', countedQty: 1 }])).toThrow('store.count.err.notInCount');
    recordStockCount(blind.id, [{ itemId: b.id, countedQty: b.stock['wh-abudhabi'] }]);
    const done = submitStockCount(blind.id, KEEPER);
    expect(done.adjustments).toHaveLength(1);
    expect(stockAdjustments.find((x) => x.code === done.adjustments![0])).toMatchObject({
      itemId: a.id,
      status: 'pending'
    });
    const full = startStockCount({ warehouseId: 'wh-abudhabi', kind: 'full' }, KEEPER);
    expect(full.lines).toHaveLength(inventory.length);
  });
});

describe('STR-05 decimal quantities and remnants', () => {
  afterEach(() => updateListItem('units', 'm', { decimals: 2 }));

  it('takes decimals as the unit allows, and cuts cable from rolls leaving remnants', () => {
    expect(() => updateListItem('units', 'm', { decimals: 4 })).toThrow('settings.lists.err.decimals');
    expect(() => updateListItem('expenseCategories', 'fuel', { decimals: 1 })).toThrow('settings.lists.err.decimals');
    updateListItem('units', 'm', { decimals: 1 });
    expect(fixedLists.units.find((u) => u.id === 'm')?.decimals).toBe(1);

    const cable = createInventoryItem({
      sku: 'SKU-FX-CAB',
      name: 'Cu/PVC 4 mm² cable',
      system: 'electrical',
      brand: 'Fx',
      model: 'FX-CU4',
      unitCost: 2,
      minStock: 0,
      serialized: false,
      unit: 'm',
      purchaseUnit: 'roll',
      purchaseFactor: 305
    });
    approve(
      requestStockAdjustment({ itemId: cable.id, warehouseId: 'wh-dubai', countedQty: 610, reason: 'Opening' }, KEEPER)
        .id
    );
    const out = (qty: number, remnantId?: string) =>
      requestStockOut(
        { itemId: cable.id, warehouseId: 'wh-dubai', qty, reason: 'Cut for the office', remnantId },
        KEEPER
      );
    expect(() => out(12.55)).toThrow('store.qty.err.decimals');
    const box = inventory.find((i) => !i.serialized && (i.unit ?? 'pc') === 'pc' && (i.stock['wh-dubai'] ?? 0) > 2)!;
    expect(() =>
      requestStockOut({ itemId: box.id, warehouseId: 'wh-dubai', qty: 1.5, reason: 'Half' }, KEEPER)
    ).toThrow('store.qty.err.decimals');

    approve(out(100.5).id);
    expect(cable.stock['wh-dubai']).toBe(509.5);
    const remnant = cable.remnants![0];
    expect(remnant.length).toBe(204.5);
    approve(out(50, remnant.id).id);
    expect(cable.remnants![0].length).toBe(154.5);
    expect(() => out(400)).toThrow('store.remnant.err.noRoll');
    expect(() => out(200, remnant.id)).toThrow('store.remnant.err.short');

    approve(scrapRemnant(cable.id, remnant.id, 'Kinked', KEEPER).id);
    expect([cable.stock['wh-dubai'], cable.remnants]).toEqual([305, undefined]);
  });
});
