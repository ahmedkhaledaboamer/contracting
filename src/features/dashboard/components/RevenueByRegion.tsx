import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ChartTooltip } from '../../../components/ui/ChartTooltip';
import { cityById } from '../../../config/cities';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

export function RevenueByRegion({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const money = (v: number) => f.money(v, { compact: true });
  const rows = data.byCity.map((c) => ({ name: f.l(cityById[c.cityId].name), value: c.value }));

  return (
    <Card>
      <CardHeader title={t('dashboard.byRegionTitle')} subtitle={t('dashboard.byRegionSub')} />
      <div className="h-[300px] px-2 pb-3">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis
              type={'number'}
              reversed={f.isRtl}
              tickFormatter={money}
              tick={{ fill: 'var(--color-fg-subtle)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              orientation={f.isRtl ? 'right' : 'left'}
              width={100}
              tick={{ fill: 'var(--color-fg-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-2)' }}
              content={<ChartTooltip format={money} names={{ value: t('dashboard.series.revenue') }} />}
            />
            <Bar
              dataKey="value"
              fill="var(--color-chart-brand)"
              radius={f.isRtl ? [4, 0, 0, 4] : [0, 4, 4, 0]}
              maxBarSize={16}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
