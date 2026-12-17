import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import type { LineShareInput, PurchaseOrder } from '../../../types/operations';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { useOnChange } from '../../../hooks/useOnChange';
import { useFixedList } from '../../../hooks/useFixedLists';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Select } from '../../../components/ui/Input';
import { NumberInput, QuantityInput } from '../../../components/ui/NumberInput';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { useProjects } from '../../operations/api';
import { procurementRepository } from '../repository';
import { convertShares, sharesAddUp, shareTotal, unitsFromPercents, type ShareBasis } from '../lineAllocation';

/** One share as edited: a target (`stock`, `p:<projectId>` or `c:<costCentre>`) and an amount (units or percent). */
interface Row {
  target: string;
  qty: string;
}

const targetOf = (r: { projectId?: string; costCentre?: string }) =>
  r.projectId ? `p:${r.projectId}` : r.costCentre ? `c:${r.costCentre}` : 'stock';

const shareOf = (r: Row, basis: ShareBasis = 'qty'): LineShareInput => ({
  ...(r.target.startsWith('p:') ? { projectId: r.target.slice(2) } : {}),
  ...(r.target.startsWith('c:') ? { costCentre: r.target.slice(2) } : {}),
  ...(basis === 'percent' ? { percent: Number(r.qty) || 0 } : { qty: Number(r.qty) || 0 })
});

/**
 * PRC-01: splits each line of a purchase order across projects, cost centres and general stock. The shares of a line
 * add up to it exactly; a line with no shares stays on the order's own project (or stock). Only lines nothing of
 * which has arrived can be split. The split is entered by quantity or by percent (the server makes the quantities).
 */
