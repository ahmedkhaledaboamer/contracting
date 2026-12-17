import { useState } from 'react';
import { ClipboardListIcon, PackageCheckIcon, Trash2Icon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { useInventoryList, useOpenWarehouses, useWarehouseById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { choice, choices, minText, numberText } from '../../../lib/validation';
import type { InventoryItem, StockCount, StockCountKind, StockTransfer } from '../../../types/operations';
import { useStockCounts, useStockTransfers } from '../../operations/api';
import { stockCountKinds } from '../../../types/operations';
import { useFixedList } from '../../../hooks/useFixedLists';
import { SHORT_REMNANT, cuttableIn, itemDecimalsIn } from '../quantity';
import { storeRepository } from '../repository';
import { serialList } from '../schemas';

const receiveSchema = z.object({
  receivedQty: numberText({ min: 0 }),
  note: z.string().trim(),
  serials: z.string().optional()
});
const countSchema = z.object({ warehouseId: choice(), kind: choice<StockCountKind>(), itemIds: choices(0) });
const scrapSchema = z.object({ reason: minText(3) });

function useRun() {
  const { t } = useTranslation();
  return (after?: () => void) => ({
    onSuccess: () => {
      toast.success(t('common.updated'));
      after?.();
    },
    onError: (e: unknown) => toast.error(errorText(t, e))
  });
}

/** STR-03: transfers on their way; the receiving store records what arrived (a shortfall needs a note). */
export function TransfersInTransitCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const run = useRun();
  const items = useInventoryList();
  const warehouseById = useWarehouseById();
  const { data } = useStockTransfers();
  const units = useFixedList('units');
  const receive = useCommand(storeRepository.receiveTransfer);
  const [open, setOpen] = useState<StockTransfer | null>(null);
  const moving = (data ?? []).filter((x) => x.status === 'inTransit');
  if (moving.length === 0) return null;
  const may = mayCall(role, 'store', 'receiveTransfer', false);
  const itemOf = (id: string) => items.find((i) => i.id === id);
  const name = (id: string) => f.l(warehouseById(id)?.name) || id;
  return (
    <Card>
      <CardHeader title={t('store.transit.title')} subtitle={t('store.transit.sub')} />
      <ul className="divide-y divide-line text-[13px]">
        {moving.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <span className="font-mono text-xs">{x.code}</span>
            <span className="min-w-0 flex-1">
              {itemOf(x.itemId)?.model ?? x.itemId} × {f.number(x.qty)} · {name(x.from)} {f.isRtl ? '←' : '→'}{' '}
              {name(x.to)}
            </span>
            <Badge tone="info" dot>
              {t('store.transit.inTransit')}
            </Badge>
            <Button
              size="xs"
              variant="primary"
              icon={<PackageCheckIcon />}
              disabledReason={may ? undefined : t('common.noPermission')}
              onClick={() => setOpen(x)}
            >
              {t('store.transit.receive')}
            </Button>
          </li>
        ))}
      </ul>
      <FormDialog
        key={open?.id ?? 'none'}
        size="sm"
        schema={receiveSchema}
        serverError={receive.error}
        open={open !== null}
        onClose={() => setOpen(null)}
        title={t('store.transit.receive')}
        description={open ? `${open.code} · ${f.number(open.qty)}` : undefined}
        submitLabel={t('store.transit.receive')}
        busy={receive.isPending}
        initial={{ receivedQty: open ? String(open.qty) : '' }}
        fields={[
          {
            name: 'receivedQty',
            label: t('store.transit.received'),
            type: 'quantity',
            decimals: open ? itemDecimalsIn(units, itemOf(open.itemId) ?? { serialized: true }) : 0,
            required: true
          },
          {
            name: 'note',
            label: t('store.transit.note'),
            type: 'textarea',
            full: true,
            hint: t('store.transit.noteHint')
          },
          {
            name: 'serials',
            label: t('store.serials'),
            type: 'textarea',
            full: true,
            hint: t('store.transit.serialsHint'),
            showWhen: () => Boolean(open?.serials?.length)
          }
        ]}
        onSubmit={(v) =>
          open &&
          receive.mutate(
            { id: open.id, receivedQty: Number(v.receivedQty), note: v.note, serials: serialList(v.serials) },
            run(() => setOpen(null))
          )
        }
      />
    </Card>
  );
}

