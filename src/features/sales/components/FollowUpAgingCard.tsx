import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CalendarCheckIcon } from 'lucide-react';
import { useDataScope } from '../../../hooks/useDataScope';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { useLeads } from '../../handoff/api';
import { agingBuckets, followUpAging, type AgingBucket } from '../followUpAging';

const bucketTone: Record<AgingBucket, string> = {
  notDue: 'text-fg-muted',
  d1to3: 'text-warning',
  d4to7: 'text-warning',
  d8to14: 'text-danger',
  d15plus: 'text-danger font-semibold'
};

/** Open leads per engineer by how overdue their next follow-up is. Overdue leads also escalate to the Sales Manager. */
export function FollowUpAgingCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const inScope = useDataScope();
  const { data, isLoading, isError, refetch } = useLeads();
  const rows = useMemo(() => followUpAging((data ?? []).filter(inScope)), [data, inScope]);
  const totals = agingBuckets.map((b) => rows.reduce((sum, r) => sum + r.buckets[b], 0));

  return (
    <Card>
      <CardHeader title={t('reports.aging.title')} subtitle={t('reports.aging.subtitle')} />
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading ? (
        <Skeleton className="m-5 h-40 rounded-xl" />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarCheckIcon} title={t('reports.aging.empty')} className="py-8" />
      ) : (
        <div className="overflow-x-auto px-5 pb-5">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-xs text-fg-subtle">
                <th className="py-2 text-start font-medium">{t('reports.aging.engineer')}</th>
                {agingBuckets.map((b) => (
                  <th key={b} className="py-2 text-end font-medium">
                    {t(`reports.aging.bucket.${b}`)}
                  </th>
                ))}
                <th className="py-2 text-end font-medium">{t('reports.aging.noDate')}</th>
                <th className="py-2 text-end font-medium">{t('reports.aging.total')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.ownerId} className="border-b border-line/60">
                  <td className="py-2">
                    <Link
                      to="/sales/leads"
                      search={{ owner: r.ownerId }}
                      className="text-fg hover:text-accent hover:underline"
                    >
                      {f.l(employeeById(r.ownerId)?.name)}
                    </Link>
                  </td>
                  {agingBuckets.map((b) => (
                    <td
                      key={b}
                      className={cn('py-2 text-end tabular-nums', r.buckets[b] > 0 ? bucketTone[b] : 'text-fg-subtle')}
                    >
                      {f.number(r.buckets[b])}
                    </td>
                  ))}
                  <td className="py-2 text-end tabular-nums text-fg-subtle">{f.number(r.noDate)}</td>
                  <td className="py-2 text-end font-medium tabular-nums">{f.number(r.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="py-2">{t('reports.aging.total')}</td>
                {totals.map((v, i) => (
                  <td key={agingBuckets[i]} className="py-2 text-end tabular-nums">
                    {f.number(v)}
                  </td>
                ))}
                <td className="py-2 text-end tabular-nums">{f.number(rows.reduce((s, r) => s + r.noDate, 0))}</td>
                <td className="py-2 text-end tabular-nums">{f.number(rows.reduce((s, r) => s + r.total, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
