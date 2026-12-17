import { describe, expect, it } from 'vitest';
import { journalEntries } from '../../data/accounting';
import { inventory } from '../../data/inventory';
import { stockMovements } from '../../data/procurement';
import { syncLedger } from './engine';

const debit = (moveId: string) =>
  journalEntries.find((e) => e.sourceKey === `move:${moveId}`)?.lines.reduce((s, l) => s + l.debit, 0);

describe('stock issued to a project (B6 in the books)', () => {
  it('posts at the movement’s own unit cost; a later average never revalues it', () => {
    const item = inventory[0];
    const projectId = 'prj-b6';
    const original = item.unitCost;
    item.unitCost = 40;
    const move = (id: string, unitCost?: number) =>
      stockMovements.push({
        id,
        code: id.toUpperCase(),
        kind: 'out',
        itemId: item.id,
        warehouseId: 'wh-main',
        qty: -3,
        projectId,
        ref: 'MR-T',
        by: 'system',
        date: '2026-01-10',
        unitCost
      });
    try {
      move('mv-b6-1', 40);
      syncLedger();
      expect(debit('mv-b6-1')).toBe(120);

      move('mv-b6-2', 40);
      move('mv-b6-3');
      item.unitCost = 99;
      syncLedger();
      expect([debit('mv-b6-1'), debit('mv-b6-2'), debit('mv-b6-3')]).toEqual([120, 120, 297]);
      const entry = journalEntries.find((e) => e.sourceKey === 'move:mv-b6-2')!;
      expect(entry.lines.reduce((s, l) => s + l.debit - l.credit, 0)).toBe(0);
    } finally {
      item.unitCost = original;
    }
  });
});