export function PoAllocationDialog({ order, onClose }: { order: PurchaseOrder | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(procurementRepository.setPurchaseOrderAllocations);
  const projects = useProjects();
  const centres = useFixedList('costCentres').filter((c) => c.active);
  const [rows, setRows] = useState<Record<string, Row[]>>({});
  const [basis, setBasis] = useState<ShareBasis>('qty');
  useOnChange(order?.id, () => {
    setBasis('qty');
    setRows(
      Object.fromEntries(
        (order?.lines ?? []).map((l) => [
          l.id,
          (l.allocations ?? []).map((r) => ({ target: targetOf(r), qty: String(r.qty) }))
        ])
      )
    );
  });
  /** The amounts typed so far, shown the other way. */
  const switchBasis = (to: ShareBasis) => {
    if (to === basis) return;
    setRows((all) =>
      Object.fromEntries(
        Object.entries(all).map(([lineId, list]) => {
          const line = order?.lines.find((l) => l.id === lineId);
          const shown = convertShares(
            list.map((r) => Number(r.qty) || 0),
            to,
            line?.qty ?? 0
          );
          return [lineId, list.map((r, i) => ({ ...r, qty: String(shown[i]) }))];
        })
      )
    );
    setBasis(to);
  };
  const open = (order?.lines ?? []).filter((l) => l.received === 0);
  const options = [
    ...(order?.directToSite ? [] : [{ value: 'stock', label: t('proc.alloc.stock') }]),
    ...(projects.data ?? [])
      .filter((p) => p.status !== 'completed' && p.status !== 'onHold')
      .map((p) => ({ value: `p:${p.id}`, label: `${p.code} · ${f.l(p.title)}` })),
    ...centres.map((c) => ({ value: `c:${c.id}`, label: `${t('proc.alloc.costCentre')} · ${f.l(c.label)}` }))
  ];
  const sumOf = (lineId: string) => (rows[lineId] ?? []).reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const invalid = open.some(
    (l) =>
      (rows[l.id] ?? []).length > 0 &&
      !sharesAddUp(
        (rows[l.id] ?? []).map((r) => Number(r.qty) || 0),
        basis,
        l.qty
      )
  )
    ? t('proc.alloc.err.sum')
    : undefined;
  const setRow = (lineId: string, i: number, patch: Partial<Row>) =>
    setRows((all) => ({ ...all, [lineId]: (all[lineId] ?? []).map((r, k) => (k === i ? { ...r, ...patch } : r)) }));
  return (
    <Dialog
      open={order !== null}
      onClose={onClose}
      size="lg"
      title={t('proc.alloc.title', { code: order?.code ?? '' })}
      description={t('proc.alloc.hint')}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={save.isPending}
          disabledReason={open.length === 0 ? t('proc.alloc.err.received') : invalid}
          onClick={() =>
            order &&
            save.mutate(
              {
                id: order.id,
                lines: open.map((l) => ({
                  lineId: l.id,
                  allocations: (rows[l.id] ?? []).map((r) => shareOf(r, basis))
                }))
              },
              {
                onSuccess: () => {
                  toast.success(t('common.updated'));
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
      <div className="mb-3 flex items-center gap-2 text-[13px]">
        <span className="text-fg-subtle">{t('proc.alloc.basis')}</span>
        <SegmentedControl<ShareBasis>
          ariaLabel={t('proc.alloc.basis')}
          value={basis}
          onChange={switchBasis}
          options={[
            { value: 'qty', label: t('proc.alloc.byQty') },
            { value: 'percent', label: t('proc.alloc.byPercent') }
          ]}
        />
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
        {(order?.lines ?? []).map((l) => {
          const mine = rows[l.id] ?? [];
          const locked = l.received > 0;
          // By percent: the units each share makes, as the server will make them.
          const units =
            basis === 'percent' && mine.length > 0
              ? unitsFromPercents(
                  mine.map((r) => shareOf(r, 'percent')),
                  l.qty
                )
              : null;
          return (
            <li key={l.id} className="space-y-2 px-3 py-2">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                </span>
                <span className="shrink-0 tabular-nums text-fg-subtle">
                  {basis === 'percent'
                    ? t('proc.alloc.ofPercent', { n: f.number(sumOf(l.id)) })
                    : t('proc.alloc.ofLine', { n: f.number(sumOf(l.id)), of: f.number(l.qty) })}
                </span>
              </div>
              {locked && <p className="text-xs text-fg-subtle">{t('proc.alloc.err.received')}</p>}
              {mine.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select
                    className="h-8 min-w-0 flex-1"
                    aria-label={t('proc.alloc.target')}
                    disabled={locked}
                    value={r.target}
                    onChange={(e) => setRow(l.id, i, { target: e.target.value })}
                  >
                    {options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  {basis === 'percent' ? (
                    <>
                      <NumberInput
                        className="h-8 w-20"
                        decimals={2}
                        min={0}
                        max={100}
                        disabled={locked}
                        aria-label={t('proc.alloc.percentOf', { model: l.model })}
                        value={r.qty}
                        onChange={(v) => setRow(l.id, i, { qty: v })}
                      />
                      <span className="w-14 shrink-0 text-xs text-fg-subtle tabular-nums">
                        %{units ? ` ${t('proc.alloc.unitsOf', { n: f.number(units[i] ?? 0) })}` : ''}
                      </span>
                    </>
                  ) : (
                    <QuantityInput
                      className="h-8 w-20"
                      min={0}
                      max={l.qty}
                      disabled={locked}
                      aria-label={t('proc.alloc.qtyOf', { model: l.model })}
                      value={r.qty}
                      onChange={(v) => setRow(l.id, i, { qty: v })}
                    />
                  )}
                  {!locked && (
                    <Button
                      size="iconSm"
                      variant="ghost"
                      aria-label={t('proc.alloc.remove')}
                      onClick={() => setRows((all) => ({ ...all, [l.id]: mine.filter((_, k) => k !== i) }))}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
              ))}
              {!locked && (
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<PlusIcon />}
                  onClick={() =>
                    setRows((all) => ({
                      ...all,
                      [l.id]: [
                        ...mine,
                        {
                          target: options[0]?.value ?? 'stock',
                          qty: String(Math.max(0, shareTotal(basis, l.qty) - sumOf(l.id)))
                        }
                      ]
                    }))
                  }
                >
                  {t('proc.alloc.add')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
