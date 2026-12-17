import type { CampaignRecord } from '../types/records';
import { campaignRecords } from '../data/marketing';
import {
  adsProviderIds,
  createMockAdsProvider,
  type AdsProvider,
  type AdsProviderId
} from '../features/marketing/adsProvider';
import { MockHttpError } from './createHandlers';

/** One mock provider per ads account; every account starts "not connected". */
export const adsProviders = Object.fromEntries(
  adsProviderIds.map((id) => [id, createMockAdsProvider(id, (c) => campaignRecords.find((r) => r.id === c)?.budget)])
) as Record<AdsProviderId, AdsProvider>;

export function adsProvider(id: string): AdsProvider {
  const provider = adsProviders[id as AdsProviderId];
  if (!provider) throw new MockHttpError(404, 'Integration not found');
  return provider;
}

/**
 * The one way campaign metrics change, typed in by Marketing (`manual`) or synced from an ads account
 * (`meta` / `google`). It touches the campaign record only: leads are never created here.
 */
export function applyCampaignMetrics(
  id: string,
  { spent, impressions, clicks }: { spent: number; impressions: number; clicks: number },
  source: NonNullable<CampaignRecord['metricsSource']>,
  syncedAt?: string
): CampaignRecord {
  const record = campaignRecords.find((r) => r.id === id);
  if (!record) throw new MockHttpError(404, 'Campaign not found');
  if ([spent, impressions, clicks].some((v) => !Number.isFinite(v) || v < 0))
    throw new Error('campaigns.metrics.invalid');
  if (clicks > impressions) throw new Error('campaigns.metrics.clicksAboveImpressions');
  Object.assign(record, { spent, impressions, clicks, metricsSource: source });
  if (syncedAt) record.metricsSyncedAt = syncedAt;
  return record;
}
