import { describe, expect, it } from 'vitest';
import { inventory } from '../../data/inventory';
import { purchaseOrders, stockSerials } from '../../data/procurement';
import { projects } from '../../data/projects';
import type { PurchaseOrder } from '../../types/operations';
import { confirmSiteReceipt } from '../operations/engine';
import { decideStockAdjustment, requestStockAdjustment, requestStockOut } from './engine';

const STOREKEEPER = 'emp-43';
const PROC_MANAGER = 'emp-46';

describe('B12: serial numbers per store, on stock-outs, counts and site deliveries', () => {
  it('counts serial numbers per store and moves them on a stock-out and a count', () => {
    const item = inventory.find((i) => i.serialized)!;
    item.stock = { ...item.stock, 'wh-dubai': 2, 'wh-sharjah': 5 };
    stockSerials.push(
      { itemId: item.id, serial: 'B12-1', status: 'inStock', warehouseId: 'wh-dubai' },
      { itemId: item.id, serial: 'B12-2', status: 'inStock', warehouseId: 'wh-dubai' }
    );
    const out = (serials?: string[]) =>
      requestStockOut({ itemId: item.id, warehouseId: 'wh-dubai', qty: 1, reason: 'Damaged', serials }, STOREKEEPER);
    // Every unit in Dubai has a serial number: the units elsewhere without one do not excuse it.
    expect(() => out()).toThrow('proc.serial.count');
    const adjustment = out(['B12-1']);
    decideStockAdjustment(adjustment.id, true, PROC_MANAGER);
    expect(stockSerials.find((s) => s.serial === 'B12-1')?.status).toBe('adjusted');
    expect(item.stock['wh-dubai']).toBe(1);
    const count = (serials?: string[]) =>
      requestStockAdjustment(
        { itemId: item.id, warehouseId: 'wh-dubai', countedQty: 2, reason: 'Found one', serials },
        STOREKEEPER
      );
    expect(() => count()).toThrow('proc.serial.count');
    decideStockAdjustment(count(['B12-7']).id, true, PROC_MANAGER);
    expect(stockSerials.find((s) => s.serial === 'B12-7')).toMatchObject({
      status: 'inStock',
      warehouseId: 'wh-dubai'
    });
  });

  it('records the serial numbers delivered to site and adds a second partial delivery', () => {
    const item = inventory.find((i) => i.serialized)!;
    const project = projects.find((p) => p.engineerId)!;
    const po = {
      ...purchaseOrders[0],
      id: 'po-b12',
      projectId: project.id,
      directToSite: true,
      status: 'approved',
      delivery: 'ordered',
      siteReceipt: undefined,
      lines: [{ ...purchaseOrders[0].lines[0], id: 'pl-b12', model: item.model, qty: 4, received: 0 }]
    } as PurchaseOrder;
    purchaseOrders.push(po);
    const site = (qty: number, serials?: string[]) =>
      confirmSiteReceipt(po.id, [{ lineId: 'pl-b12', qty, serials }], project.engineerId);
    expect(() => site(4)).toThrow('proc.serial.count');
    site(2, ['SITE-1', 'SITE-2']);
    expect(po.delivery).toBe('partial');
    expect(() => site(2, ['SITE-1', 'SITE-2'])).toThrow('proc.serial.known');
    site(2, ['SITE-3', 'SITE-4']);
    expect(po.delivery).toBe('delivered');
    expect(po.siteReceipt?.lines[0]).toMatchObject({ qty: 4, serials: ['SITE-1', 'SITE-2', 'SITE-3', 'SITE-4'] });
    expect(po.siteReceipt?.deliveries).toHaveLength(2);
  });
});
