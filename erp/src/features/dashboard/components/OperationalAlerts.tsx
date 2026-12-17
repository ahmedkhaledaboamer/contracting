import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SirenIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { useFormat } from '../../../lib/format';
import { useEmployeeName } from '../../../hooks/useLookups';
import type { DashboardData } from '../api';
import type { AlertSeverity } from '../alerts';

const TONE: Record<AlertSeverity, 'danger' | 'warning' | 'neutral'> = {
  high: 'danger',
  medium: 'warning',
  low: 'neutral'
};

/**
 * DASH-08 operational alerts: each row opens its source record and states the reason, the owner, the due date, the
 * severity and the suggested action.
 */
export function OperationalAlerts({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const router = useRouter();
  const employeeName = useEmployeeName();
  const { rows, total, high } = data.alerts;

  return (
    <Card>
      <CardHeader
        title={t('dashboard.alerts.title')}
        subtitle={t('dashboard.alerts.sub', { total: f.number(total), high: f.number(high) })}
        icon={<SirenIcon className="size-4 text-danger" />}
      />
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-fg-subtle">{t('dashboard.alerts.empty')}</p>
      ) : (
        <div className="overflow-x-auto px-5 pb-5">
          <table className="w-full text-xs">
            <thead className="text-fg-subtle">
              <tr className="border-b border-line">
                <th className="py-2 text-start font-medium">{t('dashboard.alerts.severity')}</th>
                <th className="py-2 text-start font-medium">{t('dashboard.alerts.reason')}</th>
                <th className="py-2 text-start font-medium">{t('dashboard.alerts.owner')}</th>
                <th className="py-2 text-end font-medium">{t('dashboard.alerts.due')}</th>
                <th className="py-2 text-start font-medium">{t('dashboard.alerts.action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((a) => (
                <tr
                  key={a.id}
                  className="cursor-pointer hover:bg-surface-2/70"
                  onClick={() => router.history.push(a.link)}
                >
                  <td className="py-2 pe-2">
                    <Badge tone={TONE[a.severity]}>{t(`dashboard.alerts.sev.${a.severity}`)}</Badge>
                  </td>
                  <td className="py-2 pe-2">
                    <a
                      href={a.link}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        router.history.push(a.link);
                      }}
                      className="font-medium hover:text-accent hover:underline"
                    >
                      {t(`dashboard.alerts.why.${a.kind}`, {
                        ref: a.ref,
                        days: f.number(a.days),
                        amount: a.kind === 'overdueInvoice' ? f.money(a.amount ?? 0) : f.number(a.amount ?? 0)
                      })}
                    </a>
                  </td>
                  <td className="py-2 pe-2">{(a.ownerId && employeeName(a.ownerId, f.l)) || '—'}</td>
                  <td className="py-2 pe-2 text-end tabular-nums">{f.date(a.due)}</td>
                  <td className="py-2 text-fg-subtle">{t(`dashboard.alerts.do.${a.kind}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
