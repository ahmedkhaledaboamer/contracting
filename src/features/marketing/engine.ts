import type { L } from '../../types/domain';
import type { CampaignRecord, ContentPost, DesignRequest } from '../../types/records';
import { campaignById, campaigns } from '../../data/campaigns';
import { campaignRecords, contentPosts, designRequests } from '../../data/marketing';
import { must } from '../engineUtils';

/* Campaign details. Spend, impressions and clicks are entered or synced separately (metrics). */

export interface CampaignChanges {
  name: string;
  channel: L;
  budget: number;
  startDate: string;
  endDate: string;
}

const validDate = (value: string) => Boolean(value) && !Number.isNaN(new Date(value).getTime());

/** Corrects a campaign's name, channel, budget and dates. A completed campaign is closed for changes. */
export function updateCampaign(id: string, input: CampaignChanges): CampaignRecord {
  const campaign = must(
    campaigns.find((c) => c.id === id),
    'Campaign'
  );
  const record = must(
    campaignRecords.find((r) => r.id === id),
    'Campaign'
  );
  if (record.status === 'completed') throw new Error('crmForms.blocked.campaignCompleted');
  const name = input.name?.trim();
  if (!name) throw new Error('crmForms.blocked.name');
  if (!input.channel?.en) throw new Error('crmForms.blocked.channel');
  if (!(input.budget > 0)) throw new Error('crmForms.blocked.budget');
  // The budget cannot drop below what has already been spent.
  if (input.budget < record.spent) throw new Error('crmForms.blocked.budgetBelowSpent');
  if (!validDate(input.startDate) || !validDate(input.endDate)) throw new Error('crmForms.blocked.date');
  if (new Date(input.endDate).getTime() < new Date(input.startDate).getTime()) {
    throw new Error('validation.endAfterStart');
  }
  if (name !== campaign.name.en && name !== campaign.name.ar) campaign.name = { en: name, ar: name };
  campaign.channel = input.channel;
  campaignById[id] = campaign;
  record.budget = input.budget;
  record.startDate = new Date(input.startDate).toISOString();
  record.endDate = new Date(input.endDate).toISOString();
  return record;
}

/* ---------- content posts and design requests ---------- */

export interface PostChanges {
  title: string;
  platform: string;
  campaignId: string;
  publishAt: string;
}

const postOf = (id: string) =>
  must(
    contentPosts.find((p) => p.id === id),
    'Post'
  );

/** Changes a post that is not published yet: title, platform, campaign and publish date. */
export function updatePost(id: string, input: PostChanges): ContentPost {
  const row = postOf(id);
  if (row.status === 'published') throw new Error('crmForms.blocked.postPublished');
  const title = input.title?.trim();
  if (!title || !input.platform?.trim()) throw new Error('crmForms.blocked.name');
  if (!campaignById[input.campaignId]) throw new Error('crmForms.blocked.campaign');
  if (!validDate(input.publishAt)) throw new Error('crmForms.blocked.date');
  if (title !== row.title.en && title !== row.title.ar) row.title = { en: title, ar: title };
  row.platform = input.platform.trim();
  row.campaignId = input.campaignId;
  row.publishAt = new Date(input.publishAt).toISOString();
  return row;
}

/** Deletes a post that is not published yet; a published post stays on record. */
export function deletePost(id: string): null {
  const row = postOf(id);
  if (row.status === 'published') throw new Error('crmForms.blocked.postPublished');
  contentPosts.splice(contentPosts.indexOf(row), 1);
  return null;
}

export interface DesignRequestChanges {
  title: string;
  kind: string;
  campaignId: string;
  priority: DesignRequest['priority'];
  dueDate: string;
}

const designOf = (id: string) =>
  must(
    designRequests.find((d) => d.id === id),
    'Design request'
  );

/** Changes a design request until it is delivered. */
export function updateDesignRequest(id: string, input: DesignRequestChanges): DesignRequest {
  const row = designOf(id);
  if (row.status === 'delivered') throw new Error('crmForms.blocked.designDelivered');
  const title = input.title?.trim();
  const kind = input.kind?.trim();
  if (!title || !kind) throw new Error('crmForms.blocked.name');
  if (!campaignById[input.campaignId]) throw new Error('crmForms.blocked.campaign');
  if (!['low', 'medium', 'high', 'critical'].includes(input.priority)) throw new Error('crmForms.blocked.type');
  if (!validDate(input.dueDate)) throw new Error('crmForms.blocked.date');
  if (title !== row.title.en && title !== row.title.ar) row.title = { en: title, ar: title };
  if (kind !== row.kind.en && kind !== row.kind.ar) row.kind = { en: kind, ar: kind };
  row.campaignId = input.campaignId;
  row.priority = input.priority;
  row.dueDate = new Date(input.dueDate).toISOString();
  return row;
}

/** Withdraws a design request the designer has not started (still open). */
export function cancelDesignRequest(id: string): null {
  const row = designOf(id);
  if (row.status !== 'open') throw new Error('crmForms.blocked.designStarted');
  designRequests.splice(designRequests.indexOf(row), 1);
  return null;
}
