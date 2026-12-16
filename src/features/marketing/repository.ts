import type { Campaign, L } from '../../types/domain';
import type { CampaignRecord, ContentPost, DesignRequest, SeoKeyword } from '../../types/records';
import type { CampaignRow } from '../../types/records';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  adsIntegrationKeys,
  calendarKeys,
  campaignKeys,
  contentKeys,
  designKeys,
  seoKeys,
  summaryKeys
} from '../../lib/api/queryKeys';
import type { AdsIntegration, AdsProviderId, CampaignMetrics } from './adsProvider';
import type { CampaignChanges, DesignRequestChanges, PostChanges } from './engine';

export interface NewCampaign {
  name: string;
  channel: L;
  budget: number;
  startDate: string;
  endDate: string;
}

export type NewPost = Omit<ContentPost, 'id' | 'code'>;
export type NewDesignRequest = Omit<DesignRequest, 'id' | 'code'>;

export const marketingContract = {
  listCampaigns: read<CampaignRow[]>('/marketing/campaigns'),
  listContent: read<ContentPost[]>('/marketing/content'),
  listDesignRequests: read<DesignRequest[]>('/marketing/design-requests'),
  listSeoKeywords: read<SeoKeyword[]>('/marketing/seo'),

  createCampaign: write<Campaign, NewCampaign>('POST', '/marketing/campaigns', [campaignKeys.all, ...summaryKeys]),
  /** Name, channel, budget and dates; metrics are entered or synced separately. */
  updateCampaign: write<CampaignRecord, { id: string } & CampaignChanges>('PATCH', '/marketing/campaigns/:id', [
    campaignKeys.all,
    ...summaryKeys
  ]),
  setCampaignStatus: write<null, { ids: string[]; status: CampaignRecord['status'] }>(
    'PATCH',
    '/marketing/campaigns/status',
    [campaignKeys.all]
  ),
  /** Spend, impressions and clicks entered after the campaign runs; CPL and ROI need them. */
  updateCampaignMetrics: write<null, { id: string; spent: number; impressions: number; clicks: number }>(
    'PATCH',
    '/marketing/campaigns/:id/metrics',
    [campaignKeys.all, ...summaryKeys]
  ),
  /** Meta Ads, Google Ads and Google Analytics accounts: campaign metrics only, never lead capture. */
  listAdsIntegrations: read<AdsIntegration[]>('/marketing/integrations'),
  /** Saves the account ID and checks that Apexaora has access to it. */
  testAdsIntegration: write<AdsIntegration, { provider: AdsProviderId; accountId: string }>(
    'POST',
    '/marketing/integrations/:provider/test',
    [adsIntegrationKeys.all]
  ),
  disconnectAdsIntegration: write<AdsIntegration, { provider: AdsProviderId }>(
    'POST',
    '/marketing/integrations/:provider/disconnect',
    [adsIntegrationKeys.all]
  ),
  /** Fills spend, impressions and clicks from a connected ads account, marked with its source. Creates no leads. */
  syncCampaignMetrics: write<CampaignMetrics, { id: string; provider: AdsProviderId; from: string; to: string }>(
    'POST',
    '/marketing/campaigns/:id/sync-metrics',
    [campaignKeys.all, adsIntegrationKeys.all, ...summaryKeys]
  ),
  createPost: write<ContentPost, NewPost>('POST', '/marketing/content', [contentKeys.all]),
  setPostStatus: write<null, { ids: string[]; status: ContentPost['status'] }>('PATCH', '/marketing/content/status', [
    contentKeys.all
  ]),
  /** Changes or deletes a post that is not published yet. */
  updatePost: write<ContentPost, { id: string } & PostChanges>('PATCH', '/marketing/content/:id', [
    contentKeys.all,
    calendarKeys.all
  ]),
  deletePost: write<null, { id: string }>('DELETE', '/marketing/content/:id', [contentKeys.all, calendarKeys.all]),
  createDesignRequest: write<DesignRequest, NewDesignRequest>('POST', '/marketing/design-requests', [designKeys.all]),
  /** Changes a design request until it is delivered. */
  updateDesignRequest: write<DesignRequest, { id: string } & DesignRequestChanges>(
    'PATCH',
    '/marketing/design-requests/:id',
    [designKeys.all]
  ),
  /** Withdraws a design request the designer has not started. */
  cancelDesignRequest: write<null, { id: string }>('DELETE', '/marketing/design-requests/:id', [designKeys.all]),
  setDesignStatus: write<null, { ids: string[]; status: DesignRequest['status'] }>(
    'PATCH',
    '/marketing/design-requests/status',
    [designKeys.all]
  )
};

export const marketingRepository = createRepository(marketingContract, apiClient, 'marketing');
void seoKeys;
