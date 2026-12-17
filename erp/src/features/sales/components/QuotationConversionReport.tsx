import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChartColumnIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import { useFixedList } from '../../../hooks/useFixedLists';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { reportPeriods, type ReportPeriod } from '../../../lib/drilldownSearch';
import { periodsFor } from '../../../utils/periods';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Select } from '../../../components/ui/Input';
import { SimpleBarChart } from '../../../components/ui/SimpleBarChart';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useContracts, useQuotations } from '../../handoff/api';
import { useProjects } from '../../operations/api';
import { useDeals } from '../api';
import {
  conversionBy,
  conversionSteps,
  lostReasonCounts,
  summarize,
  type ConversionSummary
} from '../quotationConversion';

/** Quotation conversion (proposal p.8): sent → accepted / signed → project, per engineer and per month. */
export function QuotationConversionReport() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const inScope = useDataScope();
  const quotations = useQuotations();
  const contracts = useContracts();
  const deals = useDeals();
  const projects = useProjects();
  const [period, setPeriod] = useState<ReportPeriod>('all');
  const isLoading = quotations.isLoading || contracts.isLoading || deals.isLoading;
  const isError = quotations.isError || contracts.isError || deals.isError;

  const steps = useMemo(() => {
    const range = period === 'all' ? undefined : periodsFor(period, currentTime()).current;
    const startOf = new Map((projects.data ?? []).map((p) => [p.code, p.startDate]));
    return conversionSteps(
      (quotations.data ?? []).filter(inScope).filter((q) => {
        if (!range) return true;
        const at = new Date(q.createdAt).getTime();
        return at >= range.start && at < range.end;
      }),
      contracts.data ?? [],
      deals.data ?? [],
      (code) => startOf.get(code)
    );
  }, [quotations.data, contracts.data, deals.data, projects.data, inScope, period]);

  const total = summarize('all', steps);
  const byEngineer = useMemo(() => conversionBy(steps, (s) => s.ownerId), [steps]);
  const byMonth = useMemo(
    () => conversionBy(steps, (s) => s.createdAt.slice(0, 7)).sort((a, b) => b.key.localeCompare(a.key)),
    [steps]
  );
  const lost = lostReasonCounts(steps);
  const lostReasons = useFixedList('lossReasons');
  const reasonLabel = (id: string) =>
    id === 'expired' || id === 'unknown'
      ? t(`quoteConv.reason.${id}`)
      : f.l(lostReasons.find((r) => r.id === id)?.label) || id;
  const days = (v: number | null) => (v === null ? '—' : t('quoteConv.days', { n: f.number(v) }));

  const k = useColumnKit<ConversionSummary>();
  const shared = useMemo<ColumnDef<ConversionSummary>[]>(
    () => [
      k.number('sent', t('quoteConv.sent'), (r) => r.sent),
      k.number('accepted', t('quoteConv.accepted'), (r) => r.accepted),
      k.number('signed', t('quoteConv.signed'), (r) => r.signed),
      k.number('converted', t('quoteConv.converted'), (r) => r.converted),
      k.number('lost', t('quoteConv.lost'), (r) => r.lost),
      k.percent('signRate', t('quoteConv.signRate'), (r) => r.signRate),
      k.percent('conversionRate', t('quoteConv.conversionRate'), (r) => r.conversionRate),
      k.number('avgDaysToSign', t('quoteConv.avgDaysToSign'), (r) => r.avgDaysToSign ?? 0),
      k.number('avgDaysToProject', t('quoteConv.avgDaysToProject'), (r) => r.avgDaysToProject ?? 0)
    ],
    [k, t]
  );
  const engineerColumns = useMemo<ColumnDef<ConversionSummary>[]>(
    () => [k.employee('engineer', t('quoteConv.engineer'), (r) => r.key), ...shared],
    [k, t, shared]
  );
  const monthColumns = useMemo<ColumnDef<ConversionSummary>[]>(
    () => [k.text('month', t('quoteConv.month'), (r) => r.key, true), ...shared],
    [k, t, shared]
  );

  return (
    <Card>
      <CardHeader
        title={t('quoteConv.title')}
        subtitle={t('quoteConv.subtitle')}
        action={
          <label className="text-xs text-fg-subtle">
            <span className="sr-only">{t('drill.period')}</span>
            <Select
              className="h-8 w-40 text-xs"
              value={period}
              aria-label={t('drill.period')}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
            >
              {reportPeriods.map((p) => (
                <option key={p} value={p}>
                  {t(`drill.periods.${p}`)}
                </option>
              ))}
            </Select>
          </label>
        }
      />
      <div className="space-y-4 px-5 pb-5">
        <StatTiles
          isLoading={isLoading}
          tiles={[
            { label: t('quoteConv.sent'), value: f.number(total.sent), to: '/sales/quotations?status=approved' },
            {
              label: t('quoteConv.signed'),
              value: f.number(total.signed),
              sub: t('quoteConv.rateSub', { rate: f.percent(total.signRate, 1) }),
              to: '/sales/contracts'
            },
            {
              label: t('quoteConv.converted'),
              value: f.number(total.converted),
              sub: t('quoteConv.rateSub', { rate: f.percent(total.conversionRate, 1) }),
              to: '/projects'
            },
            { label: t('quoteConv.avgDaysToSign'), value: days(total.avgDaysToSign) },
            { label: t('quoteConv.avgDaysToProject'), value: days(total.avgDaysToProject) }
          ]}
        />
        <p className="text-xs text-fg-subtle">{t('quoteConv.note')}</p>
        <DataTable<ConversionSummary>
          data={byEngineer}
          columns={engineerColumns}
          getRowId={(r) => r.key}
          isLoading={isLoading}
          isError={isError}
          initialSorting={[{ id: 'conversionRate', desc: true }]}
          exportName="quotation-conversion-by-engineer"
          exportTitle={t('quoteConv.byEngineer')}
          canExport={can('sales', 'export')}
          onRowClick={(r) => void navigate({ to: '/sales/quotations', search: { owner: r.key } })}
          pageSize={10}
          emptyState={<EmptyState icon={ChartColumnIcon} title={t('quoteConv.empty')} />}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <DataTable<ConversionSummary>
            data={byMonth}
            columns={monthColumns}
            getRowId={(r) => r.key}
            isLoading={isLoading}
            isError={isError}
            exportName="quotation-conversion-by-month"
            exportTitle={t('quoteConv.byMonth')}
            canExport={can('sales', 'export')}
            pageSize={6}
            emptyState={<EmptyState icon={ChartColumnIcon} title={t('quoteConv.empty')} />}
          />
          <div>
            <p className="mb-1 text-[13px] font-medium">{t('quoteConv.lostReasons')}</p>
            {Object.keys(lost).length ? (
              <SimpleBarChart
                data={Object.entries(lost).map(([id, n]) => ({
                  name: reasonLabel(id),
                  value: n,
                  color: 'var(--color-chart-red)'
                }))}
                format={(v) => f.number(v)}
                label={t('quoteConv.lost')}
              />
            ) : (
              <EmptyState icon={ChartColumnIcon} title={t('reports.noLost')} className="py-8" />
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
