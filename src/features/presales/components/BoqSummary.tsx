import { useTranslation } from 'react-i18next';
import { TriangleAlertIcon } from 'lucide-react';
import { systemById } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { cn } from '../../../lib/cn';
import type { BoqState, CostKey } from '../hooks/useBoq';
import { AmountInput } from '../../../components/ui/AmountInput';
import { PercentInput } from '../../../components/ui/NumberInput';
import { boqDiscountSchema, boqServiceMarginSchema } from '../schemas';
import { priceTotals } from '../../../utils/money';

interface BoqSummaryProps {
  boq: BoqState;
  vat: number;
  targetMargin: number;
  editable: boolean;
  showCost: boolean;
}

export function BoqSummary({ boq, vat, targetMargin, editable, showCost }: BoqSummaryProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const { totals } = boq;
  const money = (v: number) => f.money(v);
  const vatAmount = priceTotals(totals.subtotal, boq.discount, vat).vat;
  const belowTarget = totals.margin < targetMargin;
  const costRows: { key: CostKey; label: string }[] = [
    { key: 'labor', label: t('boq.labor') },
    { key: 'programming', label: t('boq.programming') },
    { key: 'other', label: t('boq.other') }
  ];

  return (
    <div className="space-y-4">
      {showCost && (
        <Card>
          <CardHeader title={t('boq.estimation')} subtitle={t('boq.estimationSub')} />
          <div className="space-y-3 px-5 pb-5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-fg-muted">{t('boq.materials')}</span>
              <span className="tabular-nums">{money(totals.materialsCost)}</span>
            </div>
            {costRows.map((c) => (
              <label key={c.key} className="flex items-center justify-between gap-3">
                <span className="text-fg-muted">{c.label}</span>
                <AmountInput
                  bare
                  aria-label={c.label}
                  disabled={!editable}
                  value={String(boq.costs[c.key])}
                  onChange={(v) => boq.setCost(c.key, Number(v) || 0)}
                  className="h-8 w-32 rounded-md border border-line bg-surface px-2 text-end text-[13px] tabular-nums outline-none focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:opacity-70"
                />
              </label>
            ))}
            <div className="flex justify-between border-t border-line pt-3 font-medium">
              <span>{t('boq.totalCost')}</span>
              <span className="tabular-nums">{money(totals.totalCost)}</span>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title={t('boq.pricing')} />
        <div className="space-y-3 px-5 pb-5 text-[13px]">
          <div className="flex justify-between">
            <span className="text-fg-muted">{t('boq.materialsSell')}</span>
            <span className="tabular-nums">{money(totals.materialsSell)}</span>
          </div>
          <label className="flex items-center justify-between gap-3">
            <span className="text-fg-muted">{t('boq.servicesMarkup')}</span>
            <span className="flex items-center gap-2">
              <PercentInput
                bare
                min={0}
                max={100}
                step={0.1}
                disabled={!editable}
                value={String(boq.serviceMargin)}
                onChange={(value) => {
                  const parsed = boqServiceMarginSchema.safeParse(value);
                  if (parsed.success) boq.setServiceMargin(parsed.data);
                }}
                aria-label={t('boq.servicesMarkup')}
                className="h-7 w-14 rounded-md border border-line bg-surface px-1.5 text-end text-xs tabular-nums outline-none focus:border-accent disabled:opacity-70"
              />

              <span className="w-24 text-end tabular-nums">{money(totals.servicesSell)}</span>
            </span>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-fg-muted">{t('boq.discount')}</span>
            <span className="flex items-center gap-2">
              <PercentInput
                bare
                min={0}
                max={40}
                step={0.1}
                disabled={!editable}
                value={String(boq.discount)}
                onChange={(value) => {
                  const parsed = boqDiscountSchema.safeParse(value);
                  if (parsed.success) boq.setDiscount(parsed.data);
                }}
                aria-label={t('boq.discount')}
                className="h-7 w-14 rounded-md border border-line bg-surface px-1.5 text-end text-xs tabular-nums outline-none focus:border-accent disabled:opacity-70"
              />

              <span className="w-24 text-end text-danger tabular-nums">−{money(totals.discountAmount)}</span>
            </span>
          </label>
          {boq.discount > 10 && (
            <p className="flex items-start gap-1.5 rounded-md bg-warning-soft px-2 py-1.5 text-xs text-warning">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
              {t('boq.discountApproval')}
            </p>
          )}
          <div className="flex justify-between border-t border-line pt-3">
            <span className="text-fg-muted">{t('boq.net')}</span>
            <span className="tabular-nums">{money(totals.net)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-fg-muted">{t('boq.vat', { rate: f.percent(vat) })}</span>
            <span className="tabular-nums">{money(vatAmount)}</span>
          </div>
          <div className="flex items-baseline justify-between border-t border-line pt-3">
            <span className="font-semibold">{t('boq.grandTotal')}</span>
            <span className="text-lg font-semibold tabular-nums">{money(totals.net + vatAmount)}</span>
          </div>
        </div>
      </Card>

      {showCost && (
        <Card className={cn(belowTarget && 'border-warning/40')}>
          <div className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium">{t('boq.grossMargin')}</p>
              <p className={cn('text-xl font-semibold tabular-nums', belowTarget ? 'text-warning' : 'text-success')}>
                {f.percent(totals.margin, 1)}
              </p>
            </div>
            <div className="relative mt-3 h-2 rounded-full bg-surface-2">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-300',
                  belowTarget ? 'bg-warning' : 'bg-success'
                )}
                style={{ width: `${Math.min(Math.max(totals.margin, 0), 60) / 0.6}%` }}
              />
              <div
                className="absolute -top-1 h-4 w-0.5 rounded bg-fg"
                style={{ insetInlineStart: `${targetMargin / 0.6}%` }}
                title={t('boq.target')}
              />
            </div>
            <div className="mt-2 flex justify-between text-xs text-fg-subtle">
              <span>
                {t('boq.profit')}: <span className="font-medium text-fg tabular-nums">{money(totals.profit)}</span>
              </span>
              <span>{t('boq.targetMargin', { pct: f.percent(targetMargin) })}</span>
            </div>
            {belowTarget && <p className="mt-2 text-xs text-warning">{t('boq.belowTarget')}</p>}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title={t('boq.bySystem')} />
        <ul className="space-y-2 px-5 pb-5">
          {totals.bySystem.map((s) => {
            const def = systemById[s.system];
            const share = totals.materialsSell ? (s.sell / totals.materialsSell) * 100 : 0;
            return (
              <li key={s.system} className="text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-fg-muted">
                    <span className="size-2 rounded-sm" style={{ backgroundColor: def.color }} />
                    {f.l(def.label)}
                  </span>
                  <span className="tabular-nums">{f.money(s.sell, { compact: true })}</span>
                </div>
                <div className="mt-1 h-1 rounded-full bg-surface-2">
                  <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: def.color }} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
