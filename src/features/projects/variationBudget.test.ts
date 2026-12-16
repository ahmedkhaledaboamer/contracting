import { describe, expect, it } from 'vitest';
import { projects } from '../../data/projects';
import { createVariation, reviewVariation } from '../operations/engine';

const PM = 'emp-12';
const GM = 'emp-2';

describe('PRJ-07: a variation keeps the sales value apart from the budget', () => {
  it('moves the budget by its cost and lowers it on a reduction', () => {
    const p = projects[2];
    const value = p.value;
    const approve = (input: { costImpact: number; budgetImpact?: number }) => {
      const v = createVariation({ projectId: p.id, description: 'Change', timeImpactDays: 0, ...input }, PM);
      reviewVariation(p.id, v.id, 'gm', true, GM);
    };
    const before = p.budgetAdjustments?.length ?? 0;
    approve({ costImpact: 10000, budgetImpact: 6000 });
    approve({ costImpact: -2000 });
    expect(p.value).toBe(value + 8000);
    expect((p.budgetAdjustments ?? []).slice(before).map((a) => a.amount)).toEqual([6000, -2000]);
  });
});
