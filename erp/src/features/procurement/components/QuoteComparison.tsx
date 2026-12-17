import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AwardIcon, PencilIcon, SplitIcon, StarIcon } from 'lucide-react';
import type { Rfq } from '../../../types/operations';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Select } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { useSupplierById } from '../../../hooks/useLookups';
import { cn } from '../../../lib/cn';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { usePurchaseOrders, useRfqScores } from '../../operations/api';
import { quoteComplete, remainingLines } from '../quotes';
import { procurementRepository } from '../repository';

type Quote = Rfq['quotes'][number];

const unitOf = (q: Quote, lineId: string) => q.lines?.find((l) => l.lineId === lineId)?.unitPrice;

/** PRC-03: the suppliers' offers side by side, line by line; awarded whole to one, or each line to the best. */
export function QuoteComparison({
  rfq,
  canAward,
  onDone,
  onRevise
}: {
  rfq: Rfq;
  canAward: boolean;
  onDone: () => void;
  onRevise: () => void;
}) {
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  // PRC-04: the advance paid to the supplier, kept on the order(s) awarded, as on a direct order.
  const [advance, setAdvance] = useState('');
  const advancePercent = Number(advance) > 0 ? Number(advance) : undefined;
  const award = useCommand(procurementRepository.awardRfq, (supplierId: string) => ({
    id: rfq.id,
    supplierId,
    ...(advancePercent ? { advancePercent } : {})
  }));
  const scores = useRfqScores(rfq.id).data ?? [];
  const orders = usePurchaseOrders().data ?? [];
  const best = scores[0]?.supplierId;
  const rank = (id: string) => {
    const at = scores.findIndex((s) => s.supplierId === id);
    return at < 0 ? scores.length : at;
  };
  const quotes = [...rfq.quotes].sort((a, b) => rank(a.supplierId) - rank(b.supplierId));
  const lines = rfq.lines ?? [];
  const left = remainingLines(rfq, lines, orders);
  const blocked = (q: Quote) =>
    !canAward
      ? t('common.noPermission')
      : q.technicalFit === false
        ? t('proc.rfq.err.notFit')
        : Number(advance) > 100
          ? t('proc.direct.err.advance')
          : quoteComplete(q, left)
            ? undefined
            : t('proc.rfq.err.incomplete');
  const rows: [string, string, (q: Quote) => string][] = [
    ...lines.map((l): [string, string, (q: Quote) => string] => [
      l.id,
      `${l.model} × ${f.number(l.qty)}`,
      (q) => {
        const unit = unitOf(q, l.id);
        return unit === undefined ? '—' : f.money(unit);
      }
    ]),
    ...(quotes.some((q) => q.freight)
      ? [
          ['freight', t('proc.rfq.record.freight'), (q: Quote) => f.money(q.freight ?? 0)] as [
            string,
            string,
            (q: Quote) => string
          ]
        ]
      : []),
    ...(quotes.some((q) => q.discount)
      ? [
          ['discount', t('proc.rfq.record.discount'), (q: Quote) => f.money(q.discount ?? 0)] as [
            string,
            string,
            (q: Quote) => string
          ]
        ]
      : []),
    ['price', t('proc.cmp.price'), (q) => f.money(q.price)],
    ['lead', t('proc.cmp.lead'), (q) => t('proc.sup.days', { n: f.number(q.leadDays) })],
    ['warranty', t('proc.cmp.warranty'), (q) => t('proc.cmp.months', { n: f.number(q.warrantyMonths) })],
    ['terms', t('proc.cmp.terms'), (q) => f.l(q.paymentTerms)],
    ['rating', t('proc.cmp.rating'), (q) => `★ ${f.number(supplierById(q.supplierId)?.rating ?? 0)}`],
    [
      'score',
      t('proc.cmp.score'),
      (q) => {
        const score = scores.find((s) => s.supplierId === q.supplierId)?.score;
        return score === undefined ? '—' : f.number(score);
      }
    ]
  ];
  const cheapest = (lineId: string) =>
    Math.min(...quotes.filter((q) => q.technicalFit !== false).map((q) => unitOf(q, lineId) ?? Infinity));

  return (
    <div className="space-y-4">
      {rfq.status === 'quoted' && canAward && (
        <Field
          label={t('proc.direct.advance')}
          htmlFor="award-advance"
          hint={t('proc.direct.advanceHint')}
          className="max-w-xs"
        >
          <QuantityInput id="award-advance" min={0} max={100} value={advance} onChange={setAdvance} />
        </Field>
      )}
      <div className="overflow-x-auto">
        <div
          className="grid min-w-[640px] gap-3"
          style={{ gridTemplateColumns: `130px repeat(${quotes.length}, minmax(0, 1fr))` }}
        >
          <div />
          {quotes.map((q) => (
            <div
              key={q.supplierId}
              className={cn(
                'rounded-lg border p-3',
                q.supplierId === best ? 'border-success/50 bg-success-soft' : 'border-line'
              )}
            >
              {q.supplierId === best && (
                <Badge tone="success" className="mb-1.5">
                  <StarIcon className="size-3" />
                  {t('proc.cmp.recommended')}
                </Badge>
              )}
              {q.technicalFit === false && (
                <Badge tone="danger" className="mb-1.5">
                  {t('proc.cmp.notFit')}
                </Badge>
              )}
              <p className="text-[13px] font-semibold leading-snug">{f.l(supplierById(q.supplierId)?.name)}</p>
            </div>
          ))}
          {rows.map(([key, label, value]) => (
            <div key={key} className="contents">
              <div className="self-center text-xs text-fg-subtle">{label}</div>
              {quotes.map((q) => (
                <div
                  key={q.supplierId}
                  className={cn(
                    'self-center px-3 text-[13px] tabular-nums',
                    unitOf(q, key) !== undefined && unitOf(q, key) === cheapest(key) && 'font-semibold text-success'
                  )}
                >
                  {value(q)}
                </div>
              ))}
            </div>
          ))}
          {rfq.status === 'quoted' && (
            <>
              <div />
              {quotes.map((q) => (
                <Button
                  key={q.supplierId}
                  size="sm"
                  variant={q.supplierId === best ? 'primary' : 'secondary'}
                  icon={<AwardIcon />}
                  loading={award.pendingInputs.includes(q.supplierId)}
                  disabled={award.isPending}
                  disabledReason={blocked(q)}
                  onClick={() =>
                    award.mutate(q.supplierId, {
                      onSuccess: (po) => {
                        toast.success(t('proc.cmp.awardedToast', { code: po.code }), {
                          description: t('proc.cmp.awardedBody')
                        });
                        onDone();
                      },
                      onError: (e) => toast.error(errorText(t, e))
                    })
                  }
                >
                  {t('proc.cmp.award')}
                </Button>
              ))}
            </>
          )}
        </div>
      </div>
      {rfq.status === 'quoted' && (
        <>
          <Button
            size="xs"
            icon={<PencilIcon />}
            disabledReason={canAward ? undefined : t('common.noPermission')}
            onClick={onRevise}
          >
            {t('proc.cmp.revise')}
          </Button>
          {left.length > 1 && quotes.filter((q) => q.lines && q.technicalFit !== false).length > 1 && (
            <SplitAward rfq={rfq} lines={left} canAward={canAward} advancePercent={advancePercent} onDone={onDone} />
          )}
        </>
      )}
    </div>
  );
}

