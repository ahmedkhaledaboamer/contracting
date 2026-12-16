import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { PurchaseOrder } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useOnChange } from '../../../hooks/useOnChange';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { serialList } from '../../store/schemas';
import { procurementRepository } from '../repository';

/**
 * B12: the site team confirms what reached the site of a direct-to-site order: part of it if the rest comes later, and
 * the serial numbers of tracked units (the server refuses a tracked unit without one).
 */
export function SiteReceiptDialog({
  order,
  onClose,
  onDone
}: {
  order: PurchaseOrder | null;
  onClose: () => void;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const confirm = useCommand(procurementRepository.confirmSiteReceipt);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [serials, setSerials] = useState<Record<string, string>>({});
  useOnChange(order?.id, () => {
    setQtys({});
    setSerials({});
  });
  const lines = (order?.lines ?? [])
    .filter((l) => l.qty > l.received)
    .map((l) => {
      const left = l.qty - l.received;
      return { ...l, left, take: qtys[l.id] === undefined ? left : Number(qtys[l.id]) || 0 };
    });
  const invalid = lines.some((l) => l.take > l.left)
    ? t('proc.issue.err.tooMany')
    : lines.some((l) => l.take > 0)
      ? undefined
      : t('proc.directSite.empty');
  return (
    <Dialog
      open={order !== null}
      onClose={onClose}
      size="lg"
      title={t('proc.confirmSiteReceipt')}
      description={order?.code}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={confirm.isPending}
          disabledReason={invalid}
          onClick={() =>
            order &&
            confirm.mutate(
              {
                id: order.id,
                lines: lines
                  .filter((l) => l.take > 0)
                  .map((l) => {
                    const list = serialList(serials[l.id] ?? '');
                    return { lineId: l.id, qty: l.take, ...(list.length ? { serials: list } : {}) };
                  })
              },
              {
                onSuccess: () => {
                  toast.success(t('common.updated'));
                  onDone?.();
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('proc.confirmSiteReceipt')}
        </Button>
      }
    >
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {lines.map((l) => (
          <li key={l.id} className="space-y-2 px-3 py-2">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                <QuantityInput
                  className="h-8 w-20"
                  min={0}
                  max={l.left}
                  aria-label={t('store.al.qtyOf', { model: l.model })}
                  value={qtys[l.id] ?? String(l.left)}
                  onChange={(v) => setQtys((all) => ({ ...all, [l.id]: v }))}
                />
                {t('store.al.ofReady', { n: f.number(l.left) })}
              </span>
            </div>
            {l.take > 0 && (
              <Textarea
                rows={2}
                className="w-full font-mono text-xs"
                aria-label={t('store.serials')}
                placeholder={t('stk.serials.returnHint')}
                value={serials[l.id] ?? ''}
                onChange={(e) => setSerials((s) => ({ ...s, [l.id]: e.target.value }))}
              />
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
