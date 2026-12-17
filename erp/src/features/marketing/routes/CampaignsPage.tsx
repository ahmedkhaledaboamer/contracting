import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  ChartNoAxesColumnIcon,
  CircleCheckIcon,
  MegaphoneIcon,
  PencilLineIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  UserPlusIcon
} from 'lucide-react';
import { useAppDispatch } from '../../../store';
import { openLeadDialog } from '../../../store/uiSlice';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import type { CampaignRow } from '../../../types/records';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatTiles } from '../../../components/ui/StatTiles';
import {
  useAdsIntegrations,
  useCampaigns,
  useCreateCampaign,
  useSetCampaignStatus,
  useSyncCampaignMetrics,
  useUpdateCampaign,
  useUpdateCampaignMetrics
} from '../api';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { metricsSourceOf, type AdsProviderId } from '../adsProvider';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCampaignMetricColumns } from '../metricColumns';
import { costPerLead } from '../metrics';
import { useCampaignChannels } from '../../../hooks/useLookups';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { CampaignDetails } from '../components/CampaignDetails';
import { campaignMetricsSchema, campaignSchema, campaignSyncSchema } from '../schemas';

const campaignId = (c: CampaignRow) => c.id;

export function CampaignsPage() {
  const campaignChannels = useCampaignChannels();
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const { can, role } = usePermission();
  const k = useColumnKit<CampaignRow>();
  const { data, isLoading, isError, refetch } = useCampaigns();
  const create = useCreateCampaign();
  const setStatus = useSetCampaignStatus();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CampaignRow | null>(null);
  const updateCampaign = useUpdateCampaign();
  // Quick New → Campaign opens the form here.
  usePendingForm('campaign', () => setAdding(true));
  const [measuring, setMeasuring] = useState<CampaignRow | null>(null);
  const updateMetrics = useUpdateCampaignMetrics();
  const [syncing, setSyncing] = useState<CampaignRow | null>(null);
  const syncMetrics = useSyncCampaignMetrics();
  // Ads accounts: Marketing Manager / System Admin sync; CEO and GM only see the source of each figure.
  const canSync = mayCall(role, 'marketing', 'syncCampaignMetrics', false);
  const integrations = useAdsIntegrations(canSync).data ?? [];
  const syncProviders = integrations.filter((i) => i.status === 'connected' && metricsSourceOf[i.provider]);
  const metricColumns = useCampaignMetricColumns();
  const rows = data ?? [];
  const details = useOpenRecord(data, campaignId);
  const canEdit = can('marketing', 'edit');
  const canLead = can('marketing', 'create') || can('sales', 'create');
  const noAccess = t('common.noPermission');
  const money = (v: number) => f.money(v, { compact: true });
  const spent = rows.reduce((s, c) => s + c.spent, 0);
  const leads = rows.reduce((s, c) => s + c.leads, 0);
  const totalCpl = costPerLead({ spent, leads });

  const rowActions = (r: CampaignRow) => (
    <>
      <Button
        size="xs"
        variant="ghost"
        icon={<PencilLineIcon />}
        aria-label={t('crmForms.campaign.edit')}
        disabledReason={
          !canEdit ? noAccess : r.status === 'completed' ? t('crmForms.blocked.campaignCompleted') : undefined
        }
        onClick={() => setEditing(r)}
      />
      <Button
        size="xs"
        variant="ghost"
        icon={<ChartNoAxesColumnIcon />}
        disabledReason={canEdit ? undefined : noAccess}
        onClick={() => setMeasuring(r)}
      >
        {t('campaigns.updateMetrics')}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        icon={<RefreshCwIcon />}
        disabledReason={
          !canSync ? noAccess : syncProviders.length === 0 ? t('integrations.sync.noneConnected') : undefined
        }
        onClick={() => setSyncing(r)}
      >
        {t('integrations.sync.action')}
      </Button>
      <Button
        size="xs"
        icon={<UserPlusIcon />}
        disabledReason={canLead ? undefined : noAccess}
        onClick={() => dispatch(openLeadDialog(r.id))}
      >
        {t('campaigns.capture')}
      </Button>
    </>
  );

  const columns = useMemo<ColumnDef<CampaignRow>[]>(
    () => [
      k.code(t('campaigns.col.code'), (r) => r.id),
      k.text('name', t('campaigns.col.name'), (r) => f.l(r.name), true),
      k.label(
        'channel',
        t('campaigns.col.channel'),
        (r) => r.channel.en,
        (r) => f.l(r.channel)
      ),
      k.status('status', t('campaigns.col.status'), (r) => r.status),
      k.money('budget', t('campaigns.col.budget'), (r) => r.budget),
      k.money('spent', t('campaigns.col.spent'), (r) => r.spent),
      k.number('impressions', t('campaigns.col.impressions'), (r) => r.impressions),
      k.number('clicks', t('campaigns.col.clicks'), (r) => r.clicks),
      k.label(
        'source',
        t('integrations.source.label'),
        (r) => r.metricsSource ?? 'manual',
        (r) => t(`integrations.source.${r.metricsSource ?? 'manual'}`)
      ),
      k.number('leads', t('campaigns.col.leads'), (r) => r.leads),
      metricColumns.cpl,
      k.number('clients', t('campaigns.col.clients'), (r) => r.clients),
      k.money('revenue', t('campaigns.col.revenue'), (r) => r.revenue),
      k.date('start', t('campaigns.col.start'), (r) => r.startDate),
      k.date('end', t('campaigns.col.end'), (r) => r.endDate),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canLead, canEdit, canSync, syncProviders.length, metricColumns]
  );

  const change = (ids: string[], status: CampaignRow['status'], clear: () => void) =>
    setStatus.mutate(
      { ids, status },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          clear();
        },
        onError: () => toast.error(t('common.errorTitle'))
      }
    );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('campaigns.title')}
        description={t('campaigns.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('marketing', 'create') ? undefined : noAccess}
          >
            {t('campaigns.new')}
          </Button>
        }
      />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.active'), value: f.number(rows.filter((c) => c.status === 'active').length) },
          {
            label: t('campaigns.col.spent'),
            value: money(spent),
            sub: t('campaigns.ofBudget', { v: money(rows.reduce((s, c) => s + c.budget, 0)) })
          },
          { label: t('campaigns.col.leads'), value: f.number(leads) },
          {
            label: t('campaigns.cpl'),
            value: totalCpl === undefined ? t('campaigns.metrics.insufficient') : money(totalCpl)
          }
        ]}
      />

      <DataTable<CampaignRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['name']}
        importEntity="campaigns"
        exportName="campaigns"
        exportTitle={t('campaigns.title')}
        canExport={can('marketing', 'export')}
        searchPlaceholder={t('campaigns.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('campaigns.col.status'),
            options: ['active', 'paused', 'planned', 'completed'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'channel',
            label: t('campaigns.col.channel'),
            options: campaignChannels.map((c) => ({ value: c.en, label: f.l(c) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <>
            <Button
              size="xs"
              icon={<PauseIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() =>
                change(
                  selected.map((c) => c.id),
                  'paused',
                  clear
                )
              }
            >
              {t('campaigns.pause')}
            </Button>
            <Button
              size="xs"
              icon={<PlayIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() =>
                change(
                  selected.map((c) => c.id),
                  'active',
                  clear
                )
              }
            >
              {t('campaigns.activate')}
            </Button>
            <Button
              size="xs"
              icon={<CircleCheckIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() =>
                change(
                  selected.map((c) => c.id),
                  'completed',
                  clear
                )
              }
            >
              {t('crmForms.campaign.complete')}
            </Button>
          </>
        )}
        emptyState={
          <EmptyState icon={MegaphoneIcon} title={t('campaigns.emptyTitle')} description={t('campaigns.emptyBody')} />
        }
      />

      {details.record && (
        <CampaignDetails
          campaign={details.record}
          onClose={details.close}
          actions={<div className="flex flex-wrap items-center gap-1.5">{rowActions(details.record)}</div>}
        />
      )}

      <FormDialog
        key={measuring?.id ?? 'none'}
        schema={campaignMetricsSchema}
        serverError={updateMetrics.error}
        open={measuring !== null}
        onClose={() => setMeasuring(null)}
        title={t('campaigns.updateMetrics')}
        description={measuring ? f.l(measuring.name) : undefined}
        submitLabel={t('common.save')}
        busy={updateMetrics.isPending}
        initial={{
          spent: String(measuring?.spent ?? 0),
          impressions: String(measuring?.impressions ?? 0),
          clicks: String(measuring?.clicks ?? 0)
        }}
        fields={[
          { name: 'spent', label: t('campaigns.spentAed'), type: 'amount', required: true, full: true },
          { name: 'impressions', label: t('campaigns.col.impressions'), type: 'quantity', required: true },
          { name: 'clicks', label: t('campaigns.col.clicks'), type: 'quantity', required: true }
        ]}
        onSubmit={(v) =>
          measuring &&
          updateMetrics.mutate(
            { id: measuring.id, ...v },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setMeasuring(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={`sync-${syncing?.id ?? 'none'}`}
        schema={campaignSyncSchema}
        serverError={syncMetrics.error}
        open={syncing !== null}
        onClose={() => setSyncing(null)}
        title={t('integrations.sync.title')}
        description={syncing ? t('integrations.sync.description', { name: f.l(syncing.name) }) : undefined}
        submitLabel={t('integrations.sync.submit')}
        busy={syncMetrics.isPending}
        initial={{
          provider: syncProviders[0]?.provider ?? '',
          from: syncing?.startDate.slice(0, 10) ?? '',
          to: (syncing && syncing.endDate < new Date().toISOString()
            ? syncing.endDate
            : new Date().toISOString()
          ).slice(0, 10)
        }}
        fields={[
          {
            name: 'provider',
            label: t('integrations.sync.provider'),
            type: 'select',
            required: true,
            full: true,
            options: syncProviders.map((i) => ({ value: i.provider, label: t(`integrations.provider.${i.provider}`) }))
          },
          { name: 'from', label: t('integrations.sync.from'), type: 'date', required: true },
          { name: 'to', label: t('integrations.sync.to'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          syncing &&
          syncMetrics.mutate(
            { id: syncing.id, provider: v.provider as AdsProviderId, from: v.from, to: v.to },
            {
              onSuccess: () => {
                toast.success(t('integrations.sync.done', { provider: t(`integrations.provider.${v.provider}`) }));
                setSyncing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={`edit-${editing?.id ?? 'none'}`}
        schema={campaignSchema}
        serverError={updateCampaign.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.campaign.editTitle')}
        description={editing ? f.l(editing.name) : undefined}
        submitLabel={t('common.save')}
        busy={updateCampaign.isPending}
        initial={{
          name: editing ? f.l(editing.name) : '',
          channel: editing?.channel.en ?? '',
          budget: String(editing?.budget ?? ''),
          startDate: editing?.startDate.slice(0, 10) ?? '',
          endDate: editing?.endDate.slice(0, 10) ?? ''
        }}
        fields={[
          { name: 'name', label: t('campaigns.col.name'), required: true, full: true },
          {
            name: 'channel',
            label: t('campaigns.col.channel'),
            type: 'select',
            required: true,
            options: campaignChannels.map((c) => ({ value: c.en, label: f.l(c) }))
          },
          { name: 'budget', label: t('campaigns.budgetAed'), type: 'amount', required: true },
          { name: 'startDate', label: t('campaigns.col.start'), type: 'date', required: true },
          { name: 'endDate', label: t('campaigns.col.end'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          editing &&
          updateCampaign.mutate(
            {
              id: editing.id,
              name: v.name,
              channel: campaignChannels.find((c) => c.en === v.channel) ?? editing.channel,
              budget: v.budget,
              startDate: new Date(v.startDate).toISOString(),
              endDate: new Date(v.endDate).toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        schema={campaignSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('campaigns.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={[
          { name: 'name', label: t('campaigns.col.name'), required: true, full: true },
          {
            name: 'channel',
            label: t('campaigns.col.channel'),
            type: 'select',
            required: true,
            options: campaignChannels.map((c) => ({ value: c.en, label: f.l(c) }))
          },
          { name: 'budget', label: t('campaigns.budgetAed'), type: 'amount', required: true },
          { name: 'startDate', label: t('campaigns.col.start'), type: 'date', required: true },
          { name: 'endDate', label: t('campaigns.col.end'), type: 'date', required: true }
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              name: v.name,
              channel: campaignChannels.find((c) => c.en === v.channel) ?? campaignChannels[0],
              budget: v.budget,
              startDate: new Date(v.startDate).toISOString(),
              endDate: new Date(v.endDate).toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />
    </div>
  );
}
