import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Avatar } from '../../../components/ui/Avatar';

import { cityById } from '../../../config/cities';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';
import { useClientById } from '../../../hooks/useLookups';
import { agingBucketText, agingColors } from '../../finance/aging';

export function TopClients({ data }: { data: DashboardData }) {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v, { compact: true });
  const totalAr = data.receivables.reduce((s, r) => s + r.amount, 0);

  return (
    <Card className="flex flex-col">
      <CardHeader title={t('dashboard.topClientsTitle')} subtitle={t('dashboard.last12')} />
      <ul className="flex-1 space-y-0.5 px-2">
        {data.topClients.map((c) => {
          const client = clientById(c.clientId);
          return (
            <li key={c.clientId}>
              <Link
                to="/clients/$clientId"
                params={{ clientId: c.clientId }}
                className="flex items-center gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-surface-2/70"
              >
                <Avatar name={f.l(client?.name)} seed={client?.id} square size="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{f.l(client?.name)}</span>
                  <span className="block text-xs text-fg-subtle">
                    {f.l(cityById[client?.cityId ?? '']?.name)} ·{' '}
                    {t('dashboard.projectsCount', { n: f.number(c.projects) })}
                  </span>
                </span>
                <span className="text-[13px] font-semibold tabular-nums">{money(c.revenue)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 border-t border-line px-5 py-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-fg">{t('dashboard.receivables')}</span>
          <span className="font-semibold tabular-nums">{money(totalAr)}</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full" role="img" aria-label={t('dashboard.receivables')}>
          {data.receivables.map((r, i) => (
            <div key={r.bucket} style={{ width: `${(r.amount / totalAr) * 100}%`, backgroundColor: agingColors[i] }} />
          ))}
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1 text-[11px]">
          {data.receivables.map((r, i) => (
            <div key={r.bucket}>
              <span className="flex items-center gap-1 text-fg-subtle">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: agingColors[i] }} />
                {agingBucketText(t, r.bucket)}
              </span>
              <span className="font-medium tabular-nums">{money(r.amount)}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
