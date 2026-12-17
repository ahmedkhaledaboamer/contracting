import { useTranslation } from 'react-i18next';
import { DownloadIcon, FileSpreadsheetIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../store';
import { setRange, type DateRange } from '../../../store/filtersSlice';
import { usePermission } from '../../../hooks/usePermission';
import { getRole } from '../../../lib/permissions';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Button } from '../../../components/ui/Button';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { useDashboard } from '../api';
import { KpiGrid } from '../components/KpiGrid';
import { PerformanceChart } from '../components/PerformanceChart';
import { TargetGauge } from '../components/TargetGauge';
import { EngineerTargetsChart } from '../components/EngineerTargetsChart';
import { ConversionFunnel } from '../components/ConversionFunnel';
import { AttentionPanel } from '../components/AttentionPanel';
import { OperationalAlerts } from '../components/OperationalAlerts';
import { DelayedProjects } from '../components/DelayedProjects';
import { RevenueBySystem } from '../components/RevenueBySystem';
import { Leaderboard } from '../components/Leaderboard';
import { DepartmentScorecards } from '../components/DepartmentScorecards';
import { RevenueByRegion } from '../components/RevenueByRegion';
import { TopClients } from '../components/TopClients';
import { EmployeePerformance } from '../components/EmployeePerformance';
import { ProcurementWidgets } from '../../procurement/components/ProcurementWidgets';
import { PredictiveAlerts } from '../../ai/components/PredictiveAlerts';
import { GlanceRow } from '../components/GlanceRow';
import { AskAiCard } from '../../ai/components/AskAiCard';
import {
  CashPositionCard,
  CollectionsCard,
  FinancialOverview,
  ProjectHealthCard,
  SalesPerformanceCard
} from '../components/MoneySections';
import { DataFreshness } from '../components/DataFreshness';
import { DashboardFilters } from '../components/DashboardFilters';
import { useScopeText } from '../useScopeText';
import { DASHBOARD_TIME_ZONE, exportDashboardCsv } from '../exportDashboard';

function greetingKey(): string {
  const h = new Date().getHours();
  return h < 12 ? 'dashboard.morning' : h < 18 ? 'dashboard.afternoon' : 'dashboard.evening';
}

export function ManagementDashboard() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const range = useAppSelector((s) => s.filters.range);
  const scope = useAppSelector((s) => s.filters.scope);
  const { user, can, role } = usePermission();
  const { data, isLoading, isError, refetch, dataUpdatedAt, isFetching } = useDashboard();
  // DASH-09: every export states the period, branch, time zone, currency, who made it and when.
  const canExport = can('management', 'export');
  const filterText = useScopeText(scope);
  /** A calendar day (YYYY-MM-DD) as written, not moved by the browser's time zone. */
  const day = (iso: string) =>
    f.dateWith(`${iso}T00:00:00Z`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const exportMeta = () => ({
    range: t(`filters.${range}`),
    branch: filterText,
    user: f.l(user.name),
    generatedAt: new Date().toISOString()
  });

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('dashboard.title')}
        // The signed-in person and the role they signed in with, so a demo "CEO" login reads as its employee.
        description={t(greetingKey(), {
          name: t('dashboard.nameWithRole', { name: f.l(user.name).split(' ')[0], role: f.l(getRole(role).label) })
        })}
        actions={
          <>
            <SegmentedControl<DateRange>
              ariaLabel={t('filters.dateRange')}
              value={range}
              onChange={(v) => dispatch(setRange(v))}
              options={[
                { value: '30d', label: t('filters.30d') },
                { value: 'quarter', label: t('filters.quarter') },
                { value: 'ytd', label: t('filters.ytd') },
                { value: '12m', label: t('filters.12m') },
                { value: 'lastFy', label: t('filters.lastFy') }
              ]}
            />

            <Button
              size="sm"
              icon={<FileSpreadsheetIcon />}
              disabledReason={canExport ? undefined : t('common.noPermission')}
              disabled={!data}
              onClick={() => data && exportDashboardCsv(data, exportMeta(), t, f.isRtl)}
            >
              {t('dashboard.export.csv')}
            </Button>
            <Button
              size="sm"
              icon={<DownloadIcon />}
              disabledReason={canExport ? undefined : t('common.noPermission')}
              onClick={() => window.print()}
            >
              {t('common.exportPdf')}
            </Button>
          </>
        }
      />

      <DashboardFilters />

      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-[104px] rounded-xl" />
            ))}
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <Skeleton className="h-[360px] rounded-xl lg:col-span-2" />
            <Skeleton className="h-[360px] rounded-xl" />
          </div>
        </div>
      ) : (
        <>
          {/* TC-04: the one period every card, chart and export uses, with its time zone. */}
          <p className="text-xs text-fg-muted">
            {t('dashboard.periodCaption', {
              range: t(`filters.${range}`),
              from: day(data.period.from),
              to: day(data.period.to),
              tz: data.period.timeZone
            })}
          </p>
          {/* Printed (PDF) exports carry the same filters, time zone, currency and timestamp (DASH-09). */}
          <p className="hidden text-xs text-fg-muted print:block">
            {t('dashboard.export.printLine', {
              period: `${t(`filters.${range}`)} (${day(data.period.from)} – ${day(data.period.to)})`,
              branch: filterText,
              tz: data.period.timeZone,
              user: f.l(user.name),
              at: new Date().toLocaleString(f.isRtl ? 'ar-AE' : 'en-AE', { timeZone: DASHBOARD_TIME_ZONE })
            })}
          </p>
          <DataFreshness
            data={data}
            updatedAt={dataUpdatedAt}
            refreshing={isFetching}
            onRefresh={() => void refetch()}
          />
          <GlanceRow data={data} />
          <AskAiCard delayedCodes={data.delayed.map((p) => p.code)} />
          <KpiGrid data={data} />
          <FinancialOverview data={data} />
          <div className="grid gap-4 lg:grid-cols-3">
            <CashPositionCard data={data} />
            <SalesPerformanceCard data={data} />
            <CollectionsCard data={data} />
          </div>
          <ProjectHealthCard data={data} />
          {/* The four strongest signals here; the full list is in each department's dashboard and the assistant. */}
          <PredictiveAlerts limit={4} />
          <div className="grid gap-4 lg:grid-cols-3">
            <PerformanceChart data={data} />
            <TargetGauge data={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <EngineerTargetsChart data={data} />
            <ConversionFunnel data={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <AttentionPanel data={data} />
            <DelayedProjects data={data} />
            <RevenueBySystem data={data} />
          </div>
          <OperationalAlerts data={data} />
          <div className="grid gap-4 xl:grid-cols-2">
            <Leaderboard data={data} />
            <DepartmentScorecards data={data} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <RevenueByRegion data={data} />
            <TopClients data={data} />
          </div>
          <EmployeePerformance data={data} />
          <ProcurementWidgets />
        </>
      )}
    </div>
  );
}
