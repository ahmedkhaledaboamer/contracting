import type { CampaignRecord } from '../../types/records';

/**
 * Ads account integrations (proposal p.9 and p.35): Meta Ads, Google Ads and Google Analytics are proposed and need
 * Apexaora's accounts and access permission. They bring **campaign metrics only** (spend, impressions, clicks)
 * into the campaign record. They never create leads: there is no automatic lead capture, every lead is entered in
 * the lead form by Marketing or Sales.
 */
export type AdsProviderId = 'meta' | 'googleAds' | 'googleAnalytics';
export type MetricsSource = NonNullable<CampaignRecord['metricsSource']>;
type AdsConnectionStatus = 'notConnected' | 'connected' | 'failed';

export const adsProviderIds: AdsProviderId[] = ['meta', 'googleAds', 'googleAnalytics'];

/** Providers that report campaign spend, and the source they write. Google Analytics reports website traffic only. */
export const metricsSourceOf: Partial<Record<AdsProviderId, Exclude<MetricsSource, 'manual'>>> = {
  meta: 'meta',
  googleAds: 'google'
};

/** Account ID formats: Meta ad account `act_…`, Google Ads customer ID `123-456-7890`, GA4 `G-…` or property ID. */
const accountIdPattern: Record<AdsProviderId, RegExp> = {
  meta: /^act_\d{6,20}$/,
  googleAds: /^\d{3}-\d{3}-\d{4}$/,
  googleAnalytics: /^(G-[A-Z0-9]{4,12}|\d{6,12})$/
};

export const accountIdExample: Record<AdsProviderId, string> = {
  meta: 'act_1234567890',
  googleAds: '123-456-7890',
  googleAnalytics: 'G-AB12CD34EF'
};

export interface AdsIntegration {
  provider: AdsProviderId;
  status: AdsConnectionStatus;
  accountId?: string;
  /** When "Test connection" last ran. */
  testedAt?: string;
  /** i18n key of the last connection error. */
  error?: string;
  lastSyncAt?: string;
}

interface MetricsPeriod {
  from: string;
  to: string;
}

export interface CampaignMetrics {
  campaignId: string;
  period: MetricsPeriod;
  spent: number;
  impressions: number;
  clicks: number;
  source: Exclude<MetricsSource, 'manual'>;
  fetchedAt: string;
}

/** The contract a real Meta / Google client implements on the backend. */
export interface AdsProvider {
  readonly id: AdsProviderId;
  /** Checks the account ID and that Apexaora has been granted access, and keeps the account. */
  connect(accountId: string): Promise<AdsIntegration>;
  disconnect(): AdsIntegration;
  status(): AdsIntegration;
  /** Spend (AED), impressions and clicks for one campaign over a period. Reads only; never creates leads. */
  syncCampaignMetrics(campaignId: string, period: MetricsPeriod): Promise<CampaignMetrics>;
}

const DAY = 86_400_000;

function seedOf(text: string): number {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 100_003;
  return h;
}

/**
 * Mock provider for the in-browser API. A well-formed account ID connects, except one ending in `0000`, which
 * simulates an account that has not granted Apexaora access. Metrics are deterministic for a campaign and period.
 */
export function createMockAdsProvider(
  id: AdsProviderId,
  budgetOf: (campaignId: string) => number | undefined,
  now: () => Date = () => new Date()
): AdsProvider {
  let state: AdsIntegration = { provider: id, status: 'notConnected' };
  return {
    id,
    async connect(accountId) {
      const value = accountId.trim();
      const error = !accountIdPattern[id].test(value)
        ? 'integrations.errors.accountFormat'
        : value.endsWith('0000')
          ? 'integrations.errors.noPermission'
          : undefined;
      state = {
        ...state,
        accountId: value,
        testedAt: now().toISOString(),
        status: error ? 'failed' : 'connected',
        error
      };
      return state;
    },
    disconnect() {
      state = { provider: id, status: 'notConnected' };
      return state;
    },
    status: () => state,
    async syncCampaignMetrics(campaignId, period) {
      const source = metricsSourceOf[id];
      if (!source) throw new Error('integrations.errors.noSpend');
      if (state.status !== 'connected') throw new Error('integrations.errors.notConnected');
      const from = new Date(period.from).getTime();
      const to = new Date(period.to).getTime();
      if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) throw new Error('integrations.errors.period');
      const days = Math.max(1, Math.round((to - from) / DAY));
      const seed = seedOf(`${id}:${campaignId}`);
      const impressions = days * (800 + (seed % 1200));
      const clicks = Math.round(impressions * (0.01 + (seed % 30) / 1000));
      const spent = Math.min(budgetOf(campaignId) ?? Infinity, days * (120 + (seed % 300)));
      const fetchedAt = now().toISOString();
      state = { ...state, lastSyncAt: fetchedAt };
      return { campaignId, period, spent, impressions, clicks, source, fetchedAt };
    }
  };
}