/** Each line to a supplier of its own, starting from the cheapest. */
function SplitAward({
  rfq,
  lines,
  canAward,
  advancePercent,
  onDone
}: {
  rfq: Rfq;
  lines: NonNullable<Rfq['lines']>;
  canAward: boolean;
  advancePercent?: number;
  onDone: () => void;
}) {
  const supplierById = useSupplierById();
  const { t } = useTranslation();
  const f = useFormat();
  const split = useCommand(procurementRepository.splitAwardRfq);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const rows = lines.map((line) => {
    const offers = rfq.quotes
      .filter((q) => q.technicalFit !== false && (q.lines?.find((l) => l.lineId === line.id)?.qty ?? 0) >= line.qty)
      .sort((a, b) => (unitOf(a, line.id) ?? 0) - (unitOf(b, line.id) ?? 0));
    return { line, offers, picked: offers.find((q) => q.supplierId === chosen[line.id]) ?? offers[0] };
  });
  const suppliers = new Set(rows.map((r) => r.picked?.supplierId));
  const goods = rows.reduce((s, r) => s + r.line.qty * (r.picked ? (unitOf(r.picked, r.line.id) ?? 0) : 0), 0);
  const freight = rfq.quotes.filter((q) => suppliers.has(q.supplierId)).reduce((s, q) => s + (q.freight ?? 0), 0);
  return (
    <section className="space-y-2 rounded-lg border border-line p-3 text-[13px]">
      <h3 className="font-medium">{t('proc.cmp.split.title')}</h3>
      <p className="text-xs text-fg-subtle">{t('proc.cmp.split.hint')}</p>
      <ul className="divide-y divide-line">
        {rows.map(({ line, offers, picked }) => (
          <li key={line.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {f.l(line.name)} <span className="font-mono text-xs text-fg-subtle">{line.model}</span> ×{' '}
              {f.number(line.qty)}
            </span>
            <Select
              className="w-72"
              aria-label={line.model}
              value={picked?.supplierId ?? ''}
              onChange={(e) => setChosen((all) => ({ ...all, [line.id]: e.target.value }))}
            >
              {offers.map((q) => (
                <option key={q.supplierId} value={q.supplierId}>
                  {f.l(supplierById(q.supplierId)?.name)} · {f.money(unitOf(q, line.id) ?? 0)}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="tabular-nums">
          {t('proc.cmp.split.total')}: {f.money(goods + freight)}
        </span>
        <Button
          size="sm"
          icon={<SplitIcon />}
          loading={split.isPending}
          disabledReason={
            !canAward
              ? t('common.noPermission')
              : rows.some((r) => !r.picked)
                ? t('proc.rfq.err.incomplete')
                : (advancePercent ?? 0) > 100
                  ? t('proc.direct.err.advance')
                  : undefined
          }
          onClick={() =>
            split.mutate(
              {
                id: rfq.id,
                lines: rows.map((r) => ({
                  lineId: r.line.id,
                  supplierId: r.picked.supplierId,
                  qty: r.line.qty
                })),
                ...(advancePercent ? { advancePercent } : {})
              },
              {
                onSuccess: (list) => {
                  toast.success(t('proc.cmp.awardedToast', { code: list.map((o) => o.code).join(' · ') }));
                  onDone();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('proc.cmp.split.award')}
        </Button>
      </div>
    </section>
  );
}
