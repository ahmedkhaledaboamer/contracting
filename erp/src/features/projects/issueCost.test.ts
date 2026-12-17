import { describe, expect, it } from 'vitest';
import { projects } from '../../data/projects';
import type { InventoryItem, StockMovement } from '../../types/operations';
import { projectProfitabilityView } from './costing';

describe('B6: a project issue keeps the cost it left at', () => {
  it('values the issue at the movement’s own unit cost, not today’s', () => {
    const p = projects[0];
    const item = { id: 'it-b6', name: { en: 'Booster pump', ar: 'مضخة تعزيز الضغط' }, unitCost: 250 } as InventoryItem;
    const move = {
      id: 'mv-b6',
      code: 'MV-B6',
      kind: 'out',
      itemId: item.id,
      warehouseId: 'wh-dubai',
      qty: 2,
      projectId: p.id,
      ref: 'SI-B6',
      by: 'emp-43',
      date: new Date().toISOString(),
      unitCost: 100
    } as StockMovement;
    const view = projectProfitabilityView(p, {
      costPostings: [],
      stockMovements: [move],
      inventory: [item],
      laborCosts: [],
      pettyCash: [],
      bills: []
    });
    const line = view.categories.find((c) => c.key === 'materials')!.lines.find((l) => l.id === 'mv-b6');
    expect(line?.amount).toBe(200);
  });
});
