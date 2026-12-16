import { useTranslation } from 'react-i18next';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, CardHeader } from '../../../components/ui/Card';
import { ChartTooltip } from '../../../components/ui/ChartTooltip';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

export function RevenueBySystem({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const total = data.bySystem.reduce((s, x) => s + x.value, 0);
  const rows = data.bySystem.map((s) => ({
    name: f.l(systemById[s.system].label),
    value: s.value,
    color: systemById[s.system].color,
    id: s.system
  }));
  const money = (v: number) => f.money(v, { compact: true });

  return (
    <Card>
      <CardHeader title={t('dashboard.bySystemTitle')} subtitle={t('dashboard.last12')} />
      <div className="flex flex-col items-center gap-4 px-5 pb-5 sm:flex-row lg:flex-col 2xl:flex-row">
        <div className="relative size-[150px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="value"
                nameKey="name"
                innerRadius={50}
                outerRadius={72}
                paddingAngle={2}
                stroke="none"
                isAnimationActive={false}
              >
                {rows.map((r) => (
                  <Cell key={r.id} fill={r.color} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip format={money} />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[11px] text-fg-subtle">{t('common.total')}</span>
            <span className="text-sm font-semibold tabular-nums">{money(total)}</span>
          </div>
        </div>
        <ul className="w-full space-y-1.5">
          {rows.slice(0, 6).map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-xs">
              <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: r.color }} />
              <span className="min-w-0 flex-1 truncate text-fg-muted">{r.name}</span>
              <span className="font-medium tabular-nums">{f.percent((r.value / total) * 100)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
