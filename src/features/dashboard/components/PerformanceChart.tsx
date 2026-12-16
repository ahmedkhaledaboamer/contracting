import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardHeader } from '../../../components/ui/Card';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { ChartTooltip } from '../../../components/ui/ChartTooltip';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

type Mode = 'pnl' | 'cash';

export function PerformanceChart({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const [mode, setMode] = useState<Mode>('pnl');
  const money = (v: number) => f.money(v, { compact: true });
  const names = {
    revenue: t('dashboard.series.revenue'),
    expenses: t('dashboard.series.expenses'),
    profit: t('dashboard.series.profit'),
    cashIn: t('dashboard.series.cashIn'),
    cashOut: t('dashboard.series.cashOut')
  };
  const legend =
    mode === 'pnl'
      ? [
          { key: 'revenue', color: 'var(--color-chart-brand)' },
          { key: 'expenses', color: 'var(--color-line-strong)' },
          { key: 'profit', color: 'var(--color-chart-green)' }
        ]
      : [
          { key: 'cashIn', color: 'var(--color-chart-green)' },
          { key: 'cashOut', color: 'var(--color-chart-rose)' }
        ];

  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title={mode === 'pnl' ? t('dashboard.pnlTitle') : t('dashboard.cashTitle')}
        subtitle={t('dashboard.last12')}
        action={
          <SegmentedControl<Mode>
            ariaLabel={t('dashboard.chartMode')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'pnl', label: t('dashboard.pnl') },
              { value: 'cash', label: t('dashboard.cashFlow') }
            ]}
          />
        }
      />

      <div className="flex flex-wrap gap-4 px-5 text-xs text-fg-muted">
        {legend.map((l) => (
          <span key={l.key} className="flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ backgroundColor: l.color }} />
            {names[l.key as keyof typeof names]}
          </span>
        ))}
      </div>
      <div className="h-[280px] px-2 pb-3 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data.months} margin={{ top: 8, right: 12, left: 12, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" strokeDasharray="3 3" />
            <XAxis
              dataKey="month"
              reversed={f.isRtl}
              tickFormatter={(v: string) => f.date(v, 'month')}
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
              width={f.isRtl ? 92 : 64}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-surface-2)' }}
              content={<ChartTooltip format={money} labelFormat={(l) => f.date(String(l), 'medium')} names={names} />}
            />
            {mode === 'pnl' ? (
              <>
                <Bar dataKey="revenue" fill="var(--color-chart-brand)" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="expenses" fill="var(--color-line-strong)" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Line dataKey="profit" type="monotone" stroke="var(--color-chart-green)" strokeWidth={2} dot={false} />
              </>
            ) : (
              <>
                <Area
                  dataKey="cashIn"
                  type="monotone"
                  stroke="var(--color-chart-green)"
                  strokeWidth={2}
                  fill="var(--color-chart-green)"
                  fillOpacity={0.08}
                />
                <Area
                  dataKey="cashOut"
                  type="monotone"
                  stroke="var(--color-chart-rose)"
                  strokeWidth={2}
                  fill="var(--color-chart-rose)"
                  fillOpacity={0.06}
                />
              </>
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
