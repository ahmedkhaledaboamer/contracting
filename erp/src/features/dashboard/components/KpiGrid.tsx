import { useTranslation } from 'react-i18next';
import { useNavigate } from '@tanstack/react-router';
import {
  CircleDollarSignIcon,
  FolderKanbanIcon,
  PercentIcon,
  ReceiptIcon,
  TrendingUpIcon,
  TriangleAlertIcon,
  UserPlusIcon,
  WalletIcon
} from 'lucide-react';
import { StatCard } from '../../../components/ui/StatCard';
import { useFormat } from '../../../lib/format';
import type { DashboardData, Kpi } from '../api';
import { scopeSearch } from '../../../lib/dashboardScope';

/**
 * Undefined when there is no earlier period to compare with, so no change is shown. An earlier period worth less
 * than 5% of this one (records only started part-way through it) counts as none: "+9,985%" says nothing useful.
 */
function delta(k: Kpi): number | undefined {
  if (!k.prev || k.prev === k.value || Math.abs(k.prev) < Math.abs(k.value) * 0.05) return undefined;
  return ((k.value - k.prev) / Math.abs(k.prev)) * 100;
}

export function KpiGrid({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const scope = scopeSearch(data.scope);
  const { kpis } = data;
  const money = (v: number) => f.money(v, { compact: true });

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('dashboard.kpi.sales')}
          value={money(kpis.sales.value)}
          delta={delta(kpis.sales)}
          spark={kpis.sales.spark}
          icon={TrendingUpIcon}
          onClick={() => navigate({ to: '/sales/reports' })}
        />
        <StatCard
          label={t('dashboard.kpi.revenue')}
          value={money(kpis.revenue.value)}
          delta={delta(kpis.revenue)}
          spark={kpis.revenue.spark}
          icon={CircleDollarSignIcon}
          color="var(--color-chart-green)"
          onClick={() => navigate({ to: '/finance/invoices', search: scope })}
        />
        <StatCard
          label={t('dashboard.kpi.expenses')}
          value={money(kpis.expenses.value)}
          delta={delta(kpis.expenses)}
          spark={kpis.expenses.spark}
          icon={ReceiptIcon}
          invert
          color="var(--color-chart-amber)"
          onClick={() => navigate({ to: '/finance/payables' })}
        />
        <StatCard
          label={t('dashboard.kpi.profit')}
          value={money(kpis.profit.value)}
          delta={delta(kpis.profit)}
          spark={kpis.profit.spark}
          icon={WalletIcon}
          color="var(--color-chart-sky)"
          onClick={() => navigate({ to: '/finance/reports' })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label={t('dashboard.kpi.openProjects')}
          value={f.number(kpis.openProjects.value)}
          delta={delta(kpis.openProjects)}
          icon={FolderKanbanIcon}
          onClick={() => navigate({ to: '/projects', search: { ...scope, status: 'open' } })}
        />
        <StatCard
          label={t('dashboard.kpi.delayed')}
          value={f.number(kpis.delayedProjects.value)}
          delta={delta(kpis.delayedProjects)}
          icon={TriangleAlertIcon}
          invert
          onClick={() => navigate({ to: '/projects', search: { ...scope, status: 'delayed' } })}
        />
        <StatCard
          label={t('dashboard.kpi.newClients')}
          value={f.number(kpis.newClients.value)}
          delta={delta(kpis.newClients)}
          icon={UserPlusIcon}
          onClick={() => navigate({ to: '/clients' })}
        />
        <StatCard
          label={t('dashboard.kpi.conversion')}
          value={f.percent(kpis.conversion.value, 1)}
          sub={t('dashboard.kpi.conversionValue', { v: f.percent(kpis.conversionValue.value, 1) })}
          delta={delta(kpis.conversion)}
          icon={PercentIcon}
          onClick={() => navigate({ to: '/sales/pipeline', search: { ...scope, stage: 'won' } })}
        />
      </div>
    </div>
  );
}
