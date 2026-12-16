import type { Deal } from '../../types/domain';
import type { Quotation } from '../../types/records';

/** Open pipeline, wins and quotations for one sales engineer; imported (migrated) history is left out. */
export function salesEngineerStats(id: string, deals: Deal[], quotations: Pick<Quotation, 'ownerId' | 'migrated'>[]) {
  const own = deals.filter((d) => d.ownerId === id && !d.migrated);
  const open = own.filter((d) => !['won', 'lost', 'handover'].includes(d.stage));
  const won = own.filter((d) => d.stage === 'won' || d.stage === 'handover').length;
  const lost = own.filter((d) => d.stage === 'lost').length;
  return {
    openDeals: open.length,
    pipeline: open.reduce((s, d) => s + d.value, 0),
    won,
    winRate: won + lost ? (won / (won + lost)) * 100 : 0,
    quotes: quotations.filter((q) => q.ownerId === id && !q.migrated).length
  };
}
