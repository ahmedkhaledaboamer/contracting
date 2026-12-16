import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CampaignRow } from '../../../types/records';
import { useFormat } from '../../../lib/format';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useListLabel } from '../../../hooks/useFixedLists';
import { useRecordLinks } from '../../../hooks/useOpenRecord';
import { costPerLead, returnOnSpend } from '../metrics';

/** A campaign's spend, reach and what it delivered through Sales, opened from Campaigns or Analytics. */
export function CampaignDetails({
  campaign: c,
  onClose,
  actions,
  linkToCampaigns
}: {
  campaign: CampaignRow;
  onClose: () => void;
  actions?: ReactNode;
  /** Opened outside Campaigns (Analytics): link to the campaign there, where its actions are. */
  linkToCampaigns?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const links = useRecordLinks();
  const lossReason = useListLabel('lossReasons');
  const missing = t('campaigns.metrics.insufficient');
  const cpl = costPerLead(c);
  const roi = returnOnSpend(c);

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${c.id} · ${f.l(c.name)}`}
      subtitle={<StatusBadge status={c.status} />}
      fields={[
        { label: t('campaigns.col.channel'), value: f.l(c.channel) },
        {
          label: t('integrations.source.label'),
          value: `${t(`integrations.source.${c.metricsSource ?? 'manual'}`)}${
            c.metricsSyncedAt ? ` · ${f.date(c.metricsSyncedAt)}` : ''
          }`
        },
        { label: t('campaigns.col.start'), value: f.date(c.startDate) },
        { label: t('campaigns.col.end'), value: f.date(c.endDate) },
        { label: t('campaigns.col.budget'), value: f.money(c.budget) },
        { label: t('campaigns.col.spent'), value: f.money(c.spent) },
        { label: t('campaigns.col.impressions'), value: f.number(c.impressions) },
        { label: t('campaigns.col.clicks'), value: f.number(c.clicks) },
        { label: t('campaigns.col.leads'), value: f.number(c.leads) },
        { label: t('campaigns.cpl'), value: cpl === undefined ? missing : f.money(cpl) },
        { label: t('campaigns.col.clients'), value: f.number(c.clients) },
        { label: t('analytics.col.quotes'), value: f.number(c.quotes) },
        { label: t('analytics.col.won'), value: f.number(c.won) },
        { label: t('campaigns.col.revenue'), value: f.money(c.revenue) },
        { label: t('campaigns.collected'), value: f.money(c.collected) },
        {
          label: t('campaigns.lost'),
          value:
            Object.entries(c.lost)
              .map(([reason, n]) => `${lossReason(reason)} (${f.number(n)})`)
              .join(' · ') || '—',
          full: true
        },
        { label: t('analytics.col.roi'), value: roi === undefined ? missing : `${f.number(roi)}×` }
      ]}
      links={links([
        { nav: 'campaigns', label: t('recSales.campaign'), to: linkToCampaigns && `/marketing/campaigns?open=${c.id}` },
        { nav: 'lead-generation', label: t('leadGen.title'), to: '/marketing/lead-generation' },
        { nav: 'marketing-analytics', label: t('analytics.title'), to: '/marketing/analytics' }
      ])}
      actions={actions}
    />
  );
}
