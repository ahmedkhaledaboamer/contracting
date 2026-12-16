import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { Bill, BillMatch } from '../../../types/backoffice';
import type { PurchaseOrder } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useOnChange } from '../../../hooks/useOnChange';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { NumberInput, QuantityInput } from '../../../components/ui/NumberInput';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { financeRepository } from '../repository';

/**
 * PRC-05: Accounts enters the lines of a supplier's invoice against its purchase order's lines (quantity and unit
 * price as the invoice states them), so the invoice is matched line by line. Lines left at zero are not on it.
 */
export function BillLinesDialog({
  bill,
  order,
  onClose
}: {
  bill: Bill | null;
  order: PurchaseOrder | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(financeRepository.setBillLines);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  useOnChange(bill?.id, () => {
    const mine = new Map((bill?.lines ?? []).map((l) => [l.poLineId, l]));
    setQtys(Object.fromEntries((order?.lines ?? []).map((l) => [l.id, String(mine.get(l.id)?.qty ?? 0)])));
    setPrices(
      Object.fromEntries((order?.lines ?? []).map((l) => [l.id, String(mine.get(l.id)?.unitPrice ?? l.unitPrice)]))
    );
  });
  const lines = (order?.lines ?? [])
    .map((l) => ({ poLineId: l.id, qty: Number(qtys[l.id]) || 0, unitPrice: Number(prices[l.id]) || 0 }))
    .filter((l) => l.qty > 0);
  return (
    <Dialog
      open={bill !== null}
      onClose={onClose}
      size="lg"
      title={t('finance.bill.lines.title', { code: bill?.code ?? '' })}
      description={t('finance.bill.lines.hint')}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={save.isPending}
          onClick={() =>
            bill &&
            save.mutate(
              { id: bill.id, lines },
              {
                onSuccess: (b) => {
                  toast.success(
                    b.match?.status === 'exception'
                      ? t('finance.bill.lines.savedException')
                      : t('finance.bill.lines.savedMatched')
                  );
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('common.save')}
        </Button>
      }
    >
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {(order?.lines ?? []).map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="min-w-0 truncate">
              {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
              <span className="block text-xs text-fg-subtle">
                {t('finance.bill.lines.ordered', {
                  qty: f.number(l.qty),
                  received: f.number(l.received),
                  price: f.money(l.unitPrice)
                })}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <QuantityInput
                className="h-8 w-20"
                min={0}
                aria-label={t('finance.bill.lines.qtyOf', { model: l.model })}
                value={qtys[l.id] ?? '0'}
                onChange={(v) => setQtys((all) => ({ ...all, [l.id]: v }))}
              />
              <NumberInput
                className="h-8 w-28"
                decimals={2}
                min={0}
                aria-label={t('finance.bill.lines.priceOf', { model: l.model })}
                value={prices[l.id] ?? ''}
                onChange={(v) => setPrices((all) => ({ ...all, [l.id]: v }))}
              />
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** PRC-05: the line match of an invoice: each line against its order line and what arrived, with the variances. */
export function BillMatchTable({ match }: { match: BillMatch }) {
  const { t } = useTranslation();
  const f = useFormat();
  if (!match.lines?.length) return null;
  const head = [
    t('materials.col.model'),
    t('finance.bill.lines.col.ordered'),
    t('finance.bill.lines.col.received'),
    t('finance.bill.lines.col.billed'),
    t('finance.bill.lines.col.poPrice'),
    t('finance.bill.lines.col.price'),
    t('finance.bill.lines.col.priceVar'),
    t('finance.bill.lines.col.qtyVar'),
    t('finance.inv.status')
  ];
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-[13px]" aria-label={t('finance.bill.lines.table')}>
        <thead className="bg-surface-2/40 text-xs text-fg-subtle">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-2 py-1.5 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {match.lines.map((l) => (
            <tr key={l.poLineId}>
              <td className="px-2 py-1.5 font-mono text-xs">{l.model ?? l.poLineId}</td>
              <td className="px-2 py-1.5">{f.number(l.ordered)}</td>
              <td className="px-2 py-1.5">{f.number(l.received)}</td>
              <td className="px-2 py-1.5">
                {f.number(l.invoiced)} ({f.number(l.billed)})
              </td>
              <td className="px-2 py-1.5">{f.money(l.poUnitPrice)}</td>
              <td className="px-2 py-1.5">{f.money(l.unitPrice)}</td>
              <td className="px-2 py-1.5">
                {f.money(l.priceVariance)} ({f.number(l.priceVariancePct)}%)
              </td>
              <td className="px-2 py-1.5">{f.number(l.qtyVariance)}</td>
              <td className="px-2 py-1.5">
                <StatusBadge status={l.status} />
                {l.reasons.map((r) => (
                  <span key={r} className="ms-1 text-xs text-fg-subtle">
                    {t(`finance.bill.lines.reasons.${r}`)}
                  </span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
