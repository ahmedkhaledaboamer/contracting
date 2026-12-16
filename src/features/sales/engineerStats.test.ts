import { describe, expect, it } from 'vitest';
import type { Deal } from '../../types/domain';
import { salesEngineerStats } from './engineerStats';

const deal = (ownerId: string, stage: Deal['stage'], value: number) => ({ ownerId, stage, value }) as Deal;

describe('salesEngineerStats', () => {
  it('counts only the engineer’s own deals and quotations', () => {
    const deals = [
      deal('e1', 'meeting', 100),
      deal('e1', 'quoteSent', 50),
      deal('e1', 'won', 300),
      deal('e1', 'handover', 200),
      deal('e1', 'lost', 80),
      deal('e2', 'meeting', 999)
    ];
    const s = salesEngineerStats('e1', deals, [{ ownerId: 'e1' }, { ownerId: 'e2' }, { ownerId: 'e1' }]);
    expect(s).toEqual({ openDeals: 2, pipeline: 150, won: 2, winRate: (2 / 3) * 100, quotes: 2 });
  });

  it('has a zero win rate before any deal closes', () => {
    expect(salesEngineerStats('e1', [deal('e1', 'new', 10)], []).winRate).toBe(0);
  });
});
