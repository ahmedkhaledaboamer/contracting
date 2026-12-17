import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { RemnantsPanel } from './StockControlCards';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import JsBarcode from 'jsbarcode';
import qrcode from 'qrcode-generator';
import { PrinterIcon } from 'lucide-react';
import type {
  Allocation,
  GoodsReceipt,
  InventoryItem,
  StockAdjustment,
  StockMovement,
  StockReturn,
  SupplierReturn
} from '../../../types/operations';
import { systemById } from '../../../config/systems';
import { seesStockBalances } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { printLabel } from '../../../lib/printLabel';
import { usePermission } from '../../../hooks/usePermission';
import {
  useEmployeeById,
  useInventoryList,
  useProjectCode,
  usePurchaseOrderList,
  useSupplierById,
  useWarehouseById,
  useWarehouseList
} from '../../../hooks/useLookups';
import { availableStock, isLowStock, quarantined, reservedStock, totalStock } from '../../../utils/stock';
import { Button } from '../../../components/ui/Button';
import { RecordDetails, type RecordField, type RecordLink } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useMovements } from '../../operations/api';
import { OperationsChain } from '../../operations/components/OperationsChain';
import { procurementDecisionBlocker } from '../../procurement/approval';
import { LinesTable, MissingRecord } from '../../procurement/components/ProcurementDetails';
import { storeRepository } from '../repository';
import { isExpired } from '../lotRules';
import { barcodeOf, trackingOf } from '../itemRules';
import { useQuery } from '@tanstack/react-query';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { inventoryKeys } from '../../../lib/api/queryKeys';
import { Skeleton } from '../../../components/ui/Skeleton';

const enc = encodeURIComponent;

/** Barcode and QR label of an item (its own barcode, else the SKU). Scanners need dark bars on white in both themes. */
function ItemCodes({ item }: { item: InventoryItem }) {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const svg = useRef<SVGSVGElement>(null);
  const code = barcodeOf(item);
  useEffect(() => {
    if (svg.current)
      JsBarcode(svg.current, code, { format: 'CODE128', height: 44, width: 1.5, fontSize: 12, margin: 4 });
  }, [code]);
  const qr = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(`${code}|${item.model}`);
    q.make();
    return q.createDataURL(4, 2);
  }, [code, item.model]);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg bg-white p-3">
      <svg ref={svg} role="img" aria-label={code} />
      <img src={qr} alt={code} className="size-24" />
      <Button
        size="sm"
        variant="primary"
        icon={<PrinterIcon />}
        onClick={() => printLabel(code, f.l(item.name), i18n.dir() === 'rtl')}
      >
        {t('scan.printLabel')}
      </Button>
    </div>
  );
}

/** STR-04: a scanned serial number (`?serial=`): where that unit of the item is now. */
function SerialLookupPanel({ itemId }: { itemId: string }) {
  const { t } = useTranslation();
  const names = useNames();
  const [serial] = useRecordParam('serial');
  const { data, isLoading } = useQuery({
    queryKey: [...inventoryKeys.all, 'serial', serial ?? ''],
    queryFn: ({ signal }) => storeRepository.lookupSerial({ serial: serial ?? '' }, signal),
    enabled: Boolean(serial)
  });
  if (!serial) return null;
  const unit = data?.find((u) => u.itemId === itemId);
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="mb-1.5 text-xs text-fg-subtle">{t('stk.serialLookup.title', { serial })}</p>
      {isLoading ? (
        <Skeleton className="h-10 w-full" />
      ) : unit ? (
        <LinesTable
          head={[
            t('stk.serialLookup.status'),
            t('stk.serialLookup.warehouse'),
            t('stk.serialLookup.project'),
            t('stk.serialLookup.receipt')
          ]}
          rows={[
            [
              t(`stk.serialLookup.states.${unit.status}`),
              unit.warehouseId ? names.warehouse(unit.warehouseId) : '—',
              unit.projectId ? names.project(unit.projectId) : '—',
              unit.receiptCode ?? '—'
            ]
          ]}
        />
      ) : (
        <p className="text-[13px] text-fg-subtle">{t('stk.serialLookup.none')}</p>
      )}
    </div>
  );
}

