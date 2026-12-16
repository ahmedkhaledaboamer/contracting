import { describe, expect, it } from 'vitest';
import {
  allocateToProject,
  createMaterialRequest,
  decideMaterialApproval,
  decideMaterialRequest,
  decideStockReturn,
  issueRequest,
  receiveStock,
  returnToStock,
  warehouseFor
} from '../operations/engine';
import { createInventoryItem, receiveTransfer, transferStock, updateInventoryItem } from './engine';
import { inventory } from '../../data/inventory';
import { projects } from '../../data/projects';
import { purchaseOrders, stockLots } from '../../data/procurement';
import { localToday } from '../service/amcTerms';
import { fefoPick } from './lotRules';
import { lotList } from './schemas';
import type { InventoryItem, Project } from '../../types/operations';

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

const liveProject = () => projects.find((p) => p.status === 'execution')!;

const lotsOf = (item: InventoryItem, warehouseId: string) =>
  Object.fromEntries(
    stockLots
      .filter((l) => l.itemId === item.id && l.warehouseId === warehouseId && l.qty > 0)
      .sort((a, b) => a.lot.localeCompare(b.lot))
      .map((l) => [l.lot, l.qty])
  );

/** A lot-tracked item with 10 units from before lots were kept, asked for 14: 10 reserved, 4 on an order. */
function setUp(project: Project) {
  const model = `LOT-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const base = {
    sku: model,
    name: 'Lot sealant',
    system: project.systems[0],
    brand: 'Test',
    model,
    unitCost: 10,
    minStock: 0,
    serialized: false
  };
  expect(() => createInventoryItem({ ...base, serialized: true, lotTracked: true })).toThrow(
    'opsForms.item.err.lotSerial'
  );
  const item = createInventoryItem({ ...base, lotTracked: true });
  const warehouse = warehouseFor(project);
  item.stock[warehouse] = 10;
  const { mr } = createMaterialRequest({
    projectId: project.id,
    requestedBy: 'emp-19',
    neededBy: new Date().toISOString(),
    note: 'Not in the BOQ: a test item',
    lines: [{ id: `ml-${model}`, system: item.system, name: item.name, brand: 'Test', model, qty: 14, unitCost: 10 }]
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
    total: 40,
    lines: [{ ...mr.lines[0], qty: 4, unitPrice: 10, received: 0 }]
  };
  purchaseOrders.push(po);
  return { item, warehouse, mr, po };
}

describe('STR-04: lots (batches) with expiry, FEFO and per warehouse', () => {
  it('receives, issues FEFO, returns and transfers by lot; never an expired lot', () => {
    const project = liveProject();
    const { item, warehouse, mr, po } = setUp(project);
    const receive = (qty: number, lots?: string) =>
      receiveStock({
        poId: po.id,
        warehouseId: warehouse,
        by: STOREKEEPER,
        lines: [{ lineId: po.lines[0].id, qty, lots: lots === undefined ? undefined : lotList(lots) }]
      });
    expect(() => receive(3)).toThrow('proc.lot.count');
    const grn = receive(3, `l-a, 2, ${day(60)}\nL-B, 1, ${day(20)}`);
    expect(grn.lines[0].lots?.map((l) => l.lot)).toEqual(['L-A', 'L-B']);
    expect(lotsOf(item, warehouse)).toEqual({});
    decideMaterialApproval(po.id, true, TECHNICAL_MANAGER);
    expect(lotsOf(item, warehouse)).toEqual({ 'L-A': 2, 'L-B': 1 });

    // Never more than a lot holds, nor a lot that is not here; none named, first expiry first out.
    const issue = (lots?: string) =>
      allocateToProject(po.id, STOREKEEPER, {}, undefined, lots ? { [item.model]: lotList(lots) } : {});
    expect(() => issue('L-A, 4')).toThrow('proc.lot.count');
    expect(() => issue('L-B, 2')).toThrow('proc.lot.notEnough');
    expect(() => issue('L-Z, 1')).toThrow('proc.lot.notInStock');
    const { allocation } = issue();
    expect(allocation.lines[0].lots?.map(({ lot, qty }) => ({ lot, qty }))).toEqual([
      { lot: 'L-B', qty: 1 },
      { lot: 'L-A', qty: 2 }
    ]);
    expect(lotsOf(item, warehouse)).toEqual({});

    // A return goes back in a lot issued on the line; none named, the issue's own.
    expect(() => returnToStock(allocation.id, item.model, 1, STOREKEEPER, [], lotList('L-Z, 1'))).toThrow(
      'proc.lot.notIssued'
    );
    const ret = returnToStock(allocation.id, item.model, 1, STOREKEEPER);
    expect(ret.lots?.[0].lot).toBe('L-B');
    decideStockReturn(ret.id, PROCUREMENT_MANAGER, true);
    expect(lotsOf(item, warehouse)).toEqual({ 'L-B': 1 });

    // A transfer carries the lot and its expiry.
    const other = ['wh-dubai', 'wh-sharjah'].find((w) => w !== warehouse)!;
    const t = transferStock(
      { itemId: item.id, from: warehouse, to: other, qty: 1, lots: lotList('L-B, 1') },
      STOREKEEPER
    );
    expect(lotsOf(item, warehouse)).toEqual({});
    receiveTransfer(t.id, { receivedQty: 1 }, STOREKEEPER);
    expect(lotsOf(item, other)).toEqual({ 'L-B': 1 });
    expect(stockLots.find((l) => l.itemId === item.id && l.warehouseId === other)?.expiry).toBe(day(20));

    // A lot keeps one expiry date; an expired lot is never issued, FEFO passes over it.
    expect(() => receive(1, `L-A, 1, ${day(5)}`)).toThrow('proc.lot.expiryMismatch');
    receive(1, `OLD, 1, ${day(-2)}`);
    expect(() => issue('OLD, 1')).toThrow('proc.lot.expired');
    expect(issue().allocation.lines[0].lots).toBeUndefined();
    expect(lotsOf(item, warehouse)).toEqual({ OLD: 1 });
    // Ten reserved, nine without a lot and one expired: the issue is refused.
    expect(() => issueRequest(mr.id, STOREKEEPER)).toThrow('proc.lot.notEnough');
  });

  it('suggests lots first expiry first, passing over expired ones on an issue', () => {
    const lots = [
      { lot: 'OLD', qty: 5, expiry: day(-1) },
      { lot: 'SOON', qty: 2, expiry: day(3) },
      { lot: 'LATER', qty: 9, expiry: day(30) }
    ];
    expect(fefoPick(lots, 4)).toEqual([
      { lot: 'SOON', qty: 2, expiry: day(3) },
      { lot: 'LATER', qty: 2, expiry: day(30) }
    ]);
    expect(fefoPick(lots, 1, false)).toEqual([{ lot: 'OLD', qty: 1, expiry: day(-1) }]);
  });

  it('keeps the waste allowance on the item, between 0 and 50 %', () => {
    const item = inventory[0];
    const input = {
      sku: item.sku,
      name: item.name.en,
      system: item.system,
      brand: item.brand,
      model: item.model,
      unitCost: item.unitCost,
      minStock: item.minStock,
      serialized: item.serialized
    };
    expect(() => updateInventoryItem(item.id, { ...input, wastePercent: 60 })).toThrow('opsForms.item.err.waste');
    expect(updateInventoryItem(item.id, { ...input, wastePercent: 7.5 }).wastePercent).toBe(7.5);
    expect(updateInventoryItem(item.id, input).wastePercent).toBe(7.5);
    expect(updateInventoryItem(item.id, { ...input, wastePercent: null }).wastePercent).toBeUndefined();
  });
});
