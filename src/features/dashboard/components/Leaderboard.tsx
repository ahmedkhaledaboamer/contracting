import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { TrophyIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Avatar } from '../../../components/ui/Avatar';
import { ProgressBar } from '../../../components/ui/ProgressBar';

import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import type { DashboardData } from '../api';
import { useEmployeeById } from '../../../hooks/useLookups';

export function Leaderboard({ data }: { data: DashboardData }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const rows = [...data.engineers]
    .map((e) => ({ ...e, pct: e.target ? (e.actual / e.target) * 100 : 0 }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <Card>
      <CardHeader
        title={t('dashboard.leaderboardTitle')}
        subtitle={t('dashboard.thisMonth')}
        icon={<TrophyIcon className="size-4 text-amber-500" />}
      />
      <div className="overflow-x-auto px-5 pb-4">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-xs text-fg-subtle">
              <th className="pb-2 text-start font-medium">#</th>
              <th className="pb-2 text-start font-medium">{t('dashboard.engineer')}</th>
              <th className="pb-2 text-start font-medium">{t('dashboard.achievement')}</th>
              <th className="pb-2 text-end font-medium">{t('dashboard.won')}</th>
              <th className="pb-2 text-end font-medium">{t('dashboard.winRate')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => {
              const emp = employeeById(r.id);
              return (
                <tr key={r.id}>
                  <td className="py-2.5 pe-2">
                    <span
                      className={cn(
                        'flex size-5 items-center justify-center rounded-full text-[10px] font-bold tabular-nums',
                        i === 0 ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' : 'bg-surface-2 text-fg-subtle'
                      )}
                    >
                      {f.number(i + 1)}
                    </span>
                  </td>
                  <td className="py-2.5 pe-3">
                    <div className="flex items-center gap-2">
                      <Avatar name={f.l(emp?.name)} seed={emp?.id} size="sm" />
                      <span className="whitespace-nowrap font-medium">{f.l(emp?.name)}</span>
                    </div>
                  </td>
                  <td className="min-w-[140px] py-2.5 pe-3">
                    <div className="flex items-center gap-2">
                      <ProgressBar
                        value={r.pct}
                        tone={r.pct >= 100 ? 'success' : r.pct >= 80 ? 'primary' : 'warning'}
                        label={t('dashboard.achievement')}
                      />
                      <span className="w-10 text-end text-xs font-medium tabular-nums">{f.percent(r.pct)}</span>
                    </div>
                  </td>
                  <td className="py-2.5 text-end tabular-nums">
                    <Link
                      to="/sales/pipeline"
                      search={{ stage: 'won', owner: r.id }}
                      className="hover:text-accent hover:underline"
                    >
                      {f.number(r.won)}
                    </Link>
                  </td>
                  <td className="py-2.5 text-end tabular-nums text-fg-muted">{f.percent(r.winRate)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
