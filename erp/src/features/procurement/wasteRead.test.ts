import { describe, expect, it } from 'vitest';
import { overBoq } from './boqCover';
import { ownWastePercents, wastePercentFor } from './waste';
import { technicalMock } from '../../mocks/operationsMock';
import { inventory } from '../../data/inventory';

/** PRJ-06, as the API's OrderLotsAndWasteReadTest: the material request screen previews with each model's own percent. */
describe('the per-model waste percent the request screen reads', () => {
  it('lists only the models that set their own percent, and nothing about stock', () => {
    const rows = ownWastePercents([
      { model: 'B-2', wastePercent: 5 },
      { model: 'A-1', wastePercent: 12.5 },
      { model: 'C-3' }
    ]);
    expect(rows).toEqual([
      { model: 'A-1', wastePercent: 12.5 },
      { model: 'B-2', wastePercent: 5 }
    ]);
  });

  it('is what the mock serves, from the catalogue', () => {
    const item = inventory[0];
    const before = item.wastePercent;
    item.wastePercent = 20;
    try {
      const rows = technicalMock.listWastePercents(undefined as never, { actorId: 'emp-19' } as never) as {
        model: string;
        wastePercent: number;
      }[];
      expect(rows).toContainEqual({ model: item.model, wastePercent: 20 });
      expect(Object.keys(rows[0]).sort()).toEqual(['model', 'wastePercent']);
    } finally {
      item.wastePercent = before;
    }
  });

  it('previews the over-BOQ allowance with the item’s own percent before the setting’s', () => {
    const p = {
      id: 'p-x',
      boqItems: [
        { model: 'CORE 5', qty: 10 },
        { model: 'WAP', qty: 10 }
      ]
    } as never;
    const percent = wastePercentFor([{ model: 'core 5', wastePercent: 20 }], 0);
    // CORE 5 may take 12 (20 %), WAP only its 10 (the setting's 0 %).
    expect(overBoq(p, [{ model: 'CORE 5', qty: 12 }], [], undefined, percent)).toBe(false);
    expect(overBoq(p, [{ model: 'CORE 5', qty: 13 }], [], undefined, percent)).toBe(true);
    expect(overBoq(p, [{ model: 'WAP', qty: 11 }], [], undefined, percent)).toBe(true);
    // With the setting alone, CORE 5's 12 would be over.
    expect(overBoq(p, [{ model: 'CORE 5', qty: 12 }], [], undefined, 0)).toBe(true);
  });
});
