import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Card, CardHeader } from '../../../components/ui/Card';
import { useFormat } from '../../../lib/format';
import type { DashboardData } from '../api';

export function ConversionFunnel({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const max = data.funnel[0]?.value || 1;
  const quotes = data.funnel.find((s) => s.key === 'quotes')?.value ?? 1;
  const won = data.funnel.find((s) => s.key === 'won')?.value ?? 0;

  return (
    <Card>
      <CardHeader
        title={t('dashboard.funnelTitle')}
        subtitle={t('dashboard.funnelSub')}
        action={
          <div className="text-end">
            <p className="text-lg font-semibold tabular-nums text-accent">{f.percent((won / quotes) * 100, 1)}</p>
            <p className="text-[11px] text-fg-subtle">{t('dashboard.quoteToProject')}</p>
          </div>
        }
      />

      <ol className="space-y-2 px-5 pb-5">
        {data.funnel.map((s, i) => {
          const width = Math.max((s.value / max) * 100, 8);
          const prev = i > 0 ? data.funnel[i - 1].value : 0;
          return (
            <li key={s.key} className="grid grid-cols-[96px_1fr_auto] items-center gap-3 text-[13px]">
              <span className="truncate text-fg-muted">{f.l(s.label)}</span>
              <div className="h-7 rounded-md bg-surface-2/60">
                <motion.div
                  className="flex h-full items-center rounded-md bg-primary px-2 text-[11px] font-semibold text-primary-fg tabular-nums"
                  style={{ opacity: 1 - i * 0.11 }}
                  initial={{ width: 0 }}
                  animate={{ width: `${width}%` }}
                  transition={{ duration: 0.6, delay: i * 0.05, ease: [0.2, 0.8, 0.2, 1] }}
                >
                  {f.number(s.value)}
                </motion.div>
              </div>
              <span className="w-12 text-end text-xs text-fg-subtle tabular-nums">
                {i > 0 ? f.percent((s.value / prev) * 100) : '—'}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