/** STR-03: counts of a warehouse: full, cycle (chosen items) or blind (the books hidden until submitted). */
export function StockCountsCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const run = useRun();
  const items = useInventoryList();
  const warehouses = useOpenWarehouses();
  const warehouseById = useWarehouseById();
  const { data } = useStockCounts();
  const start = useCommand(storeRepository.startCount);
  const submit = useCommand(storeRepository.submitCount);
  const [starting, setStarting] = useState(false);
  const [counting, setCounting] = useState<StockCount | null>(null);
  const may = mayCall(role, 'store', 'startCount', false);
  const open = (data ?? []).filter((c) => c.status === 'open');
  return (
    <Card>
      <CardHeader
        title={t('store.counts.title')}
        subtitle={t('store.counts.sub')}
        action={
          <Button
            size="sm"
            icon={<ClipboardListIcon />}
            disabledReason={may ? undefined : t('common.noPermission')}
            onClick={() => setStarting(true)}
          >
            {t('store.counts.start')}
          </Button>
        }
      />
      {open.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-fg-subtle">{t('store.counts.none')}</p>
      ) : (
        <ul className="divide-y divide-line text-[13px]">
          {open.map((c) => {
            const done = c.lines.filter((l) => l.countedQty !== undefined).length;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="font-mono text-xs">{c.code}</span>
                <Badge tone={c.kind === 'blind' ? 'violet' : 'neutral'}>{t(`store.counts.kinds.${c.kind}`)}</Badge>
                <span className="min-w-0 flex-1">
                  {f.l(warehouseById(c.warehouseId)?.name)} ·{' '}
                  {t('store.counts.progress', { done: f.number(done), all: f.number(c.lines.length) })}
                </span>
                <Button
                  size="xs"
                  disabledReason={may ? undefined : t('common.noPermission')}
                  onClick={() => setCounting(c)}
                >
                  {t('store.counts.enter')}
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  loading={submit.isPending}
                  disabledReason={
                    !may
                      ? t('common.noPermission')
                      : done < c.lines.length
                        ? t('store.count.err.incomplete')
                        : undefined
                  }
                  onClick={() => submit.mutate({ id: c.id }, run())}
                >
                  {t('store.counts.submit')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <FormDialog
        size="sm"
        schema={countSchema}
        serverError={start.error}
        open={starting}
        onClose={() => setStarting(false)}
        title={t('store.counts.start')}
        description={t('store.counts.startHint')}
        submitLabel={t('store.counts.start')}
        busy={start.isPending}
        initial={{ kind: 'cycle' }}
        fields={[
          {
            name: 'warehouseId',
            label: t('store.warehouse'),
            type: 'select',
            required: true,
            options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
          },
          {
            name: 'kind',
            label: t('store.counts.kind'),
            type: 'select',
            required: true,
            options: stockCountKinds.map((k) => ({ value: k, label: t(`store.counts.kinds.${k}`) }))
          },
          {
            name: 'itemIds',
            label: t('store.counts.items'),
            type: 'multiselect',
            full: true,
            hint: t('store.counts.itemsHint'),
            showWhen: (v) => v.kind !== 'full',
            options: items.map((i) => ({ value: i.id, label: `${i.sku} · ${i.model}` }))
          }
        ]}
        onSubmit={(v) =>
          start.mutate(
            { warehouseId: v.warehouseId, kind: v.kind, itemIds: v.kind === 'full' ? undefined : v.itemIds },
            run(() => setStarting(false))
          )
        }
      />
      {counting && <CountLinesDialog count={counting} items={items} onClose={() => setCounting(null)} />}
    </Card>
  );
}

/** Enters what was counted; a blind count shows no books. */
function CountLinesDialog({
  count,
  items,
  onClose
}: {
  count: StockCount;
  items: InventoryItem[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const run = useRun();
  const record = useCommand(storeRepository.recordCount);
  const units = useFixedList('units');
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(count.lines.map((l) => [l.itemId, l.countedQty === undefined ? '' : String(l.countedQty)]))
  );
  const save = () =>
    record.mutate(
      {
        id: count.id,
        lines: Object.entries(qty)
          .filter(([, v]) => v !== '')
          .map(([itemId, v]) => ({ itemId, countedQty: Number(v) }))
      },
      run(onClose)
    );
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={`${count.code} · ${t(`store.counts.kinds.${count.kind}`)}`}
      description={count.kind === 'blind' ? t('store.counts.blindHint') : undefined}
      footer={
        <>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" loading={record.isPending} onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <table className="w-full text-[13px]">
        <thead className="text-xs text-fg-subtle">
          <tr>
            <th className="py-1 text-start font-medium">{t('materials.col.model')}</th>
            {count.kind !== 'blind' && <th className="py-1 text-end font-medium">{t('store.counts.book')}</th>}
            <th className="py-1 text-end font-medium">{t('opsForms.count.counted')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {count.lines.map((l) => {
            const item = items.find((i) => i.id === l.itemId);
            return (
              <tr key={l.itemId}>
                <td className="py-1.5">
                  <span className="font-mono text-xs">{l.model}</span> {f.l(l.name)}
                </td>
                {count.kind !== 'blind' && (
                  <td className="py-1.5 text-end tabular-nums">
                    {l.bookQty === undefined ? '—' : f.number(l.bookQty)}
                  </td>
                )}
                <td className="w-32 py-1.5">
                  <QuantityInput
                    bare
                    min={0}
                    decimals={item ? itemDecimalsIn(units, item) : 0}
                    aria-label={t('store.counts.countedOf', { item: l.model })}
                    value={qty[l.itemId] ?? ''}
                    onChange={(v) => setQty((all) => ({ ...all, [l.itemId]: v }))}
                    className="h-8 w-full rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Dialog>
  );
}

/** STR-05: what is left of rolls already cut, per store; a short one can be scrapped (approved like a count). */
export function RemnantsPanel({ item }: { item: InventoryItem }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const run = useRun();
  const warehouseById = useWarehouseById();
  const scrap = useCommand(storeRepository.scrapRemnant);
  const [scrapping, setScrapping] = useState<string | null>(null);
  const units = useFixedList('units');
  if (!cuttableIn(units, item)) return null;
  const remnants = item.remnants ?? [];
  const may = mayCall(role, 'store', 'scrapRemnant', false);
  return (
    <div>
      <p className="mb-1.5 text-xs text-fg-subtle">{t('store.remnants.title', { unit: item.unit })}</p>
      {remnants.length === 0 ? (
        <p className="text-[13px] text-fg-subtle">{t('store.remnants.none')}</p>
      ) : (
        <ul className="space-y-1 text-[13px]">
          {remnants.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums">
                {f.number(r.length)} {item.unit}
              </span>
              <span className="text-xs text-fg-subtle">
                {f.l(warehouseById(r.warehouseId)?.name)} · {r.ref}
              </span>
              {r.length < SHORT_REMNANT && <Badge tone="warning">{t('store.remnants.short')}</Badge>}
              <Button
                size="xs"
                variant="ghost"
                icon={<Trash2Icon />}
                disabledReason={may ? undefined : t('common.noPermission')}
                onClick={() => setScrapping(r.id)}
              >
                {t('store.remnants.scrap')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <FormDialog
        size="sm"
        schema={scrapSchema}
        serverError={scrap.error}
        open={scrapping !== null}
        onClose={() => setScrapping(null)}
        title={t('store.remnants.scrap')}
        description={t('store.remnants.scrapHint')}
        submitLabel={t('store.remnants.scrap')}
        submitTone="danger"
        busy={scrap.isPending}
        fields={[{ name: 'reason', label: t('opsForms.count.reason'), type: 'textarea', required: true, full: true }]}
        onSubmit={({ reason }) =>
          scrapping &&
          scrap.mutate(
            { id: item.id, remnantId: scrapping, reason },
            run(() => setScrapping(null))
          )
        }
      />
    </div>
  );
}