function useNames() {
  const f = useFormat();
  const employeeById = useEmployeeById();
  const warehouseById = useWarehouseById();
  const codeOf = useProjectCode();
  return {
    person: (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—'),
    warehouse: (id: string) => f.l(warehouseById(id)?.name) || id,
    project: codeOf
  };
}

function projectLinks(t: (k: string) => string, projectId: string | undefined, code: string): RecordLink[] {
  return projectId ? [{ label: `${t('chain.project')} ${code}`, to: `/projects/${enc(projectId)}` }] : [];
}

/**
 * One stock item: codes, cost, minimum, balance per warehouse (only for roles that may read stock), serials and its
 * latest movements. Used on Inventory, Stock alerts and the valuation report.
 */
export function InventoryItemDetails({
  item,
  open,
  onClose,
  actions
}: {
  item: InventoryItem | undefined;
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const warehouses = useWarehouseList();
  const moves = useMovements();
  const names = useNames();
  if (!item) return <MissingRecord open={open} onClose={onClose} />;
  const seesStock = seesStockBalances(role);
  const total = totalStock(item);
  const recent = (moves.data ?? [])
    .filter((m) => m.itemId === item.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);
  const fields: RecordField[] = [
    { label: t('store.sku'), value: <span className="font-mono">{item.sku}</span> },
    { label: t('stk.barcode.label'), value: <span className="font-mono">{barcodeOf(item)}</span> },
    { label: t('stk.tracking.label'), value: t(`stk.tracking.mode.${trackingOf(item)}`) },
    { label: t('materials.col.system'), value: f.l(systemById[item.system]?.label) },
    { label: t('materials.col.brand'), value: item.brand },
    { label: t('materials.col.model'), value: <span className="font-mono">{item.model}</span> },
    { label: t('opsForms.item.unitCost'), value: f.money(item.unitCost) },
    { label: t('store.min'), value: f.number(item.minStock) },
    ...(item.wastePercent !== undefined
      ? [{ label: t('stk.item.wastePercent'), value: `${f.number(item.wastePercent)} %` }]
      : []),
    ...(seesStock
      ? [
          { label: t('store.total'), value: f.number(total) },
          ...(isLowStock(item) ? [{ label: t('store.short'), value: f.number(item.minStock - total) }] : []),
          ...warehouses.map((w) => ({
            label: f.l(w.name),
            value: item.bins?.[w.id]
              ? t('stk.item.onShelf', { n: f.number(item.stock[w.id] ?? 0), bin: item.bins[w.id] })
              : f.number(item.stock[w.id] ?? 0)
          })),
          { label: t('stk.inv.reserved'), value: f.number(reservedStock(item)) },
          { label: t('stk.inv.available'), value: f.number(availableStock(item)) },
          { label: t('stk.inv.quarantine'), value: f.number(quarantined(item)) },
          { label: t('stk.inv.incoming'), value: f.number(item.incoming ?? 0) }
        ]
      : []),
    { label: t('recStore.lastMovement'), value: item.lastMovement ? f.date(item.lastMovement) : '—' }
  ];
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${item.sku} · ${item.brand} ${item.model}`}
      subtitle={
        <span className="inline-flex flex-wrap items-center gap-2">
          {seesStock && <StatusBadge status={isLowStock(item) ? 'lowStock' : 'inStock'} />}
          <span>{f.l(item.name)}</span>
        </span>
      }
      fields={fields}
      links={[
        { label: t('store.inv.title'), to: `/store/inventory?open=${enc(item.id)}` },
        { label: t('shortage.title'), to: '/procurement/shortages' }
      ]}
      actions={actions}
    >
      <ItemCodes item={item} />
      <SerialLookupPanel itemId={item.id} />
      {seesStock && <RemnantsPanel item={item} />}
      {seesStock && item.lotTracked && (
        <div>
          <p className="mb-1.5 text-xs text-fg-subtle">{t('stk.lots.title')}</p>
          {item.lots?.length ? (
            <LinesTable
              head={[t('store.warehouse'), t('stk.lots.lot'), t('stk.lots.expiry'), t('boq.col.qty')]}
              rows={item.lots.map((l) => [
                names.warehouse(l.warehouseId),
                <span key="l" className="font-mono text-xs">
                  {l.lot}
                </span>,
                l.expiry ? (
                  <span key="e" className={isExpired(l) ? 'text-danger' : undefined}>
                    {f.date(l.expiry)}
                    {isExpired(l) ? ` · ${t('stk.lots.expired')}` : ''}
                  </span>
                ) : (
                  '—'
                ),
                f.number(l.qty)
              ])}
            />
          ) : (
            <p className="text-[13px] text-fg-subtle">{t('stk.lots.none')}</p>
          )}
        </div>
      )}
      <div>
        <p className="mb-1.5 text-xs text-fg-subtle">{t('store.serials')}</p>
        {item.serials.length ? (
          <div className="flex flex-wrap gap-1">
            {item.serials.map((s) => (
              <span key={s} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px]">
                {s}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-fg-subtle">{item.serialized ? t('stk.serials.none') : t('store.noSerials')}</p>
        )}
      </div>
      {seesStock && (
        <div>
          <p className="mb-1.5 text-xs text-fg-subtle">{t('recStore.recentMoves')}</p>
          {recent.length ? (
            <LinesTable
              head={[t('store.mv.code'), t('store.date'), t('store.mv.kind'), t('boq.col.qty'), t('store.warehouse')]}
              rows={recent.map((m) => [
                <span key="c" className="font-mono text-xs">
                  {m.code}
                </span>,
                f.date(m.date),
                t(`store.mv.${m.kind}`),
                f.number(m.qty),
                names.warehouse(m.warehouseId)
              ])}
            />
          ) : (
            <p className="text-[13px] text-fg-subtle">{t('recStore.noMoves')}</p>
          )}
        </div>
      )}
    </RecordDetails>
  );
}

/** A goods receipt: the order it was received against, the project, warehouse, lines and the chain. */
export function GoodsReceiptDetails({
  grn,
  open,
  onClose
}: {
  grn: GoodsReceipt | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  const orders = usePurchaseOrderList();
  if (!grn) return <MissingRecord open={open} onClose={onClose} />;
  const po = orders.find((o) => o.id === grn.poId);
  const project = names.project(grn.projectId);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      size="xl"
      title={`${grn.code} · ${po?.code ?? ''}`}
      subtitle={names.warehouse(grn.warehouseId)}
      fields={[
        { label: t('chain.po'), value: <span className="font-mono">{po?.code ?? '—'}</span> },
        { label: t('projects.col.code'), value: <span className="font-mono">{project}</span> },
        { label: t('store.warehouse'), value: names.warehouse(grn.warehouseId) },
        { label: t('store.by'), value: names.person(grn.by) },
        { label: t('store.date'), value: f.date(grn.date) },
        { label: t('stk.in.state'), value: t(`status.${grn.state ?? 'accepted'}`) }
      ]}
      links={[
        ...projectLinks(t, grn.projectId, project),
        ...(po ? [{ label: `${t('chain.po')} ${po.code}`, to: `/procurement/orders?open=${enc(po.id)}` }] : []),
        { label: t('chain.mr'), to: `/technical/material-requests?open=${enc(grn.mrId)}` }
      ]}
    >
      <OperationsChain mrId={grn.mrId} />
      <LinesTable
        head={[t('materials.col.name'), t('materials.col.model'), t('store.in.qty')]}
        rows={grn.lines.map((l) => {
          const line = po?.lines.find((x) => x.id === l.lineId);
          return [f.l(line?.name) || l.lineId, line?.model ?? '—', f.number(l.qty)];
        })}
      />
    </RecordDetails>
  );
}

/** A material allocation to a project: the lines issued, their cost and the chain. */
export function AllocationDetails({
  allocation: a,
  open,
  onClose
}: {
  allocation: Allocation | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  const orders = usePurchaseOrderList();
  if (!a) return <MissingRecord open={open} onClose={onClose} />;
  const po = a.poId ? orders.find((o) => o.id === a.poId) : undefined;
  const project = a.projectId ? names.project(a.projectId) : t('svc.parts.service');
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      size="xl"
      title={`${a.code} · ${project}`}
      subtitle={names.warehouse(a.warehouseId)}
      fields={[
        { label: t('projects.col.code'), value: <span className="font-mono">{project}</span> },
        { label: t('store.warehouse'), value: names.warehouse(a.warehouseId) },
        { label: t('chain.po'), value: <span className="font-mono">{po?.code ?? '—'}</span> },
        { label: t('store.al.cost'), value: f.money(a.cost) },
        {
          label: t('stk.site.receipt'),
          value: a.siteReceipt
            ? `${names.person(a.siteReceipt.by)} · ${f.date(a.siteReceipt.at)}${a.siteReceipt.note ? ` · ${a.siteReceipt.note}` : ''}`
            : t('stk.site.waiting')
        },
        { label: t('recStore.by'), value: names.person(a.by) },
        { label: t('store.date'), value: f.date(a.date) }
      ]}
      links={[
        ...projectLinks(t, a.projectId, project),
        ...(po ? [{ label: `${t('chain.po')} ${po.code}`, to: `/procurement/orders?open=${enc(po.id)}` }] : []),
        ...(a.mrId ? [{ label: t('chain.mr'), to: `/technical/material-requests?open=${enc(a.mrId)}` }] : [])
      ]}
    >
      {a.mrId && <OperationsChain mrId={a.mrId} />}
      <LinesTable
        head={[t('materials.col.name'), t('materials.col.model'), t('boq.col.qty'), t('opsForms.item.unitCost')]}
        rows={a.lines.map((l) => [
          f.l(l.name) + (l.serials ? ` (${l.serials.join(', ')})` : ''),
          l.model,
          f.number(l.qty),
          f.money(l.unitPrice)
        ])}
      />
    </RecordDetails>
  );
}

/** One stock movement: in, out, allocation, return, transfer or count adjustment. */
export function MovementDetails({
  movement: m,
  open,
  onClose
}: {
  movement: StockMovement | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  const items = useInventoryList();
  if (!m) return <MissingRecord open={open} onClose={onClose} />;
  const item = items.find((i) => i.id === m.itemId);
  const project = m.projectId ? names.project(m.projectId) : '—';
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${m.code} · ${item ? `${item.brand} ${item.model}` : m.itemId}`}
      subtitle={t(`store.mv.${m.kind}`)}
      fields={[
        { label: t('store.mv.kind'), value: t(`store.mv.${m.kind}`) },
        ...(m.serials?.length ? [{ label: t('store.serials'), value: m.serials.join(', ') }] : []),
        { label: t('materials.col.name'), value: item ? `${item.brand} ${item.model} · ${f.l(item.name)}` : '—' },
        { label: t('boq.col.qty'), value: f.number(m.qty) },
        { label: t('store.warehouse'), value: names.warehouse(m.warehouseId) },
        { label: t('projects.col.code'), value: <span className="font-mono">{project}</span> },
        { label: t('store.mv.ref'), value: <span className="font-mono">{m.ref || '—'}</span> },
        { label: t('recStore.by'), value: names.person(m.by) },
        { label: t('store.date'), value: f.date(m.date) }
      ]}
      links={[
        ...projectLinks(t, m.projectId, project),
        ...(item ? [{ label: `${item.brand} ${item.model}`, to: `/store/inventory?open=${enc(item.id)}` }] : [])
      ]}
    />
  );
}

