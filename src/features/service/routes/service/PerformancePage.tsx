import { useTranslation } from 'react-i18next';
import { LifeBuoyIcon } from 'lucide-react';
import { useFormat } from '../../../../lib/format';
import { Card, CardHeader } from '../../../../components/ui/Card';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { ErrorState } from '../../../../components/ui/ErrorState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { SimpleBarChart } from '../../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useTickets } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useMaintenanceTeam } from '../../../../hooks/useLookups';
import { DrilldownLink } from '../../../../components/ui/DrilldownLink';

export function PerformancePage() {
  const maintenanceTeam = useMaintenanceTeam();
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useTickets();
  const rows = data ?? [];
  const responded = rows.filter((x) => x.firstResponseAt);
  const hours = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
  const avgResponse = responded.length
    ? responded.reduce((s, x) => s + hours(x.openedAt, x.firstResponseAt ?? x.openedAt), 0) / responded.length
    : 0;
  const rated = rows.filter((x) => x.csat !== undefined);
  const csat = rated.length ? rated.reduce((s, x) => s + (x.csat ?? 0), 0) / rated.length : 0;
  const closed = rows.filter((x) => x.resolvedAt);
  const inSla = responded.length
    ? (responded.filter((x) => (x.firstResponseAt ?? '') <= x.slaDue).length / responded.length) * 100
    : 0;
  const perTech = maintenanceTeam.map((e) => {
    const own = rated.filter((x) => x.techId === e.id);
    return {
      name: f.l(e.name).split(' ')[0],
      value: own.length ? Math.round((own.reduce((s, x) => s + (x.csat ?? 0), 0) / own.length) * 10) / 10 : 0
    };
  });
  const perPriority = (['critical', 'high', 'medium', 'low'] as const).map((p) => {
    const list = responded.filter((x) => x.priority === p);
    return {
      name: t(`status.${p}`),
      value: list.length
        ? Math.round(
            (list.reduce((s, x) => s + hours(x.openedAt, x.firstResponseAt ?? x.openedAt), 0) / list.length) * 10
          ) / 10
        : 0
    };
  });

  return (
    <div className={page}>
      <PageHeader title={t('svc.perf.title')} description={t('svc.perf.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('svc.perf.response'),
            value: t('svc.perf.hours', { n: f.number(avgResponse, { maximumFractionDigits: 1 }) })
          },
          { label: t('svc.perf.sla'), value: f.percent(inSla, 1), to: '/service/reports' },
          {
            label: t('svc.perf.csat'),
            value: `★ ${f.number(csat, { maximumFractionDigits: 1 })}`,
            sub: t('svc.perf.ratings', { n: f.number(rated.length) })
          },
          { label: t('svc.perf.closed'), value: f.number(closed.length) }
        ]}
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={LifeBuoyIcon} title={t('svc.emptyTitle')} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              title={t('svc.perf.byTech')}
              action={<DrilldownLink route="/service/reports" label={t('svcRep.title')} />}
            />
            <SimpleBarChart data={perTech} format={(v) => f.number(v)} label={t('svc.perf.csat')} />
          </Card>
          <Card>
            <CardHeader
              title={t('svc.perf.byPriority')}
              action={<DrilldownLink route="/service/reports" label={t('svcRep.tab.breaches')} />}
            />
            <SimpleBarChart data={perPriority} format={(v) => f.number(v)} label={t('svc.perf.response')} />
          </Card>
        </div>
      )}
    </div>
  );
}
