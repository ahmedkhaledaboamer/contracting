import { describe, expect, it } from 'vitest';
import { decidePurchaseOrder, decidePurchaseRequest, createRfq, collectQuotes, awardRfq } from './operations/engine';
import { cancelPurchaseOrder, createManualPurchaseRequest, updateSupplier } from './procurement/engine';
import {
  createInventoryItem,
  decideStockAdjustment,
  requestStockAdjustment,
  transferStock,
  receiveTransfer,
  updateInventoryItem
} from './store/engine';
import { addCheckItem, updateTask } from './technical/engine';
import { updateMilestone, updateProjectDetails } from './projects/engine';
import { inventory } from '../data/inventory';
import { stockMovements } from '../data/procurement';
import { checklists, projects, techTasks } from '../data/projects';
import { suppliers } from '../data/suppliers';

const OFFICER = 'emp-14';
const MANAGER = 'emp-46';

describe('manual purchase request', () => {
  it('goes to pending and its requester cannot approve it', () => {
    const item = inventory[0];
    const pr = createManualPurchaseRequest(
      { neededBy: '2026-12-01', reason: 'Spare stock for the Abu Dhabi team', lines: [{ itemId: item.id, qty: 3 }] },
      MANAGER
    );
    expect(pr.status).toBe('pending');
    expect(pr.projectId).toBe('');
    expect(pr.value).toBe(3 * item.unitCost);
    expect(() => decidePurchaseRequest(pr.id, MANAGER, true)).toThrow('proc.rules.ownRequest');
    expect(decidePurchaseRequest(pr.id, 'emp-1', true).status).toBe('approved');
  });

  it('needs a reason and at least one line', () => {
    expect(() =>
      createManualPurchaseRequest({ neededBy: '2026-12-01', reason: 'x', lines: [{ itemId: 'it-1', qty: 1 }] }, OFFICER)
    ).toThrow('opsForms.pr.err.reason');
    expect(() =>
      createManualPurchaseRequest({ neededBy: '2026-12-01', reason: 'Restock', lines: [] }, OFFICER)
    ).toThrow('opsForms.pr.err.noLines');
  });

  it('a stock order (no project) can be approved and cancelled before anything arrives', () => {
    const pr = createManualPurchaseRequest(
      { neededBy: '2026-12-01', reason: 'Minimum stock top-up', lines: [{ itemId: inventory[1].id, qty: 2 }] },
      OFFICER
    );
    decidePurchaseRequest(pr.id, MANAGER, true);
    const active = suppliers.filter((s) => s.status === 'active').slice(0, 2);
    const rfq = createRfq(
      pr.id,
      active.map((s) => s.id),
      '2026-12-05'
    );
    collectQuotes(rfq.id);
    const po = awardRfq(rfq.id, active[0].id, OFFICER);
    // Approving an order for stock must not need a project workflow.
    expect(decidePurchaseOrder(po.id, MANAGER, true).status).toBe('approved');
    expect(rfq.status).toBe('awarded'); // D-1: not sent back to the comparison
    const cancelled = cancelPurchaseOrder(po.id, 'Supplier cannot deliver', OFFICER);
    expect(cancelled.status).toBe('cancelled');
    expect(rfq.status).toBe('quoted');
  });
});