/** Approve / reject buttons for a stock count, or why the role can't decide it. */
export function StockCountDecision({ adjustment: a }: { adjustment: StockAdjustment }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const decide = useCommand(storeRepository.decideAdjustment);
  if (a.status !== 'pending') return null;
  const blocked = procurementDecisionBlocker(role, user.id, a.requestedBy);
  if (blocked)
    return (
      <span className="text-xs text-fg-subtle">
        {t(blocked === 'proc.rules.ownRequest' ? 'proc.rules.ownRequestHint' : 'opsForms.count.awaiting')}
      </span>
    );
  const run = (approve: boolean) =>
    decide.mutate(
      { id: a.id, approve },
      {
        onSuccess: (done) =>
          toast.success(
            approve && done.entryCode
              ? t('finForms.count.posted', { code: a.code, entry: done.entryCode, value: f.money(done.value ?? 0) })
              : t(approve ? 'opsForms.count.approved' : 'opsForms.count.rejected', { code: a.code })
          ),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <>
      <Button
        size="xs"
        variant="primary"
        loading={decide.pendingInputs.some((v) => v.id === a.id && v.approve)}
        onClick={() => run(true)}
      >
        {t('approvals.approve')}
      </Button>
      <Button size="xs" variant="ghost" disabled={decide.isPending} onClick={() => run(false)}>
        {t('approvals.reject')}
      </Button>
    </>
  );
}

/** A stock count that differs from the books. */
export function StockCountDetails({
  adjustment: a,
  open,
  onClose
}: {
  adjustment: StockAdjustment | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  const items = useInventoryList();
  if (!a) return <MissingRecord open={open} onClose={onClose} />;
  const item = items.find((i) => i.id === a.itemId);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${a.code} · ${item ? `${item.brand} ${item.model}` : a.itemId}`}
      subtitle={<StatusBadge status={a.status} />}
      fields={[
        { label: t('materials.col.name'), value: item ? f.l(item.name) : '—' },
        { label: t('store.warehouse'), value: names.warehouse(a.warehouseId) },
        { label: t('recStore.bookQty'), value: f.number(a.bookQty) },
        { label: t('opsForms.count.counted'), value: f.number(a.countedQty) },
        { label: t('recStore.difference'), value: f.number(a.countedQty - a.bookQty) },
        ...(a.value !== undefined ? [{ label: t('recStore.value'), value: f.money(a.value) }] : []),
        { label: t('recStore.requestedBy'), value: names.person(a.requestedBy) },
        { label: t('recStore.requestedAt'), value: f.date(a.requestedAt) },
        ...(a.decidedBy
          ? [
              { label: t('recProc.decidedBy'), value: names.person(a.decidedBy) },
              { label: t('recStore.decidedAt'), value: a.decidedAt ? f.date(a.decidedAt) : '—' }
            ]
          : []),
        ...(a.entryCode
          ? [{ label: t('recStore.entry'), value: <span className="font-mono">{a.entryCode}</span> }]
          : []),
        { label: t('opsForms.count.reason'), value: a.reason, full: true }
      ]}
      links={item ? [{ label: `${item.brand} ${item.model}`, to: `/store/inventory?open=${enc(item.id)}` }] : []}
      actions={<StockCountDecision adjustment={a} />}
    />
  );
}

/** Approve / reject buttons for a return to stock, or why the role can't decide it. */
export function StockReturnDecision({ ret: r }: { ret: StockReturn }) {
  const { t } = useTranslation();
  const { role, user } = usePermission();
  const decide = useCommand(storeRepository.decideStockReturn, (v: { id: string; approve: boolean }) => v);
  if (r.status !== 'pending') return null;
  const blocked = procurementDecisionBlocker(role, user.id, r.requestedBy);
  if (blocked)
    return (
      <span className="text-xs text-fg-subtle">
        {t(blocked === 'proc.rules.ownRequest' ? 'proc.rules.ownRequestHint' : 'store.ret.awaiting')}
      </span>
    );
  const run = (approve: boolean) =>
    decide.mutate(
      { id: r.id, approve },
      {
        onSuccess: () =>
          toast.success(t(approve ? 'store.ret.approvedToast' : 'store.ret.rejectedToast', { code: r.code })),
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  return (
    <>
      <Button
        size="xs"
        variant="primary"
        loading={decide.isPending && decide.variables?.id === r.id && decide.variables.approve}
        onClick={() => run(true)}
      >
        {t('approvals.approve')}
      </Button>
      <Button size="xs" variant="ghost" disabled={decide.isPending} onClick={() => run(false)}>
        {t('approvals.reject')}
      </Button>
    </>
  );
}

/** Material sent back from a project to the store. */
export function StockReturnDetails({
  ret: r,
  open,
  onClose
}: {
  ret: StockReturn | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  if (!r) return <MissingRecord open={open} onClose={onClose} />;
  const project = names.project(r.projectId);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${r.code} · ${f.l(r.name)}`}
      subtitle={<StatusBadge status={r.status} />}
      fields={[
        { label: t('materials.col.model'), value: <span className="font-mono">{r.model}</span> },
        { label: t('boq.col.qty'), value: f.number(r.qty) },
        { label: t('projects.col.code'), value: <span className="font-mono">{project}</span> },
        { label: t('store.warehouse'), value: names.warehouse(r.warehouseId) },
        { label: t('recStore.requestedBy'), value: names.person(r.requestedBy) },
        { label: t('recStore.requestedAt'), value: f.date(r.requestedAt) },
        ...(r.decidedBy
          ? [
              { label: t('recProc.decidedBy'), value: names.person(r.decidedBy) },
              { label: t('recStore.decidedAt'), value: r.decidedAt ? f.date(r.decidedAt) : '—' }
            ]
          : []),
        ...(r.comment ? [{ label: t('recProc.comment'), value: r.comment, full: true }] : [])
      ]}
      links={[
        ...projectLinks(t, r.projectId, project),
        { label: t('chain.allocation'), to: `/store/allocations?open=${enc(r.allocationId)}` }
      ]}
      actions={<StockReturnDecision ret={r} />}
    />
  );
}

