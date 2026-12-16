import { describe, expect, it } from 'vitest';
import { convertShares, normalizeShares, sharesAddUp, shareTotal, unitsFromPercents } from './lineAllocation';

/** PRC-01: the split dialog takes a line's shares by quantity or by percent (the API's normalizeShares makes the units). */
describe('a line split entered by quantity or by percent', () => {
  it('adds up to the line in units, or to 100 in percent', () => {
    expect(shareTotal('qty', 8)).toBe(8);
    expect(shareTotal('percent', 8)).toBe(100);
    expect(sharesAddUp([5, 3], 'qty', 8)).toBe(true);
    expect(sharesAddUp([5, 2], 'qty', 8)).toBe(false);
    expect(sharesAddUp([50, 25, 25], 'percent', 4)).toBe(true);
    expect(sharesAddUp([50, 25], 'percent', 4)).toBe(false);
    expect(sharesAddUp([33.33, 33.33, 33.34], 'percent', 3)).toBe(true);
  });

  it('shows what was typed the other way when the toggle moves', () => {
    expect(convertShares([2, 1, 1], 'percent', 4)).toEqual([50, 25, 25]);
    expect(convertShares([50, 25, 25], 'qty', 4)).toEqual([2, 1, 1]);
    expect(convertShares([1], 'percent', 3)).toEqual([33.33]);
  });

  it('previews the units percents make, as the server makes them; none while they are not a valid split', () => {
    expect(
      unitsFromPercents(
        [
          { projectId: 'p-1', percent: 50 },
          { costCentre: 'office', percent: 50 }
        ],
        4
      )
    ).toEqual([2, 2]);
    expect(
      unitsFromPercents(
        [
          { projectId: 'p-1', percent: 30 },
          { projectId: 'p-2', percent: 70 }
        ],
        4
      )
    ).toBeNull();
    expect(unitsFromPercents([{ projectId: 'p-1', percent: 50 }], 4)).toBeNull();
    // All shares of a line one way: the dialog never mixes them.
    expect(() =>
      normalizeShares(
        [
          { projectId: 'p-1', percent: 50 },
          { projectId: 'p-2', qty: 2 }
        ],
        4
      )
    ).toThrow('proc.alloc.err.basis');
  });
});
