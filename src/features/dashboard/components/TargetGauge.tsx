import { useTranslation } from 'react-i18next';
import { TargetIcon } from 'lucide-react';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

export function TargetGauge({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { annual, actual } = data.target;
  const pct = annual ? (actual / annual) * 100 : 0;
  const clamped = Math.min(pct, 100);
  const r = 80;
  const circumference = Math.PI * r;
  const color =
    pct >= 95 ? 'var(--color-chart-green)' : pct >= 75 ? 'var(--color-chart-brand)' : 'var(--color-chart-amber)';
  const money = (v: number) => f.money(v, { compact: true });

  return (
    <Card>
      <CardHeader
        title={t('dashboard.targetTitle')}
        subtitle={t('dashboard.targetSub')}
        icon={<TargetIcon className="size-4 text-accent" />}
      />
      <div className="flex flex-col items-center px-5 pb-5">
        <div className="relative h-[110px] w-[200px]">
          <svg
            viewBox="0 0 200 110"
            className="h-full w-full"
            role="img"
            aria-label={t('dashboard.targetAria', { pct: f.percent(pct) })}
          >
            <path
              d="M20 100 A80 80 0 0 1 180 100"
              fill="none"
              stroke="var(--color-surface-2)"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M20 100 A80 80 0 0 1 180 100"
              fill="none"
              stroke={color}
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - clamped / 100)}
              style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.2,0.8,0.2,1)' }}
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="text-3xl font-semibold tracking-tight tabular-nums">{f.percent(pct)}</p>
            <p className="text-xs text-fg-subtle">{t('dashboard.ofTarget')}</p>
          </div>
        </div>
        <dl className="mt-5 grid w-full grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-surface-2/60 px-2 py-2">
            <dt className="text-[11px] text-fg-subtle">{t('dashboard.actual')}</dt>
            <dd className="text-[13px] font-semibold tabular-nums">{money(actual)}</dd>
          </div>
          <div className="rounded-lg bg-surface-2/60 px-2 py-2">
            <dt className="text-[11px] text-fg-subtle">{t('dashboard.target')}</dt>
            <dd className="text-[13px] font-semibold tabular-nums">{money(annual)}</dd>
          </div>
          <div className="rounded-lg bg-surface-2/60 px-2 py-2">
            <dt className="text-[11px] text-fg-subtle">{t('dashboard.gap')}</dt>
            <dd className="text-[13px] font-semibold tabular-nums">{money(Math.max(annual - actual, 0))}</dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