describe('store catalogue, transfers and counts', () => {
  it('rejects a duplicate SKU and keeps balances on edit', () => {
    const item = createInventoryItem({
      sku: 'sku-test-1',
      name: 'Test fitting',
      system: inventory[0].system,
      brand: 'Acme',
      model: 'T-100',
      unitCost: 50,
      minStock: 0,
      serialized: false
    });
    expect(item.sku).toBe('SKU-TEST-1');
    expect(() => createInventoryItem({ ...item, name: 'Other', model: 'T-200', sku: 'SKU-TEST-1' })).toThrow(
      'opsForms.item.err.sku'
    );
    const updated = updateInventoryItem(item.id, {
      sku: item.sku,
      name: 'Test fitting',
      system: item.system,
      brand: 'Acme',
      model: 'T-100',
      unitCost: 60,
      minStock: 0,
      serialized: false
    });
    expect(updated.unitCost).toBe(60);
    expect(updated.stock['wh-dubai']).toBe(0);
  });

  it('transfers between warehouses and never more than the source holds', () => {
    const item = inventory.find((i) => i.stock['wh-dubai'] >= 2) ?? inventory[0];
    const dubai = item.stock['wh-dubai'];
    const sharjah = item.stock['wh-sharjah'];
    const { id } = transferStock({ itemId: item.id, from: 'wh-dubai', to: 'wh-sharjah', qty: 2 }, OFFICER);
    // STR-03: in transit until the target receives it.
    expect([item.stock['wh-dubai'], item.stock['wh-sharjah']]).toEqual([dubai - 2, sharjah]);
    receiveTransfer(id, { receivedQty: 2 }, OFFICER);
    expect(item.stock['wh-sharjah']).toBe(sharjah + 2);
    expect(stockMovements.filter((m) => m.kind === 'transfer' && m.itemId === item.id)).toHaveLength(2);
    expect(() =>
      transferStock({ itemId: item.id, from: 'wh-dubai', to: 'wh-sharjah', qty: item.stock['wh-dubai'] + 1 }, OFFICER)
    ).toThrow('proc.stock.notEnough');
  });

  it('a count changes the balance only after someone else approves it', () => {
    const item = inventory[2];
    const book = item.stock['wh-abudhabi'];
    const adj = requestStockAdjustment(
      {
        itemId: item.id,
        warehouseId: 'wh-abudhabi',
        countedQty: book + 4,
        reason: 'Found a carton',
        // A tracked item: each unit found brings its serial number.
        ...(item.serialized ? { serials: ['FX-OPS-1', 'FX-OPS-2', 'FX-OPS-3', 'FX-OPS-4'] } : {})
      },
      MANAGER
    );
    expect(item.stock['wh-abudhabi']).toBe(book);
    expect(() => decideStockAdjustment(adj.id, true, MANAGER)).toThrow('proc.rules.ownRequest');
    expect(() => decideStockAdjustment(adj.id, true, OFFICER)).toThrow('proc.rules.approverOnly');
    decideStockAdjustment(adj.id, true, 'emp-1');
    expect(item.stock['wh-abudhabi']).toBe(book + 4);
  });
});

describe('editing technical and project records', () => {
  it('edits a task but keeps the planned finish as the baseline', () => {
    const task = techTasks[0];
    const baseline = task.plannedFinish;
    updateTask(task.id, {
      title: 'Updated title',
      assigneeId: task.assigneeId,
      priority: 'high',
      plannedStart: '2026-11-01',
      due: '2026-12-20'
    });
    expect(task.priority).toBe('high');
    expect(task.due.slice(0, 10)).toBe('2026-12-20');
    expect(task.plannedFinish).toBe(baseline);
  });

  it('a new test sends an approved testing checklist back to pending', () => {
    const list = checklists.find((c) => c.kind === 'testing') ?? checklists[0];
    list.reviewStatus = 'approved';
    const project = projects.find((p) => p.id === list.projectId);
    if (project) project.status = 'testing';
    addCheckItem(list.id, { label: 'Fire alarm interface test', mandatory: true }, 'emp-11');
    expect(list.items[list.items.length - 1]?.state).toBe('pending');
    expect(list.reviewStatus).toBe('pending');
  });

  it('project dates must stay in order; milestones can be renamed and moved', () => {
    const p = projects.find((x) => x.status !== 'completed') ?? projects[0];
    expect(() =>
      updateProjectDetails(p.id, { title: 'X', startDate: '2026-12-01', endDate: '2026-11-01', pmId: p.pmId }, 'emp-12')
    ).toThrow('opsForms.project.err.dates');
    const m = p.milestones[0];
    updateMilestone(p.id, m.id, { name: 'Renamed', date: '2026-12-10' });
    expect(p.milestones.find((x) => x.id === m.id)?.name.en).toBe('Renamed');
  });

  it('supplier status can be switched off', () => {
    const s = suppliers[0];
    updateSupplier(s.id, { ...s, status: 'inactive' });
    expect(s.status).toBe('inactive');
  });
});
