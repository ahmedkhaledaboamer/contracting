import type { CampaignRecord, CampaignRow } from '../types/records';
import { contracts, leads, quotations } from '../data/chain';
import { invoices } from '../data/finance';
import { projects } from '../data/projects';
import { deals } from '../data/deals';
import { campaigns } from '../data/campaigns';
import { campaignRecords } from '../data/marketing';

/** Marketing ↔ Sales link: live funnel per campaign, revenue in AED. */
export function campaignRows(): CampaignRow[] {
  return campaigns.map((c) => {
    const record = campaignRecords.find((r) => r.id === c.id) as CampaignRecord;
    const own = leads.filter((l) => l.campaignId === c.id);
    const dealIds = new Set(own.map((l) => l.dealId));
    const won = deals.filter((d) => dealIds.has(d.id) && (d.stage === 'won' || d.stage === 'handover'));
    return {
      ...c,
      ...record,
      leads: own.length,
      clients: own.filter((l) => l.status === 'converted').length,
      quotes: quotations.filter((q) => dealIds.has(q.dealId)).length,
      won: won.length,
      revenue: won.reduce((s, d) => s + d.value, 0),
      collected: contracts
        .filter((x) => dealIds.has(x.dealId))
        .flatMap((x) =>
          invoices.filter(
            (i) =>
              i.contractId === x.id ||
              (x.projectCode && projects.find((p) => p.id === i.projectId)?.code === x.projectCode)
          )
        )
        .reduce((s, i) => s + i.paid, 0),
      lost: deals
        .filter((d) => dealIds.has(d.id) && d.stage === 'lost')
        .reduce<Record<string, number>>((out, d) => {
          const reason = d.lostReason || 'other';
          return { ...out, [reason]: (out[reason] ?? 0) + 1 };
        }, {}),
      currency: 'AED'
    };
  });
}
