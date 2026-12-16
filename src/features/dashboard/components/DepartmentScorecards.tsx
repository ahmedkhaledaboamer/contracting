import { useTranslation } from 'react-i18next';
import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DeptIcon } from '../../../components/ui/DeptTag';
import { departmentById } from '../../../config/departments';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import type { DashboardData } from '../api';

export function DepartmentScorecards({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const fmt = (value: number, format: string) =>
    format === 'percent'
      ? f.percent(value, 1)
      : format === 'money'
        ? f.money(value)
        : t('common.daysValue', { n: f.number(value) });

  return (
    <Card>
      <CardHeader title={t('dashboard.deptTitle')} subtitle={t('dashboard.deptSub')} />
      <div className="grid gap-2 px-5 pb-5 sm:grid-cols-3">
        {data.departments.map((d) => {
          const dept = departmentById[d.dept];
          const good = d.goodWhenDown ? d.trend <= 0 : d.trend >= 0;
          return (
            <div key={d.dept} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2">
                <DeptIcon dept={d.dept} size="sm" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{f.l(dept.label)}</span>
                <span
                  className={cn(
                    'text-sm font-semibold tabular-nums',
                    d.score >= 80 ? 'text-success' : d.score >= 70 ? 'text-fg' : 'text-warning'
                  )}
                >
                  {f.number(d.score)}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-fg-subtle">{f.l(d.metric)}</p>
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium tabular-nums">{fmt(d.value, d.format)}</span>
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums',
                    good ? 'text-success' : 'text-danger'
                  )}
                >
                  {d.trend >= 0 ? <TrendingUpIcon className="size-3" /> : <TrendingDownIcon className="size-3" />}
                  {f.number(Math.abs(d.trend), { maximumFractionDigits: 1 })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
