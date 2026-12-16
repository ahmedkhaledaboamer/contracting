import type { CampaignRow } from '../../types/records';

type Funnel = Pick<CampaignRow, 'spent' | 'leads' | 'won' | 'revenue' | 'status'>;

/** Cost per lead, only when both spend and leads are recorded. Otherwise there is not enough data. */
export function costPerLead(row: Pick<Funnel, 'spent' | 'leads'>): number | undefined {
  return row.spent > 0 && row.leads > 0 ? row.spent / row.leads : undefined;
}

/** Attributed revenue is known once a lead from the campaign has been won, or the campaign has ended. */
const revenueKnown = (row: Pick<Funnel, 'won' | 'status'>) => row.won > 0 || row.status === 'completed';

/** Return on spend (revenue ÷ spend), only when spend is recorded and the attributed revenue is known. */
export function returnOnSpend(row: Funnel): number | undefined {
  return row.spent > 0 && revenueKnown(row) ? Math.round((row.revenue / row.spent) * 10) / 10 : undefined;
}
