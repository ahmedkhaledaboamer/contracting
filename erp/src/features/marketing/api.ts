import type { ContentPost, DesignRequest } from '../../types/records';
import type { CampaignRow } from '../../types/records';
import { optimistic, useCommand, useList } from '../../lib/api/useCommand';
import { adsIntegrationKeys, campaignKeys, contentKeys, designKeys, seoKeys } from '../../lib/api/queryKeys';
import { marketingRepository } from './repository';

export const useCampaigns = () => useList(campaignKeys.list(), marketingRepository.listCampaigns);
export const useContentPosts = () => useList(contentKeys.list(), marketingRepository.listContent);
export const useDesignRequests = () => useList(designKeys.list(), marketingRepository.listDesignRequests);
export const useSeoKeywords = () => useList(seoKeys.list(), marketingRepository.listSeoKeywords);

export const useCreateCampaign = () => useCommand(marketingRepository.createCampaign);
export const useSetCampaignStatus = () =>
  useCommand(marketingRepository.setCampaignStatus, undefined, {
    optimistic: [
      optimistic<CampaignRow[], { ids: string[]; status: CampaignRow['status'] }>(
        campaignKeys.list(),
        (rows, { ids, status }) => rows.map((r) => (ids.includes(r.id) ? { ...r, status } : r))
      )
    ]
  });
export const useUpdateCampaignMetrics = () => useCommand(marketingRepository.updateCampaignMetrics);
export const useUpdateCampaign = () => useCommand(marketingRepository.updateCampaign);
export const useAdsIntegrations = (enabled = true) =>
  useList(adsIntegrationKeys.list(), marketingRepository.listAdsIntegrations, { enabled });
export const useTestAdsIntegration = () => useCommand(marketingRepository.testAdsIntegration);
export const useDisconnectAdsIntegration = () => useCommand(marketingRepository.disconnectAdsIntegration);
export const useSyncCampaignMetrics = () => useCommand(marketingRepository.syncCampaignMetrics);
export const useCreatePost = () => useCommand(marketingRepository.createPost);
export const useSetPostStatus = () =>
  useCommand(marketingRepository.setPostStatus, undefined, {
    optimistic: [
      optimistic<ContentPost[], { ids: string[]; status: ContentPost['status'] }>(
        contentKeys.list(),
        (rows, { ids, status }) => rows.map((r) => (ids.includes(r.id) ? { ...r, status } : r))
      )
    ]
  });
export const useCreateDesignRequest = () => useCommand(marketingRepository.createDesignRequest);
export const useSetDesignStatus = () =>
  useCommand(marketingRepository.setDesignStatus, undefined, {
    optimistic: [
      optimistic<DesignRequest[], { ids: string[]; status: DesignRequest['status'] }>(
        designKeys.list(),
        (rows, { ids, status }) => rows.map((r) => (ids.includes(r.id) ? { ...r, status } : r))
      )
    ]
  });
