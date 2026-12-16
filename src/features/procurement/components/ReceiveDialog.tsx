import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { errorText } from '../../../lib/api/errorText';
import type { PurchaseOrder, WarehouseId } from '../../../types/operations';

import { useFormat } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';

import { useOnChange } from '../../../hooks/useOnChange';
import { useCommand } from '../../../lib/api/useCommand';
import { storeRepository } from '../../../features/store/repository';
import { useInventoryList, useOpenWarehouses } from '../../../hooks/useLookups';
import { lotList, serialList } from '../../store/schemas';
import { receivedQuantitySchema } from '../schemas';

/** Stock In from a PO; any quantity below the balance leaves the order partially delivered. */
export function ReceiveDialog({ po, onClose }: { po: PurchaseOrder | null; onClose: () => void }) {
  const warehouses = useOpenWarehouses();
  const items = useInventoryList(po !== null);
  const { t } = useTranslation();
  const f = useFormat();
  const receive = useCommand(storeRepository.receive);
  const [warehouseId, setWarehouseId] = useState<WarehouseId>('');
  const warehouse = warehouseId || (warehouses[0]?.id ?? '');
  const [serials, setSerials] = useState<Record<string, string>>({});
  /** STR-04: per line, `lot, qty, expiry` one per line. */
  const [lots, setLots] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, number>>({});

  useOnChange(po, (next) => {
    setSerials({});
    setLots({});
    if (next) setQty(Object.fromEntries(next.lines.map((l) => [l.id, l.qty - l.received])));
  });

  return (
    <Dialog
      open={po !== null}
      onClose={onClose}
      size="lg"
      title={t('store.in.receive')}
      description={po?.code}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={receive.isPending}
            disabled={!Object.values(qty).some((v) => v > 0)}
            onClick={() =>
              po &&
              receive.mutate(
                {
                  poId: po.id,
                  warehouseId: warehouse,
                  lines: Object.entries(qty)
                    .filter(([, n]) => n > 0)
                    .map(([lineId, n]) => ({
                      lineId,
                      qty: n,
                      ...(serials[lineId] ? { serials: serialList(serials[lineId]) } : {}),
                      ...(lots[lineId] ? { lots: lotList(lots[lineId]) } : {})
                    }))
                },
                {
                  onSuccess: (grn) => {
                    toast.success(t('store.in.received', { code: grn.code }));
                    onClose();
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              )
            }
          >
            {t('store.in.confirm')}
          </Button>
        </>
      }
    >
      {po && (
        <div className="space-y-4">
          <Field label={t('store.warehouse')} htmlFor="rcv-wh">
            <Select id="rcv-wh" value={warehouse} onChange={(e) => setWarehouseId(e.target.value)}>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {f.l(w.name)}
                </option>
              ))}
            </Select>
          </Field>
          <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[13px]">
            {po.lines.map((l) => {
              const left = l.qty - l.received;
              const item = items.find((i) => i.model.toLowerCase() === l.model.toLowerCase());
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate">
                    {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                  </span>
                  <span className="text-xs tabular-nums text-fg-subtle">
                    {t('store.in.balance', { n: f.number(left), total: f.number(l.qty) })}
                  </span>
                  <QuantityInput
                    bare
                    min={0}
                    max={left}
                    step={1}
                    aria-label={t('store.in.qty')}
                    value={String(qty[l.id] ?? 0)}
                    disabled={left === 0}
                    onChange={(value) => {
                      const parsed = receivedQuantitySchema(left).safeParse(value);
                      if (parsed.success) setQty((s) => ({ ...s, [l.id]: parsed.data }));
                    }}
                    className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent disabled:opacity-50"
                  />
                  {item?.purchaseUnit && (item.purchaseFactor ?? 1) > 1 && (
                    <div className="flex w-full flex-wrap items-center gap-2 text-xs text-fg-subtle">
                      <span>
                        {t('stk.in.unitHint', {
                          pack: item.purchaseUnit,
                          n: f.number(item.purchaseFactor ?? 1),
                          unit: item.unit ?? 'pc'
                        })}
                      </span>
                      {/* Counted in packs: the quantity above follows. */}
                      <label className="ms-auto flex items-center gap-1.5">
                        {t('stk.in.packs', { pack: item.purchaseUnit })}
                        <QuantityInput
                          bare
                          min={0}
                          max={Math.floor(left / (item.purchaseFactor ?? 1))}
                          step={1}
                          aria-label={t('stk.in.packs', { pack: item.purchaseUnit })}
                          value={String(Math.floor((qty[l.id] ?? 0) / (item.purchaseFactor ?? 1)))}
                          onChange={(value) => {
                            const n = Number(value) * (item.purchaseFactor ?? 1);
                            const parsed = receivedQuantitySchema(left).safeParse(String(n));
                            if (parsed.success) setQty((s) => ({ ...s, [l.id]: parsed.data }));
                          }}
                          className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent"
                        />
                      </label>
                    </div>
                  )}
                  {item?.serialized && (qty[l.id] ?? 0) > 0 && (
                    <Textarea
                      rows={2}
                      className="w-full font-mono text-xs"
                      aria-label={t('store.serials')}
                      placeholder={t('stk.serials.receiveHint', { n: f.number(qty[l.id] ?? 0) })}
                      value={serials[l.id] ?? ''}
                      onChange={(e) => setSerials((s) => ({ ...s, [l.id]: e.target.value }))}
                    />
                  )}
                  {item?.lotTracked && (qty[l.id] ?? 0) > 0 && (
                    <Textarea
                      rows={2}
                      className="w-full font-mono text-xs"
                      aria-label={t('stk.lots.title')}
                      placeholder={t(
                        item.tracking === 'batchExpiry' ? 'stk.lots.receiveExpiryHint' : 'stk.lots.receiveHint',
                        { n: f.number(qty[l.id] ?? 0) }
                      )}
                      value={lots[l.id] ?? ''}
                      onChange={(e) => setLots((s) => ({ ...s, [l.id]: e.target.value }))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Dialog>
  );
}
