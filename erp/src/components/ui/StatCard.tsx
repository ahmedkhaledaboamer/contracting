import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { TrendingDownIcon, TrendingUpIcon, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from './Card';
import { cn } from '../../lib/cn';
import { useFormat } from '../../lib/format';
interface StatCardProps {
  label: string;
  value: string;
  delta?: number;
  /** A second figure under the value. */
  sub?: string;
  spark?: number[];
  icon?: LucideIcon;
  /** When true, a negative delta is good (e.g. expenses, delays). */
  invert?: boolean;
  color?: string;
  onClick?: () => void;
}
export function StatCard({
  label,
  value,
  delta,
  sub,
  spark,
  icon: Icon,
  invert,
  color = 'var(--color-chart-brand)',
  onClick
}: StatCardProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const positive = delta !== undefined && (invert ? delta <= 0 : delta >= 0);
  const data = spark?.map((v, i) => ({
    i,
    v
  }));
  return (
    <Card
      className={cn(
        'group relative overflow-hidden p-4 transition-shadow duration-200',
        onClick && 'cursor-pointer hover:shadow-pop'
      )}
      onClick={onClick}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-fg-muted">{label}</p>
        {Icon && (
          <span className="flex size-7 items-center justify-center rounded-lg bg-surface-2 text-fg-subtle">
            <Icon className="size-3.5" />
          </span>
        )}
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[22px] font-semibold tracking-tight text-fg tabular-nums">{value}</p>
          {sub && <p className="truncate text-[11px] text-fg-subtle">{sub}</p>}
          {delta !== undefined && (
            <p className="mt-1 flex items-center gap-1 text-xs">
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 font-medium tabular-nums',
                  positive ? 'text-success' : 'text-danger'
                )}
              >
                {delta >= 0 ? <TrendingUpIcon className="size-3.5" /> : <TrendingDownIcon className="size-3.5" />}
                {delta >= 0 ? '+' : ''}
                {f.number(delta, {
                  maximumFractionDigits: 1
                })}
                %
              </span>
              <span className="text-fg-subtle">{t('common.vsLastPeriod')}</span>
            </p>
          )}
        </div>
        {data && (
          <div className="h-10 w-24 shrink-0" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data}
                margin={{
                  top: 2,
                  bottom: 2,
                  left: 0,
                  right: 0
                }}
              >
                <Area
                  type="monotone"
                  dataKey="v"
                  stroke={color}
                  strokeWidth={1.75}
                  fill={color}
                  fillOpacity={0.08}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
  );
}
