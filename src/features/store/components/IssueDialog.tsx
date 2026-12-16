import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { L } from '../../../types/domain';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useInventoryList } from '../../../hooks/useLookups';
import { useOnChange } from '../../../hooks/useOnChange';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { storeRepository } from '../repository';
import { fefoPick, isExpired, lotsForIssue } from '../lotRules';

/** Stock waiting for its issue note: received on an order, or reserved for a material request. */
export interface ReadyToIssue {
  code: string;
  projectId: string;
  to: string;
  poId?: string;
  mrId?: string;
  /** The store it leaves from, when known: its lots are offered. */
  warehouseId?: string;
  /** A line's own store (a material request's reservation), over the one above. */
  lines: { model: string; name: L; qty: number; warehouseId?: string }[];
}

/**
 * The storekeeper's actual issue. Tracked items name the units that leave; STR-04: lot-tracked items may name the lots
 * (the first to expire is suggested), else they leave first expiry first out.
 */
export function IssueDialog({ ready, onClose }: { ready: ReadyToIssue | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const items = useInventoryList(ready !== null);
  const allocate = useCommand(storeRepository.allocate);
  const [serials, setSerials] = useState<Record<string, string[]>>({});
  const [qtys, setQtys] = useState<Record<string, string>>({});
  /** Per model, per lot, the quantity typed. */
  const [lotQtys, setLotQtys] = useState<Record<string, Record<string, string>>>({});
  useOnChange(ready?.code, () => {
    setSerials({});
    setQtys({});
    setLotQtys({});
  });
  const lines = (ready?.lines ?? []).map((l) => {
    const item = items.find((i) => i.model.toLowerCase() === l.model.toLowerCase());
    const model = item?.model ?? l.model;
    const take = qtys[model] === undefined ? l.qty : Number(qtys[model]) || 0;
    const lots = item?.lotTracked ? lotsForIssue(item.lots ?? [], l.warehouseId ?? ready?.warehouseId) : [];
    return { ...l, model, take, choices: item?.serialized ? item.serials : [], lots };
  });
  const pickedLots = (model: string) =>
    Object.entries(lotQtys[model] ?? {})
      .map(([lot, qty]) => ({ lot, qty: Number(qty) || 0 }))
      .filter((x) => x.qty > 0);
  const invalid = lines.some((l) => l.take > l.qty)
    ? t('proc.issue.err.tooMany')
    : lines.some((l) => l.take > 0)
      ? undefined
      : t('proc.rules.nothingToAllocate');
  return (
    <Dialog
      open={ready !== null}
      onClose={onClose}
      size="lg"
      title={t('store.al.allocate')}
      description={ready?.code}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={allocate.isPending}
          disabledReason={invalid}
          onClick={() =>
            ready &&
            allocate.mutate(
              {
                poId: ready.poId,
                mrId: ready.mrId,
                serials: Object.fromEntries(
                  lines.filter((l) => l.take > 0).map((l) => [l.model, serials[l.model] ?? []])
                ),
                qtys: lines.some((l) => l.take < l.qty)
                  ? Object.fromEntries(lines.map((l) => [l.model, l.take]))
                  : undefined,
                lots: Object.fromEntries(
                  lines.filter((l) => l.take > 0 && l.lots.length).map((l) => [l.model, pickedLots(l.model)])
                )
              },
              {
                onSuccess: ({ allocation, posting }) => {
                  toast.success(t('store.al.done', { code: allocation.code }), {
                    description: t('store.al.posted', { code: posting.code })
                  });
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('store.al.allocate')}
        </Button>
      }
    >
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {lines.map((l) => (
          <li key={l.model} className="space-y-2 px-3 py-2">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                <QuantityInput
                  className="h-8 w-20"
                  min={0}
                  max={l.qty}
                  aria-label={t('store.al.qtyOf', { model: l.model })}
                  value={qtys[l.model] ?? String(l.qty)}
                  onChange={(v) => setQtys((all) => ({ ...all, [l.model]: v }))}
                />
                {t('store.al.ofReady', { n: f.number(l.qty) })}
              </span>
            </div>
            {l.choices.length > 0 && l.take > 0 && (
              <fieldset>
                <legend className="mb-1 text-xs text-fg-subtle">
                  {t('stk.serials.pick', { n: f.number(serials[l.model]?.length ?? 0), total: f.number(l.take) })}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {l.choices.map((s) => {
                    const on = serials[l.model]?.includes(s) ?? false;
                    return (
                      <label key={s} className="flex items-center gap-1.5 font-mono text-xs">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-[var(--color-accent)]"
                          checked={on}
                          onChange={() =>
                            setSerials((all) => ({
                              ...all,
                              [l.model]: on ? (all[l.model] ?? []).filter((x) => x !== s) : [...(all[l.model] ?? []), s]
                            }))
                          }
                        />
                        {s}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {l.lots.length > 0 && l.take > 0 && (
              <fieldset>
                <legend className="mb-1 flex w-full items-center justify-between gap-2 text-xs text-fg-subtle">
                  <span>{t('stk.lots.pickHint')}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setLotQtys((all) => ({
                        ...all,
                        [l.model]: Object.fromEntries(fefoPick(l.lots, l.take).map((x) => [x.lot, String(x.qty)]))
                      }))
                    }
                  >
                    {t('stk.lots.fefo')}
                  </Button>
                </legend>
                <div className="flex flex-wrap gap-3">
                  {l.lots.map((x) => (
                    <label key={`${x.warehouseId}-${x.lot}`} className="flex items-center gap-1.5 font-mono text-xs">
                      <span>
                        {x.lot} ({f.number(x.qty)}
                        {x.expiry ? ` · ${f.date(x.expiry)}` : ''})
                      </span>
                      {isExpired(x) ? (
                        <span className="text-danger">{t('stk.lots.expired')}</span>
                      ) : (
                        <QuantityInput
                          className="h-7 w-16"
                          min={0}
                          max={x.qty}
                          aria-label={t('stk.lots.qtyOf', { lot: x.lot })}
                          value={lotQtys[l.model]?.[x.lot] ?? ''}
                          onChange={(v) =>
                            setLotQtys((all) => ({ ...all, [l.model]: { ...(all[l.model] ?? {}), [x.lot]: v } }))
                          }
                        />
                      )}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-fg-subtle">{t('store.al.partHint')}</p>
    </Dialog>
  );
}