/** Approve / reject buttons for a return to a supplier, or why the role can't decide it. */
function SupplierReturnDecision({ ret: r }: { ret: SupplierReturn }) {
  const { t } = useTranslation();
  const { role, user } = usePermission();
  const decide = useCommand(storeRepository.decideSupplierReturn);
  if (r.status !== 'pending') return null;
  const blocked = procurementDecisionBlocker(role, user.id, r.requestedBy);
  if (blocked)
    return (
      <span className="text-xs text-fg-subtle">
        {t(blocked === 'proc.rules.ownRequest' ? 'proc.rules.ownRequestHint' : 'opsForms.count.awaiting')}
      </span>
    );
  const run = (approve: boolean) =>
    decide.mutate(
      { id: r.id, approve },
      {
        onSuccess: (done) =>
          toast.success(
            approve
              ? done.debitNoteCode
                ? t('finForms.supplierReturn.approvedNote', {
                    code: done.code,
                    note: done.debitNoteCode,
                    bill: done.billCode ?? ''
                  })
                : t('finForms.supplierReturn.approved', { code: done.code })
              : t('finForms.supplierReturn.rejected', { code: done.code })
          ),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <>
      <Button
        size="xs"
        variant="primary"
        loading={decide.pendingInputs.some((v) => v.id === r.id && v.approve)}
        onClick={() => run(true)}
      >
        {t('approvals.approve')}
      </Button>
      <Button size="xs" variant="ghost" disabled={decide.isPending} onClick={() => run(false)}>
        {t('approvals.reject')}
      </Button>
    </>
  );
}

/** Received goods going back to the supplier. */
export function SupplierReturnDetails({
  ret: r,
  open,
  onClose
}: {
  ret: SupplierReturn | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const names = useNames();
  const supplierById = useSupplierById();
  if (!r) return <MissingRecord open={open} onClose={onClose} />;
  const supplier = supplierById(r.supplierId);
  return (
    <RecordDetails
      open={open}
      onClose={onClose}
      title={`${r.code} · ${r.poCode}`}
      subtitle={<StatusBadge status={r.status} />}
      fields={[
        { label: t('recStore.supplier'), value: f.l(supplier?.name) || '—' },
        { label: t('chain.po'), value: <span className="font-mono">{r.poCode}</span> },
        { label: t('store.warehouse'), value: names.warehouse(r.warehouseId) },
        { label: t('recStore.value'), value: f.money(r.value) },
        { label: t('recStore.requestedBy'), value: names.person(r.requestedBy) },
        { label: t('recStore.requestedAt'), value: f.date(r.requestedAt) },
        ...(r.decidedBy ? [{ label: t('recProc.decidedBy'), value: names.person(r.decidedBy) }] : []),
        ...(r.debitNoteCode
          ? [{ label: t('recStore.debitNote'), value: <span className="font-mono">{r.debitNoteCode}</span> }]
          : []),
        { label: t('finForms.supplierReturn.reason'), value: r.reason, full: true }
      ]}
      links={[
        { label: `${t('chain.po')} ${r.poCode}`, to: `/procurement/orders?open=${enc(r.poId)}` },
        ...(supplier ? [{ label: f.l(supplier.name), to: `/procurement/suppliers?open=${enc(supplier.id)}` }] : [])
      ]}
      actions={<SupplierReturnDecision ret={r} />}
    >
      <LinesTable
        head={[t('materials.col.name'), t('materials.col.model'), t('boq.col.qty'), t('recStore.value')]}
        rows={r.lines.map((l) => [f.l(l.name), l.model, f.number(l.qty), f.money(l.qty * l.unitValue)])}
      />
    </RecordDetails>
  );
}
