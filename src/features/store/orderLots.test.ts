import { describe, expect, it } from 'vitest';
import {
  createMaterialRequest,
  decideMaterialApproval,
  decideMaterialRequest,
  receiveStock,
  warehouseFor
} from '../operations/engine';
import { createInventoryItem, decideSupplierReturn, requestSupplierReturn } from './engine';
import { projects } from '../../data/projects';
import { purchaseOrders, stockLots } from '../../data/procurement';
import { localToday } from '../service/amcTerms';
import { lotsForIssue, reservedWarehouse } from './lotRules';
import { preferringLots } from './lots';
import { lotList } from './schemas';

/** STR-04, as the API's OrderLotsAndWasteReadTest: a supplier return takes the order's own lots first; issue lots per store. */
const PROCUREMENT_OFFICER = 'emp-14';
const PROCUREMENT_MANAGER = 'emp-46';
const TECHNICAL_MANAGER = 'emp-11';
const STOREKEEPER = 'emp-43';
const GM = 'emp-2';

const day = (n: number) => {
  const d = new Date(`${localToday()}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

describe('lots offered on an issue', () => {
  const lots = [
    { warehouseId: 'wh-dubai', lot: 'A', qty: 1 },
    { warehouseId: 'wh-sharjah', lot: 'B', qty: 2 }
  ];

  it('offers the lots of the store the issue leaves from, all when it is not known', () => {
    expect(lotsForIssue(lots, 'wh-sharjah').map((l) => l.lot)).toEqual(['B']);
    expect(lotsForIssue(lots, undefined)).toHaveLength(2);
  });

  it('finds the store of a material request line from its reservation', () => {
    const rows = [
      { mrId: 'mr-1', model: 'CORE 5', warehouseId: 'wh-sharjah' },
      { mrId: 'mr-2', model: 'CORE 5', warehouseId: 'wh-dubai' }
    ];
    expect(reservedWarehouse(rows, 'mr-1', 'core 5')).toBe('wh-sharjah');
    expect(reservedWarehouse(rows, 'mr-1', 'OTHER')).toBeUndefined();
  });
});

describe('a return to the supplier', () => {
  it('takes the lots received on its order first, then FEFO', () => {
    const project = projects.find((p) => p.status === 'execution')!;
    const model = `RET-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    const item = createInventoryItem({
      sku: model,
      name: 'Lot sealant',
      system: project.systems[0],
      brand: 'Test',
      model,
      unitCost: 10,
      minStock: 0,
      serialized: false,
      lotTracked: true
    });
    const warehouse = warehouseFor(project);
    const { mr } = createMaterialRequest({
      projectId: project.id,
      requestedBy: 'emp-19',
      neededBy: new Date().toISOString(),
      note: 'Not in the BOQ: a test item',
      lines: [{ id: `ml-${model}`, system: item.system, name: item.name, brand: 'Test', model, qty: 3, unitCost: 10 }]
    });
    decideMaterialRequest(mr.id, true, TECHNICAL_MANAGER);
    const po = {
      ...structuredClone(purchaseOrders[0]),
      id: `po-${model}`,
      code: `PO-${model}`,
      mrId: mr.id,
      projectId: project.id,
      status: 'approved' as const,
      delivery: 'ordered' as const,
      materialApproval: 'pending' as const,
      directToSite: false,
      requestedBy: PROCUREMENT_OFFICER,
      decidedBy: GM,
      total: 30,
      lines: [{ ...mr.lines[0], qty: 3, unitPrice: 10, received: 0 }]
    };
    purchaseOrders.push(po);
    receiveStock({
      poId: po.id,
      warehouseId: warehouse,
      by: STOREKEEPER,
      lines: [{ lineId: po.lines[0].id, qty: 3, lots: lotList(`PO-1, 3, ${day(300)}`) }]
    });
    decideMaterialApproval(po.id, true, TECHNICAL_MANAGER);
    // Already in the store: a lot FEFO alone would take first.
    stockLots.push({
      itemId: item.id,
      warehouseId: warehouse,
      lot: 'EARLY',
      qty: 2,
      expiry: day(10),
      receivedAt: '2020-01-01T00:00:00Z'
    });
    item.stock[warehouse] = (item.stock[warehouse] ?? 0) + 2;
    expect(preferringLots(item, warehouse, 2, [{ lot: 'PO-1', qty: 3 }])).toEqual([{ lot: 'PO-1', qty: 2 }]);

    const ret = requestSupplierReturn(
      { poId: po.id, warehouseId: warehouse, lines: [{ lineId: po.lines[0].id, qty: 2 }], reason: 'Damaged' },
      PROCUREMENT_OFFICER
    );
    decideSupplierReturn(ret.id, true, PROCUREMENT_MANAGER);
    const left = Object.fromEntries(
      stockLots.filter((l) => l.itemId === item.id && l.warehouseId === warehouse).map((l) => [l.lot, l.qty])
    );
    expect(left).toEqual({ EARLY: 2, 'PO-1': 1 });
  });
});
