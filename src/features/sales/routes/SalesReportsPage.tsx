import { useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../lib/table';
import { ChartColumnIcon } from 'lucide-react';
import type { DealStage } from '../../../types/domain';
import { useFixedList, usePipelineStages } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SimpleBarChart, TargetChart } from '../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useCompanyFigures } from '../../backoffice/api';
import { useDeals } from '../api';
import { FollowUpAgingCard } from '../components/FollowUpAgingCard';
import { QuotationConversionReport } from '../components/QuotationConversionReport';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';

interface StageRow {
  id: DealStage;
  name: string;
  deals: number;
  value: number;
  probability: number;
  weighted: number;
}

export function SalesReportsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const navigate = useNavigate();
  const inScope = useDataScope();
  const k = useColumnKit<StageRow>();
  const { data, isLoading, isError, refetch } = useDeals();
  // Deals imported from an old system (migrated) are history: no stage, win or loss figure counts them.
  const deals = useMemo(() => (data ?? []).filter((d) => !d.migrated && inScope(d)), [data, inScope]);
  const months = useCompanyFigures().data?.months ?? [];
  const pipelineStages = usePipelineStages();
  const lostReasons = useFixedList('lossReasons');

  const stages = useMemo<StageRow[]>(
    () =>
      pipelineStages.map((s) => {
        const own = deals.filter((d) => d.stage === s.id);
        const value = own.reduce((v, d) => v + d.value, 0);
        return {
          id: s.id,
          name: f.l(s.label),
          deals: own.length,
          value,
          probability: s.probability,
          weighted: (value * s.probability) / 100
        };
      }),
    [deals, f, pipelineStages]
  );

  const lost = lostReasons
    .map((r) => ({
      name: f.l(r.label),
      value: deals.filter((d) => d.stage === 'lost' && d.lostReason === r.id).length,
      color: 'var(--color-chart-red)'
    }))
    .filter((r) => r.value > 0);
  const money = (v: number) => f.money(v, { compact: true });
  const won = deals.filter((d) => d.stage === 'won' || d.stage === 'handover');
  const lostCount = deals.filter((d) => d.stage === 'lost').length;
  const wonValue = won.reduce((s, d) => s + d.value, 0);

  const columns = useMemo<ColumnDef<StageRow>[]>(
    () => [
      k.text('name', t('reports.col.stage'), (r) => r.name, true),
      k.number('deals', t('reports.col.deals'), (r) => r.deals),
      k.money('value', t('reports.col.value'), (r) => r.value),
      k.percent('probability', t('reports.col.probability'), (r) => r.probability),
      k.money('weighted', t('reports.col.weighted'), (r) => r.weighted)
    ],

    [k, t]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader title={t('reports.title')} description={t('reports.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('reports.totalDeals'), value: f.number(deals.length), to: '/sales/pipeline' },
          {
            label: t('pipeline.wonValue'),
            value: money(wonValue),
            sub: t('pipeline.includesHandover'),
            to: '/sales/pipeline?stage=won'
          },
          {
            label: t('pipeline.winRate'),
            value: f.percent(won.length + lostCount ? (won.length / (won.length + lostCount)) * 100 : 0, 1),
            sub: t('pipeline.wonVsLost'),
            to: '/sales/pipeline?stage=won'
          },
          {
            label: t('reports.avgDeal'),
            value: money(won.length ? wonValue / won.length : 0),
            to: '/sales/pipeline?stage=won'
          }
        ]}
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[320px] rounded-xl" />
          <Skeleton className="h-[320px] rounded-xl" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title={t('reports.actualVsTarget')} subtitle={t('dashboard.last12')} />
            <TargetChart
              data={months}
              format={money}
              names={{ sales: t('reports.actual'), target: t('targets.col.target') }}
            />
          </Card>
          <Card>
            <CardHeader title={t('reports.byStage')} action={<DrilldownLink route="/sales/pipeline" />} />
            <SimpleBarChart
              data={stages.map((s) => ({
                name: s.name,
                value: s.deals,
                color: pipelineStages.find((p) => p.id === s.id)?.color
              }))}
              format={(v) => f.number(v)}
              label={t('reports.col.deals')}
              horizontal
            />
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader
              title={t('reports.lostReasons')}
              action={<DrilldownLink route="/sales/pipeline" filters={{ stage: 'lost' }} />}
            />
            {lost.length ? (
              <SimpleBarChart data={lost} format={(v) => f.number(v)} label={t('reports.col.deals')} horizontal />
            ) : (
              <EmptyState icon={ChartColumnIcon} title={t('reports.noLost')} className="py-8" />
            )}
          </Card>
        </div>
      )}
      <DataTable<StageRow>
        data={stages}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="sales-report"
        exportTitle={t('reports.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('reports.search')}
        onRowClick={(r) => void navigate({ to: '/sales/pipeline', search: { stage: r.id } })}
      />
      <QuotationConversionReport />
      <FollowUpAgingCard />
    </div>
  );
}
