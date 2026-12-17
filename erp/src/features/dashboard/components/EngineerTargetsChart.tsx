import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ChartTooltip } from '../../../components/ui/ChartTooltip';

import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';
import { useEmployeeById } from '../../../hooks/useLookups';

export function EngineerTargetsChart({ data }: { data: DashboardData }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v, { compact: true });
  const rows = data.engineers.map((e) => ({
    name: f.l(employeeById(e.id)?.name).split(' ')[0],
    target: e.target,
    actual: e.actual
  }));
  const names = { target: t('dashboard.target'), actual: t('dashboard.actual') };

  return (
    <Card>
      <CardHeader
        title={t('dashboard.engineersTitle')}
        subtitle={t('dashboard.thisMonth')}
        action={
          <div className="flex gap-3 text-xs text-fg-muted">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-line-strong" />
              {names.target}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-chart-brand" />
              {names.actual}
            </span>
          </div>
        }
      />

      <div className="h-[260px] px-2 pb-3">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 12, bottom: 0 }} barGap={3}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="name"
              reversed={f.isRtl}
              tick={{ fill: 'var(--color-fg-subtle)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              orientation={f.isRtl ? 'right' : 'left'}
              tickFormatter={money}
              tick={{ fill: 'var(--color-fg-subtle)', fontSize: 11, textAnchor: f.isRtl ? 'end' : undefined }}
              axisLine={false}
              tickLine={false}
              width={f.isRtl ? 92 : 60}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-2)' }}
              content={<ChartTooltip format={money} names={names} />}
            />
            <Bar dataKey="target" fill="var(--color-line-strong)" radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar dataKey="actual" fill="var(--color-chart-brand)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
