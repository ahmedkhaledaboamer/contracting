import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { QuoteInput, Rfq } from '../../../types/operations';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useOnChange } from '../../../hooks/useOnChange';
import { useSupplierById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { NumberInput, QuantityInput } from '../../../components/ui/NumberInput';
import { procurementRepository } from '../repository';

interface Reply {
  prices: Record<string, string>;
  freight: string;
  discount: string;
  leadDays: string;
  warrantyMonths: string;
  /** PRC-03: the currency the supplier quoted in, and its rate to the RFQ's when another. */
  currency: string;
  fxRate: string;
  fit: boolean;
}

const cell =
  'h-8 w-full rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent';

const priced = (r: Reply) => Object.values(r.prices).some((p) => Number(p) > 0);

/**
 * Procurement types in what each supplier quoted for the RFQ: a unit price per line, freight, discount, lead time and
 * warranty, and whether the offer fits technically. A line left empty was not quoted; a supplier without a price did not
 * reply. Lead time and warranty start from the supplier's usual terms, and a revision from the last replies.
 */
export function RecordQuotesDialog({ rfq, onClose }: { rfq: Rfq | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const supplierById = useSupplierById();
  const collect = useCommand(procurementRepository.collectQuotes);
  const [replies, setReplies] = useState<Record<string, Reply>>({});
  const [error, setError] = useState<string>();

  useOnChange(rfq, (next) => {
    if (!next) return;
    setError(undefined);
    setReplies(
      Object.fromEntries(
        next.supplierIds.map((id): [string, Reply] => {
          const s = supplierById(id);
          const q = next.quotes.find((x) => x.supplierId === id);
          return [
            id,
            {
              prices: Object.fromEntries((q?.lines ?? []).map((l) => [l.lineId, String(l.unitPrice)])),
              freight: q?.freight ? String(q.freight) : '',
              discount: q?.discount ? String(q.discount) : '',
              leadDays: String(q?.leadDays ?? s?.leadDays ?? ''),
              warrantyMonths: String(q?.warrantyMonths ?? s?.warrantyMonths ?? ''),
              // Saved replies are kept converted to the RFQ currency, so a revision starts from that.
              currency: next.currency,
              fxRate: '',
              fit: q?.technicalFit ?? true
            }
          ];
        })
      )
    );
  });

  const lines = rfq?.lines ?? [];
  const set = (id: string, patch: Partial<Reply>) => setReplies((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
  const foreign = (r: Reply) => !!rfq && r.currency.trim().toUpperCase() !== rfq.currency;
  const total = (r: Reply) =>
    (lines.reduce((sum, l) => sum + l.qty * (Number(r.prices[l.id]) || 0), 0) +
      (Number(r.freight) || 0) -
      (Number(r.discount) || 0)) *
    (foreign(r) ? Number(r.fxRate) || 0 : 1);

  const submit = () => {
    if (!rfq) return;
    const answered = Object.entries(replies).filter(([, r]) => priced(r));
    if (answered.length === 0) {
      setError('proc.rfq.record.noPrice');
      return;
    }
    if (answered.some(([, r]) => !(Number(r.leadDays) >= 1) || r.warrantyMonths.trim() === '')) {
      setError('proc.rfq.record.invalid');
      return;
    }
    if (answered.some(([, r]) => foreign(r) && !(Number(r.fxRate) > 0))) {
      setError('proc.rfq.err.fxRate');
      return;
    }
    setError(undefined);
    const quotes: QuoteInput[] = answered.map(([supplierId, r]) => ({
      supplierId,
      lines: lines
        .filter((l) => Number(r.prices[l.id]) > 0)
        .map((l) => ({ lineId: l.id, unitPrice: Number(r.prices[l.id]) })),
      freight: Number(r.freight) || 0,
      discount: Number(r.discount) || 0,
      technicalFit: r.fit,
      leadDays: Number(r.leadDays),
      warrantyMonths: Number(r.warrantyMonths),
      ...(foreign(r) ? { currency: r.currency.trim().toUpperCase(), fxRate: Number(r.fxRate) } : {})
    }));
    collect.mutate(
      { id: rfq.id, quotes },
      {
        onSuccess: () => {
          toast.success(t('proc.rfq.collected'));
          onClose();
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  };

  const row = (key: string, label: ReactNode, value: (id: string, r: Reply, name: string) => ReactNode) => (
    <tr key={key}>
      <td className="px-3 py-2">{label}</td>
      {(rfq?.supplierIds ?? []).map((id) => (
        <td key={id} className="px-2 py-1.5 text-end">
          {replies[id] && value(id, replies[id], f.l(supplierById(id)?.name) || id)}
        </td>
      ))}
    </tr>
  );
  const amount = (label: string, value: string, onChange: (v: string) => void) => (
    <NumberInput
      bare
      grouped
      decimals={2}
      min={0}
      aria-label={label}
      value={value}
      onChange={onChange}
      className={cell}
    />
  );

  return (
    <Dialog
      open={rfq !== null}
      onClose={onClose}
      size="xl"
      title={t('proc.rfq.record.title', { code: rfq?.code ?? '' })}
      description={t('proc.rfq.record.hint')}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" loading={collect.isPending} onClick={submit}>
            {t('proc.rfq.record.submit')}
          </Button>
        </>
      }
    >
      {rfq && (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-xs text-fg-subtle">
                <tr>
                  <th className="min-w-44 px-3 py-2 text-start font-medium">
                    {t('proc.rfq.record.unitPrice', { currency: rfq.currency })}
                  </th>
                  {rfq.supplierIds.map((id) => (
                    <th key={id} className="min-w-32 px-2 py-2 text-end font-medium">
                      {f.l(supplierById(id)?.name) || id}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lines.map((l) =>
                  row(
                    l.id,
                    <>
                      {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span> ×{' '}
                      {f.number(l.qty)}
                    </>,
                    (id, r, name) =>
                      amount(
                        t('proc.rfq.record.lineOf', { item: l.model, supplier: name }),
                        r.prices[l.id] ?? '',
                        (v) => set(id, { prices: { ...r.prices, [l.id]: v } })
                      )
                  )
                )}
                {row('currency', t('proc.rfq.record.currency'), (id, r, name) => (
                  <input
                    aria-label={t('proc.rfq.record.currencyOf', { supplier: name })}
                    value={r.currency}
                    maxLength={3}
                    onChange={(e) => set(id, { currency: e.target.value.toUpperCase() })}
                    className={cell}
                  />
                ))}
                {row('fx', t('proc.rfq.record.fxRate', { currency: rfq.currency }), (id, r, name) =>
                  foreign(r) ? (
                    <NumberInput
                      bare
                      min={0}
                      aria-label={t('proc.rfq.record.fxRateOf', { supplier: name })}
                      value={r.fxRate}
                      onChange={(fxRate) => set(id, { fxRate })}
                      className={cell}
                    />
                  ) : (
                    '—'
                  )
                )}
                {row('freight', t('proc.rfq.record.freight'), (id, r, name) =>
                  amount(`${t('proc.rfq.record.freight')} · ${name}`, r.freight, (freight) => set(id, { freight }))
                )}
                {row('discount', t('proc.rfq.record.discount'), (id, r, name) =>
                  amount(`${t('proc.rfq.record.discount')} · ${name}`, r.discount, (discount) => set(id, { discount }))
                )}
                {row('lead', t('proc.rfq.record.lead'), (id, r, name) => (
                  <QuantityInput
                    bare
                    min={1}
                    aria-label={t('proc.rfq.record.leadOf', { supplier: name })}
                    value={r.leadDays}
                    onChange={(leadDays) => set(id, { leadDays })}
                    className={cell}
                  />
                ))}
                {row('warranty', t('proc.rfq.record.warranty'), (id, r, name) => (
                  <QuantityInput
                    bare
                    min={0}
                    aria-label={t('proc.rfq.record.warrantyOf', { supplier: name })}
                    value={r.warrantyMonths}
                    onChange={(warrantyMonths) => set(id, { warrantyMonths })}
                    className={cell}
                  />
                ))}
                {row('fit', t('proc.rfq.record.fit'), (id, r, name) => (
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-accent)]"
                    aria-label={`${t('proc.rfq.record.fit')} · ${name}`}
                    checked={r.fit}
                    onChange={(e) => set(id, { fit: e.target.checked })}
                  />
                ))}
                {row('total', <strong>{t('common.total')}</strong>, (_, r) =>
                  priced(r) ? <strong className="tabular-nums">{f.money(total(r))}</strong> : '—'
                )}
              </tbody>
            </table>
          </div>
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {t(error)}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
