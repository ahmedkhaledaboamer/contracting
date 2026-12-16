import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CircleCheckIcon, SirenIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { EmptyState } from '../../../components/ui/EmptyState';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';

import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';
import { useClientById } from '../../../hooks/useLookups';
import { scopeSearch } from '../../../lib/dashboardScope';

export function DelayedProjects({ data }: { data: DashboardData }) {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <Card>
      <CardHeader
        title={t('dashboard.delayedTitle')}
        subtitle={t('dashboard.delayedSub')}
        icon={<SirenIcon className="size-4 text-danger" />}
        action={
          <span className="flex items-center gap-2">
            <Badge tone="danger">{f.number(data.delayed.length)}</Badge>
            <DrilldownLink route="/projects" filters={{ ...scopeSearch(data.scope), status: 'delayed' }} />
          </span>
        }
      />

      {data.delayed.length === 0 ? (
        <EmptyState icon={CircleCheckIcon} title={t('dashboard.noDelays')} className="py-8" />
      ) : (
        <ul className="divide-y divide-line px-5 pb-3">
          {data.delayed.map((p) => {
            const client = clientById(p.clientId);
            return (
              <li key={p.code} className="py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: p.id }}
                      className="block truncate text-[13px] font-medium hover:text-accent hover:underline"
                    >
                      {f.l(p.title)}
                    </Link>
                    <Link
                      to="/clients/$clientId"
                      params={{ clientId: client?.id }}
                      className="block truncate text-xs text-fg-subtle hover:text-accent"
                    >
                      <span className="font-mono">{p.code}</span> · {f.l(client?.name)}
                    </Link>
                  </div>
                  <Badge tone="danger">{t('dashboard.daysLate', { n: f.number(p.daysLate) })}</Badge>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <ProgressBar
                    value={p.progress}
                    tone={p.progress < 60 ? 'danger' : 'warning'}
                    label={t('common.progress')}
                  />
                  <span className="w-9 text-end text-[11px] text-fg-subtle tabular-nums">{f.percent(p.progress)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
