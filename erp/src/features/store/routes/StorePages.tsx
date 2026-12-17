import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  ArrowLeftRightIcon,
  BoxesIcon,
  ClipboardListIcon,
  PackageCheckIcon,
  PackageMinusIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  TriangleAlertIcon,
  Undo2Icon,
  WarehouseIcon
} from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type {
  Allocation,
  GoodsReceipt,
  InventoryItem,
  LotQty,
  MovementKind,
  PurchaseOrder,
  StockMovement,
  WarehouseId
} from '../../../types/operations';

import { systemById, systems } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import {
  agingBucket,
  agingBuckets,
  availableStock,
  isLowStock,
  quarantined,
  reservedStock,
  stockValue,
  totalStock,
  warehouseValue
} from '../../../utils/stock';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SimpleBarChart } from '../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import {
  useAllocations,
  useGoodsReceipts,
  useInventory,
  useMaterialRequests,
  useMovements,
  usePurchaseOrders,
  useAllocatable,
  useReservations,
  useStockAdjustments,
  useStockReturns,
  useSupplierReturns
} from '../../operations/api';
import { errorText } from '../../../lib/api/errorText';
import { ReceiveDialog } from '../../procurement/components/ReceiveDialog';
import { SupplierReturnApprovals } from '../../procurement/components/SupplierReturnDialog';
import { DrilldownLink } from '../../../components/ui/DrilldownLink';
import { InventoryValuationTable } from '../components/InventoryValuationTable';
import { FilterChips } from '../../../components/ui/FilterChips';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { parseStockItemSearch } from '../../../lib/drilldownSearch';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { findRecord } from '../../procurement/findRecord';
import { MissingRecord } from '../../procurement/components/ProcurementDetails';
import { ManualPurchaseRequestDialog } from '../../procurement/components/ManualPurchaseRequestDialog';
import {
  AllocationDetails,
  GoodsReceiptDetails,
  InventoryItemDetails,
  MovementDetails,
  StockCountDecision,
  StockCountDetails,
  StockReturnDecision,
  StockReturnDetails,
  SupplierReturnDetails
} from '../components/StoreRecordDetails';

import { waitingToIssue } from '../../procurement/quotes';
import { IssueDialog, type ReadyToIssue } from '../components/IssueDialog';
import { reservedWarehouse } from '../lotRules';
import { ReservationsCard } from '../components/ReservationsCard';
import { binsText, readBins } from '../bins';
import { TRACKING_MODES, trackingFields, trackingOf } from '../itemRules';
import { WarehousesDialog } from '../components/WarehousesDialog';
import { ItemLabelsDialog } from '../components/ItemLabelsDialog';
import { StockCountsCard, TransfersInTransitCard } from '../components/StockControlCards';
import { remnantOptions } from '../quantity';
import { useFixedList } from '../../../hooks/useFixedLists';
import { mayCall } from '../../../lib/accessPolicy';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { storeRepository } from '../../../features/store/repository';
import {
  useInventoryList,
  useOpenWarehouses,
  useProjectCode,
  usePurchaseOrderList,
  useWarehouseById,
  useWarehouseList
} from '../../../hooks/useLookups';
import {
  inventoryItemSchema,
  serialList,
  lotList,
  stockCountSchema,
  stockOutSchema,
  stockReturnSchema,
  stockTransferSchema
} from '../schemas';

/** The chip for an `?item=` link: the item's brand and model once the list has loaded. */
function useStockItemChips(itemId: string | undefined, items: InventoryItem[] | undefined) {
  const { t } = useTranslation();
  if (!itemId) return [];
  const item = items?.find((i) => i.id === itemId);
  return [{ key: 'item', label: t('drill.item'), value: item ? `${item.brand} ${item.model}` : itemId }];
}

/**
 * The record whose details are open: `?open=<id>`, or the one item an `?item=` link names. Closing an `?item=` link's
 * details keeps its filter chip.
 */
function useShownRecord(item?: string) {
  const [openId, setOpen] = useRecordParam();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const shown = openId ?? (item && item !== dismissed ? item : null);
  const close = useCallback(() => {
    setDismissed(item ?? null);
    if (openId) setOpen(null);
  }, [item, openId, setOpen]);
  return { shown, open: setOpen, close };
}

/**
 * Details on the Inventory page: an item, or a pending stock count or return to supplier (notifications link to
 * those as `/store/inventory?open=<id>`).
 */
function InventoryDetails({
  id,
  items,
  itemsLoading,
  onClose,
  onEdit
}: {
  id: string | null;
  items: InventoryItem[] | undefined;
  itemsLoading: boolean;
  onClose: () => void;
  onEdit: (item: InventoryItem) => void;
}) {
  const { t } = useTranslation();
  const { can } = usePermission();
  const counts = useStockAdjustments();
  const supplierReturns = useSupplierReturns();
  if (!id || itemsLoading || counts.isLoading || supplierReturns.isLoading) return null;
  const item = findRecord(items, id);
  const count = findRecord(counts.data, id);
  const supplierReturn = findRecord(supplierReturns.data, id);
  if (count) return <StockCountDetails adjustment={count} open onClose={onClose} />;
  if (supplierReturn) return <SupplierReturnDetails ret={supplierReturn} open onClose={onClose} />;
  if (!item) return <MissingRecord open onClose={onClose} />;
  return (
    <InventoryItemDetails
      item={item}
      open
      onClose={onClose}
      actions={
        <Button
          size="sm"
          icon={<PencilIcon />}
          disabledReason={can('procurement', 'edit') ? undefined : t('common.noPermission')}
          onClick={() => onEdit(item)}
        >
          {t('opsForms.item.edit')}
        </Button>
      }
    />
  );
}

export function InventoryPage() {
  const warehouses = useWarehouseList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role } = usePermission();
  const k = useColumnKit<InventoryItem>();
  const { data, isLoading, isError, refetch } = useInventory();
  const [dialog, setDialog] = useState<'item' | 'transfer' | 'count' | 'warehouses' | 'labels' | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  // STR-04: the items whose labels print (none chosen: every item).
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const mayPrintLabels = mayCall(role, 'store', 'itemLabels', true);
  const canCreate = can('procurement', 'create');
  const canEdit = can('procurement', 'edit');
  const noAccess = t('common.noPermission');
  // An `?item=` link shows the one item it is about and opens it; the chip lifts the filter.
  const drill = useDrilldownSearch(parseStockItemSearch);
  const { shown, open, close } = useShownRecord(drill.search.item);
  const itemChips = useStockItemChips(drill.search.item, data);
  const rows = (data ?? []).filter((i) => !drill.search.item || i.id === drill.search.item);
  const value = rows.reduce((s, i) => s + stockValue(i), 0);
  const brands = useMemo(() => Array.from(new Set((data ?? []).map((i) => i.brand))).sort(), [data]);

  const columns = useMemo<ColumnDef<InventoryItem>[]>(
    () => [
      k.code(t('store.sku'), (r) => r.sku),
      k.text('name', t('materials.col.name'), (r) => f.l(r.name), true),
      k.label(
        'brand',
        t('materials.col.brand'),
        (r) => r.brand,
        (r) => r.brand
      ),
      k.code(t('materials.col.model'), (r) => r.model, 'model'),
      k.label(
        'system',
        t('materials.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      ...warehouses.map((w) => k.number(w.id, f.l(w.name).split(' ')[0], (r) => r.stock[w.id] ?? 0)),
      k.number('total', t('store.total'), totalStock),
      k.number('reserved', t('stk.inv.reserved'), reservedStock),
      k.number('available', t('stk.inv.available'), availableStock),
      k.number('quarantine', t('stk.inv.quarantine'), quarantined),
      k.number('incoming', t('stk.inv.incoming'), (r) => r.incoming ?? 0),
      k.number('min', t('store.min'), (r) => r.minStock),
      k.status('state', t('store.state'), (r) => (isLowStock(r) ? 'lowStock' : 'inStock'))
    ],

    [k, f, t, warehouses]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('store.inv.title')}
        description={t('store.inv.subtitle')}
        actions={
          <>
            {mayPrintLabels && (
              <Button
                size="sm"
                icon={<PrinterIcon />}
                onClick={() => {
                  setLabelIds(drill.search.item ? [drill.search.item] : []);
                  setDialog('labels');
                }}
              >
                {t('stk.labels.button')}
              </Button>
            )}
            {mayCall(role, 'store', 'createWarehouse', false) && (
              <Button size="sm" icon={<WarehouseIcon />} onClick={() => setDialog('warehouses')}>
                {t('store.inv.warehouses')}
              </Button>
            )}
            <Button
              size="sm"
              icon={<ClipboardListIcon />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setDialog('count')}
            >
              {t('opsForms.count.new')}
            </Button>
            <Button
              size="sm"
              icon={<ArrowLeftRightIcon className="rtl:-scale-x-100" />}
              disabledReason={canEdit ? undefined : noAccess}
              onClick={() => setDialog('transfer')}
            >
              {t('opsForms.transfer.new')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<PlusIcon />}
              disabledReason={canCreate ? undefined : noAccess}
              onClick={() => {
                setEditingItem(null);
                setDialog('item');
              }}
            >
              {t('opsForms.item.new')}
            </Button>
          </>
        }
      />
      <FilterChips chips={itemChips} onRemove={() => drill.remove('item')} onClear={drill.clear} />
      <StockCountApprovals onOpen={open} />
      <TransfersInTransitCard />
      <StockCountsCard />
      <SupplierReturnApprovals onOpen={open} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('store.inv.items'), value: f.number(rows.length) },
          { label: t('store.inv.value'), value: f.money(value, { compact: true }) },
          { label: t('status.lowStock'), value: f.number(rows.filter(isLowStock).length) },
          { label: t('store.inv.warehouses'), value: f.number(warehouses.length) }
        ]}
      />

      <DataTable<InventoryItem>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        pageSize={20}
        importEntity={['inventory', 'openStock']}
        exportName="inventory"
        exportTitle={t('store.inv.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('store.inv.search')}
        onRowClick={(r) => open(r.id)}
        bulkActions={
          mayPrintLabels
            ? (selected) => (
                <Button
                  size="sm"
                  icon={<PrinterIcon />}
                  onClick={() => {
                    setLabelIds(selected.map((r) => r.id));
                    setDialog('labels');
                  }}
                >
                  {t('stk.labels.button')}
                </Button>
              )
            : undefined
        }
        filters={[
          {
            columnId: 'system',
            label: t('materials.col.system'),
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { columnId: 'brand', label: t('materials.col.brand'), options: brands.map((b) => ({ value: b, label: b })) },
          {
            columnId: 'state',
            label: t('store.state'),
            options: ['inStock', 'lowStock'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={BoxesIcon} title={t('store.inv.emptyTitle')} />}
      />

      <InventoryDetails
        id={shown}
        items={data}
        itemsLoading={isLoading}
        onClose={close}
        onEdit={(item) => {
          close();
          setEditingItem(item);
          setDialog('item');
        }}
      />
      <InventoryItemDialog
        open={dialog === 'item'}
        item={editingItem}
        onClose={() => {
          setDialog(null);
          setEditingItem(null);
        }}
      />
      <StockTransferDialog open={dialog === 'transfer'} onClose={() => setDialog(null)} />
      <StockCountDialog open={dialog === 'count'} onClose={() => setDialog(null)} />
      <WarehousesDialog open={dialog === 'warehouses'} onClose={() => setDialog(null)} />
      <ItemLabelsDialog
        open={dialog === 'labels'}
        itemIds={labelIds}
        total={data?.length ?? 0}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

/** Adds a catalogue item (no stock yet) or corrects one: SKU, unit cost, minimum stock and serial tracking. */
function InventoryItemDialog({
  open,
  item,
  onClose
}: {
  open: boolean;
  item: InventoryItem | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const warehouses = useOpenWarehouses();
  const create = useCommand(storeRepository.createItem);
  const update = useCommand(storeRepository.updateItem, undefined, { editing: item?.id });
  const busy = create.isPending || update.isPending;
  return (
    <FormDialog
      key={item?.id ?? 'new'}
      schema={inventoryItemSchema}
      serverError={item ? update.error : create.error}
      open={open}
      onClose={onClose}
      title={item ? t('opsForms.item.edit') : t('opsForms.item.new')}
      description={item ? item.sku : t('opsForms.item.hint')}
      submitLabel={item ? t('common.save') : t('common.add')}
      busy={busy}
      initial={
        item
          ? {
              sku: item.sku,
              name: f.l(item.name),
              system: item.system,
              brand: item.brand,
              model: item.model,
              unitCost: String(item.unitCost),
              minStock: String(item.minStock),
              tracking: trackingOf(item),
              barcode: item.barcode && item.barcode !== item.sku ? item.barcode : '',
              wastePercent: item.wastePercent === undefined ? '' : String(item.wastePercent),
              unit: item.unit ?? 'pc',
              purchaseUnit: item.purchaseUnit ?? '',
              purchaseFactor: String(item.purchaseFactor ?? 1),
              bins: binsText(item.bins, warehouses, f.isRtl ? 'ar' : 'en')
            }
          : {
              tracking: 'none',
              barcode: '',
              wastePercent: '',
              minStock: '5',
              unit: 'pc',
              purchaseUnit: '',
              purchaseFactor: '1',
              bins: ''
            }
      }
      fields={[
        { name: 'sku', label: t('store.sku'), required: true },
        { name: 'barcode', label: t('stk.barcode.label'), hint: t('stk.barcode.hint') },
        {
          name: 'system',
          label: t('materials.col.system'),
          type: 'select',
          required: true,
          options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
        },
        { name: 'name', label: t('materials.col.name'), required: true, full: true },
        { name: 'brand', label: t('materials.col.brand'), required: true },
        { name: 'model', label: t('materials.col.model'), required: true },
        { name: 'unitCost', label: t('opsForms.item.unitCost'), type: 'amount', required: true },
        { name: 'minStock', label: t('store.min'), type: 'quantity', required: true },
        {
          name: 'tracking',
          label: t('stk.tracking.label'),
          type: 'select',
          required: true,
          full: true,
          hint: t('stk.tracking.hint'),
          options: TRACKING_MODES.map((mode) => ({ value: mode, label: t(`stk.tracking.mode.${mode}`) }))
        },
        { name: 'wastePercent', label: t('stk.item.wastePercent'), hint: t('stk.item.wasteHint') },
        { name: 'unit', label: t('stk.item.unit') },
        { name: 'purchaseUnit', label: t('stk.item.purchaseUnit'), hint: t('stk.item.purchaseHint') },
        { name: 'purchaseFactor', label: t('stk.item.purchaseFactor'), type: 'quantity' },
        {
          name: 'bins',
          label: t('stk.item.bins'),
          type: 'textarea',
          full: true,
          hint: t('stk.item.binsHint', { example: `${f.l(warehouses[0]?.name)}: A-3` })
        }
      ]}
      onSubmit={(v) => {
        const input = {
          sku: v.sku,
          name: v.name,
          system: v.system as SystemId,
          brand: v.brand,
          model: v.model,
          unitCost: v.unitCost,
          minStock: v.minStock,
          ...trackingFields(v.tracking),
          barcode: v.barcode?.trim() ?? '',
          wastePercent: v.wastePercent?.trim() ? Number(v.wastePercent) : null,
          unit: v.unit || 'pc',
          purchaseUnit: v.purchaseUnit || undefined,
          purchaseFactor: Number(v.purchaseFactor) || 1,
          bins: readBins(v.bins ?? '', warehouses)
        };
        const done = {
          onSuccess: () => {
            toast.success(item ? t('common.updated') : t('opsForms.item.created', { sku: input.sku.toUpperCase() }));
            onClose();
          },
          onError: (e: unknown) => toast.error(errorText(t, e))
        };
        if (item) update.mutate({ id: item.id, ...input }, done);
        else create.mutate(input, done);
      }}
    />
  );
}

/** Moves stock between warehouses. */
function StockTransferDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const items = useInventoryList();
  const warehouses = useOpenWarehouses();
  const transfer = useCommand(storeRepository.transfer);
  const units = useFixedList('units');
  return (
    <FormDialog
      schema={stockTransferSchema}
      serverError={transfer.error}
      open={open}
      onClose={onClose}
      title={t('opsForms.transfer.new')}
      description={t('opsForms.transfer.hint')}
      submitLabel={t('opsForms.transfer.submit')}
      busy={transfer.isPending}
      fields={[
        {
          name: 'itemId',
          label: t('materials.col.name'),
          type: 'select',
          required: true,
          full: true,
          options: items.map((i) => ({
            value: i.id,
            label: `${i.sku} · ${i.brand} ${i.model} (${warehouses.map((w) => f.number(i.stock[w.id] ?? 0)).join(' / ')})`
          }))
        },
        {
          name: 'from',
          label: t('opsForms.transfer.from'),
          type: 'select',
          required: true,
          options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
        },
        {
          name: 'to',
          label: t('opsForms.transfer.to'),
          type: 'select',
          required: true,
          options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
        },
        { name: 'qty', label: t('boq.col.qty'), type: 'quantity', decimals: 3, required: true, full: true },
        // STR-05: cable or pipe is cut from a remnant, or else from a full roll.
        {
          name: 'remnantId',
          label: t('store.remnants.cutFrom'),
          type: 'select',
          full: true,
          showWhen: (v) => remnantOptions(items, units, v.itemId, v.from).length > 0,
          options: [
            { value: '', label: t('store.remnants.fullRoll') },
            ...remnantOptions(items, units).map((r) => ({
              value: r.id,
              label: `${r.model} · ${f.number(r.length)} ${r.unit}`
            }))
          ]
        },
        {
          name: 'serials',
          label: t('store.serials'),
          type: 'textarea',
          full: true,
          hint: t('stk.serials.transferHint'),
          showWhen: (v) => Boolean(items.find((i) => i.id === v.itemId)?.serialized)
        },
        // STR-04: the lots that move; left empty, first expiry first out.
        {
          name: 'lots',
          label: t('stk.lots.title'),
          type: 'textarea',
          full: true,
          hint: t('stk.lots.pickHint'),
          showWhen: (v) => Boolean(items.find((i) => i.id === v.itemId)?.lotTracked)
        }
      ]}
      onSubmit={(v) =>
        transfer.mutate(
          {
            itemId: v.itemId,
            from: v.from as WarehouseId,
            to: v.to as WarehouseId,
            qty: v.qty,
            serials: serialList(v.serials),
            lots: lotList(v.lots),
            remnantId: v.remnantId || undefined
          },
          {
            onSuccess: ({ code }) => {
              toast.success(t('opsForms.transfer.done', { code }));
              onClose();
            },
            onError: (e) => toast.error(errorText(t, e))
          }
        )
      }
    />
  );
}

/** A physical count that differs from the books; it waits for the Procurement Manager. */
function StockCountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const items = useInventoryList();
  const warehouses = useOpenWarehouses();
  const request = useCommand(storeRepository.requestAdjustment);
  return (
    <FormDialog
      schema={stockCountSchema}
      serverError={request.error}
      open={open}
      onClose={onClose}
      title={t('opsForms.count.new')}
      description={t('opsForms.count.hint')}
      submitLabel={t('opsForms.count.submit')}
      busy={request.isPending}
      fields={[
        {
          name: 'itemId',
          label: t('materials.col.name'),
          type: 'select',
          required: true,
          full: true,
          options: items.map((i) => ({ value: i.id, label: `${i.sku} · ${i.brand} ${i.model}` }))
        },
        {
          name: 'warehouseId',
          label: t('store.warehouse'),
          type: 'select',
          required: true,
          options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
        },
        { name: 'countedQty', label: t('opsForms.count.counted'), type: 'quantity', decimals: 3, required: true },
        { name: 'reason', label: t('opsForms.count.reason'), type: 'textarea', required: true },
        // B12: the units of a tracked item that are missing, or found, by serial number.
        {
          name: 'serials',
          label: t('store.serials'),
          type: 'textarea',
          full: true,
          hint: t('stk.serials.countHint'),
          showWhen: (v) => Boolean(items.find((i) => i.id === v.itemId)?.serialized)
        }
      ]}
      onSubmit={(v) =>
        request.mutate(
          {
            itemId: v.itemId,
            warehouseId: v.warehouseId as WarehouseId,
            countedQty: v.countedQty,
            reason: v.reason,
            serials: serialList(v.serials)
          },
          {
            onSuccess: (adjustment) => {
              toast.success(t('opsForms.count.sent', { code: adjustment.code }));
              onClose();
            },
            onError: (e) => toast.error(errorText(t, e))
          }
        )
      }
    />
  );
}

/** Pending stock counts: the Procurement Manager approves or rejects; never the person who counted. */
function StockCountApprovals({ onOpen }: { onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const items = useInventoryList();
  const warehouseById = useWarehouseById();
  const { data } = useStockAdjustments();
  const pending = (data ?? []).filter((a) => a.status === 'pending');
  if (pending.length === 0) return null;
  return (
    <Card>
      <CardHeader title={t('opsForms.count.pendingTitle')} subtitle={t('opsForms.count.pendingSub')} />
      <ul className="divide-y divide-line text-[13px]">
        {pending.map((a) => {
          const item = items.find((i) => i.id === a.itemId);
          return (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <button
                type="button"
                onClick={() => onOpen(a.id)}
                aria-label={t('recStore.open', { code: a.code })}
                className="flex min-w-0 flex-1 items-center gap-3 rounded text-start hover:text-accent"
              >
                <span className="font-mono text-xs">{a.code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {item ? `${item.brand} ${item.model}` : a.itemId} · {f.l(warehouseById(a.warehouseId)?.name)}
                  </span>
                  <span className="block text-xs text-fg-subtle">
                    {t('opsForms.count.line', {
                      book: f.number(a.bookQty),
                      counted: f.number(a.countedQty),
                      diff: f.number(a.countedQty - a.bookQty)
                    })}{' '}
                    · {a.reason}
                  </span>
                </span>
              </button>
              <StockCountDecision adjustment={a} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function StockInPage() {
  const purchaseOrders = usePurchaseOrderList();
  const codeOf = useProjectCode();
  const warehouseById = useWarehouseById();
  const warehouses = useWarehouseList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<GoodsReceipt>();
  const { data, isLoading, isError, refetch } = useGoodsReceipts();
  const orders = usePurchaseOrders();
  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null);
  const [openId, setOpen] = useRecordParam();
  const waiting = (orders.data ?? []).filter((o) => o.status === 'approved' && o.delivery !== 'delivered');
  const poCode = useCallback((id: string) => purchaseOrders.find((o) => o.id === id)?.code ?? '—', [purchaseOrders]);

  const columns = useMemo<ColumnDef<GoodsReceipt>[]>(
    () => [
      k.code(t('store.in.code'), (r) => r.code),
      k.code(t('chain.po'), (r) => poCode(r.poId), 'po'),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.label(
        'warehouse',
        t('store.warehouse'),
        (r) => r.warehouseId,
        (r) => f.l(warehouseById(r.warehouseId)?.name)
      ),
      k.number('lines', t('tech.mr.lines'), (r) => r.lines.length),
      k.employee('by', t('store.by'), (r) => r.by),
      k.date('date', t('store.date'), (r) => r.date),
      k.status('state', t('stk.in.state'), (r) => r.state ?? 'accepted')
    ],

    [k, f, t, codeOf, warehouseById, poCode]
  );

  return (
    <div className={page}>
      <PageHeader title={t('store.in.title')} description={t('store.in.subtitle')} />
      {waiting.length > 0 && (
        <Card>
          <CardHeader
            title={t('store.in.waiting')}
            subtitle={t('store.in.waitingSub', { n: f.number(waiting.length) })}
          />
          <ul className="grid gap-2 px-5 pb-4 md:grid-cols-2 xl:grid-cols-3">
            {waiting.slice(0, 6).map((o) => (
              <li
                key={o.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-[13px]"
              >
                <Link to={`/procurement/orders?open=${encodeURIComponent(o.id)}`} className="min-w-0 hover:text-accent">
                  <span className="block font-mono text-xs">{o.code}</span>
                  <span className="block text-[11px] text-fg-subtle">
                    {o.projectId ? codeOf(o.projectId) : t('svc.parts.service')}
                  </span>
                </Link>
                <Button
                  size="xs"
                  icon={<PackageCheckIcon />}
                  disabledReason={can('procurement', 'edit') ? undefined : t('common.noPermission')}
                  onClick={() => setReceiving(o)}
                >
                  {t('store.in.receive')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <DataTable<GoodsReceipt>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="stock-in"
        exportTitle={t('store.in.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('store.in.search')}
        onRowClick={(r) => setOpen(r.id)}
        filters={[
          {
            columnId: 'warehouse',
            label: t('store.warehouse'),
            options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
          }
        ]}
        emptyState={<EmptyState icon={PackageCheckIcon} title={t('store.in.emptyTitle')} />}
      />

      <ReceiveDialog po={receiving} onClose={() => setReceiving(null)} />
      {openId && !isLoading && (
        <GoodsReceiptDetails grn={findRecord(data, openId)} open onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

export function StockOutPage() {
  const units = useFixedList('units');
  const allItems = useInventoryList();
  const warehouseById = useWarehouseById();
  const codeOf = useProjectCode();
  const warehouses = useWarehouseList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<StockMovement>();
  const { data, isLoading, isError, refetch } = useMovements();
  const allocs = useAllocations();
  const returns = useStockReturns();
  // The Procurement Manager approves returns; never the person who asked for one.
  const pendingReturns = (returns.data ?? []).filter((r) => r.status === 'pending');
  const [openId, setOpen] = useRecordParam();
  const [dialog, setDialog] = useState<'out' | 'return' | null>(null);
  const out = useCommand(
    storeRepository.stockOut,
    (v: {
      itemId: string;
      warehouseId: WarehouseId;
      qty: number;
      reason: string;
      serials?: string[];
      remnantId?: string;
    }) => v
  );
  const back = useCommand(
    storeRepository.returnToStock,
    (v: { allocationId: string; model: string; qty: number; serials: string[]; lots?: LotQty[] }) => v
  );
  /** STR-04: the issue line took lots, so the return may name them. */
  const returnLotsShown = (line?: string) => {
    const [allocationId, model] = (line ?? '').split('|');
    return Boolean(allocs.data?.find((a) => a.id === allocationId)?.lines.find((l) => l.model === model)?.lots?.length);
  };
  const canEdit = can('procurement', 'edit');
  const name = useCallback(
    (id: string) => {
      const i = allItems.find((x) => x.id === id);
      return i ? `${i.brand} ${i.model}` : '—';
    },
    [allItems]
  );

  const columns = useMemo<ColumnDef<StockMovement>[]>(
    () => [
      k.code(t('store.mv.code'), (r) => r.code),
      k.date('date', t('store.date'), (r) => r.date),
      k.label(
        'kind',
        t('store.mv.kind'),
        (r) => r.kind,
        (r) => t(`store.mv.${r.kind}`)
      ),
      k.text('item', t('materials.col.name'), (r) => name(r.itemId), true),
      k.number('qty', t('boq.col.qty'), (r) => r.qty),
      k.label(
        'warehouse',
        t('store.warehouse'),
        (r) => r.warehouseId,
        (r) => f.l(warehouseById(r.warehouseId)?.name)
      ),
      k.code(t('projects.col.code'), (r) => (r.projectId ? codeOf(r.projectId) : '—'), 'project'),
      k.code(t('store.mv.ref'), (r) => r.ref, 'ref')
    ],

    [k, f, t, warehouseById, codeOf, name]
  );

  const kinds: MovementKind[] = ['in', 'out', 'allocation', 'return', 'transfer', 'adjustment'];
  const done = (msg: string) => ({
    onSuccess: () => {
      toast.success(msg);
      setDialog(null);
    },
    onError: (e: unknown) => toast.error(t('store.mv.failed'), { description: errorText(t, e) })
  });

  return (
    <div className={page}>
      <PageHeader
        title={t('store.mv.title')}
        description={t('store.mv.subtitle')}
        actions={
          <>
            <Button
              size="sm"
              icon={<Undo2Icon className="rtl:-scale-x-100" />}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
              onClick={() => setDialog('return')}
            >
              {t('store.mv.newReturn')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={<PackageMinusIcon />}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
              onClick={() => setDialog('out')}
            >
              {t('store.mv.newOut')}
            </Button>
          </>
        }
      />

      <DataTable<StockMovement>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="stock-movements"
        exportTitle={t('store.mv.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('store.mv.search')}
        onRowClick={(r) => setOpen(r.id)}
        initialSorting={[{ id: 'date', desc: true }]}
        filters={[
          {
            columnId: 'kind',
            label: t('store.mv.kind'),
            options: kinds.map((v) => ({ value: v, label: t(`store.mv.${v}`) }))
          },
          {
            columnId: 'warehouse',
            label: t('store.warehouse'),
            options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
          }
        ]}
        emptyState={<EmptyState icon={ArrowLeftRightIcon} title={t('store.mv.emptyTitle')} />}
      />

      {pendingReturns.length > 0 && (
        <Card>
          <CardHeader title={t('store.ret.title')} subtitle={t('store.ret.subtitle')} />
          <ul className="divide-y divide-line text-[13px]">
            {pendingReturns.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setOpen(r.id)}
                  aria-label={t('recStore.open', { code: r.code })}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded text-start hover:text-accent"
                >
                  <span className="font-mono text-xs">{r.code}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {f.l(r.name)} <span className="font-mono text-xs text-fg-subtle">{r.model}</span> ·{' '}
                    {t('store.ret.line', { qty: f.number(r.qty), project: codeOf(r.projectId) })}
                  </span>
                </button>
                <StockReturnDecision ret={r} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {openId && !isLoading && !returns.isLoading && (
        <>
          {findRecord(returns.data, openId) ? (
            <StockReturnDetails ret={findRecord(returns.data, openId)} open onClose={() => setOpen(null)} />
          ) : (
            <MovementDetails movement={findRecord(data, openId)} open onClose={() => setOpen(null)} />
          )}
        </>
      )}

      <FormDialog
        schema={stockOutSchema}
        serverError={out.error}
        open={dialog === 'out'}
        onClose={() => setDialog(null)}
        title={t('store.mv.newOut')}
        description={t('stk.out.hint')}
        submitLabel={t('store.mv.issue')}
        busy={out.isPending}
        fields={[
          {
            name: 'itemId',
            label: t('materials.col.name'),
            type: 'select',
            required: true,
            full: true,
            options: allItems.map((i) => ({ value: i.id, label: `${i.brand} ${i.model} (${availableStock(i)})` }))
          },
          {
            name: 'warehouseId',
            label: t('store.warehouse'),
            type: 'select',
            required: true,
            options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
          },
          { name: 'qty', label: t('boq.col.qty'), type: 'quantity', decimals: 3, required: true },
          // STR-05: cable or pipe is cut from a remnant, or else from a full roll.
          {
            name: 'remnantId',
            label: t('store.remnants.cutFrom'),
            type: 'select',
            full: true,
            showWhen: (v) => remnantOptions(allItems, units, v.itemId, v.warehouseId).length > 0,
            options: [
              { value: '', label: t('store.remnants.fullRoll') },
              ...remnantOptions(allItems, units).map((r) => ({
                value: r.id,
                label: `${r.model} · ${f.number(r.length)} ${r.unit}`
              }))
            ]
          },
          {
            name: 'reason',
            label: t('stk.reason'),
            type: 'textarea',
            required: true,
            full: true
          },
          // B12: a tracked item leaves by its serial numbers.
          {
            name: 'serials',
            label: t('store.serials'),
            type: 'textarea',
            full: true,
            hint: t('stk.serials.transferHint'),
            showWhen: (v) => Boolean(allItems.find((i) => i.id === v.itemId)?.serialized)
          }
        ]}
        onSubmit={(v) =>
          out.mutate(
            {
              itemId: v.itemId,
              warehouseId: v.warehouseId as WarehouseId,
              qty: v.qty,
              reason: v.reason,
              serials: serialList(v.serials),
              remnantId: v.remnantId || undefined
            },
            done(t('store.mv.issued'))
          )
        }
      />

      <FormDialog
        schema={stockReturnSchema}
        serverError={back.error}
        open={dialog === 'return'}
        onClose={() => setDialog(null)}
        title={t('store.mv.newReturn')}
        description={t('store.mv.returnHint')}
        submitLabel={t('store.mv.return')}
        busy={back.isPending}
        fields={[
          {
            name: 'line',
            label: t('chain.allocation'),
            type: 'select',
            required: true,
            full: true,
            options: (allocs.data ?? []).flatMap((a) =>
              a.lines
                .filter((l) => l.qty > 0)
                .map((l) => ({ value: `${a.id}|${l.model}`, label: `${a.code} · ${l.model} (${l.qty})` }))
            )
          },
          { name: 'qty', label: t('boq.col.qty'), type: 'quantity', required: true, full: true },
          {
            name: 'serials',
            label: t('store.serials'),
            type: 'textarea',
            full: true,
            hint: t('stk.serials.returnHint')
          },
          // STR-04: the lots going back; left empty, those the issue took.
          {
            name: 'lots',
            label: t('stk.lots.title'),
            type: 'textarea',
            full: true,
            hint: t('stk.lots.returnHint'),
            showWhen: (v) => returnLotsShown(String(v.line ?? ''))
          }
        ]}
        onSubmit={(v) => {
          const [allocationId, model] = v.line.split('|');
          back.mutate(
            { allocationId, model, qty: v.qty, serials: serialList(v.serials), lots: lotList(v.lots) },
            done(t('store.ret.requested'))
          );
        }}
      />
    </div>
  );
}

export function AllocationsPage() {
  const codeOf = useProjectCode();
  const warehouseById = useWarehouseById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role } = usePermission();
  const pick = useCommand(storeRepository.pick);
  const k = useColumnKit<Allocation>();
  const { data, isLoading, isError, refetch } = useAllocations();
  const readyOrders = useAllocatable();
  const requests = useMaterialRequests();
  const reservations = useReservations({ enabled: mayCall(role, 'store', 'listReservations', true) });
  const [issuing, setIssuing] = useState<ReadyToIssue | null>(null);
  const [openId, setOpen] = useRecordParam();
  const pickedOf = (mrId: string) => requests.data?.find((m) => m.id === mrId)?.picked;
  const ready: ReadyToIssue[] = [
    // Stock reserved for an approved request, not issued yet.
    ...(requests.data ?? [])
      .filter((m) => ['reserved', 'inProcurement', 'received'].includes(m.status))
      .map((m) => ({
        m,
        lines: waitingToIssue(
          m,
          (data ?? []).some((a) => a.mrId === m.id && !a.poId)
        )
      }))
      .filter(({ lines }) => lines.length > 0)
      .map(({ m, lines }) => ({
        code: m.code,
        projectId: m.projectId,
        mrId: m.id,
        to: `/technical/material-requests?open=${encodeURIComponent(m.id)}`,
        // STR-04: the lots offered are those of the store holding the reservation.
        lines: lines.map((l) => ({
          model: l.model,
          name: l.name,
          qty: l.qty,
          warehouseId: reservedWarehouse(reservations.data ?? [], m.id, l.model)
        }))
      })),
    ...(readyOrders.data ?? []).map((o) => ({
      code: o.code,
      projectId: o.projectId,
      poId: o.id,
      warehouseId: o.toIssue[0]?.warehouseId,
      to: `/procurement/orders?open=${encodeURIComponent(o.id)}`,
      lines: o.toIssue.map(({ model, qty }) => ({
        model,
        qty,
        name: o.lines.find((l) => l.model.toLowerCase() === model.toLowerCase())?.name ?? { en: model, ar: model }
      }))
    }))
  ];

  const columns = useMemo<ColumnDef<Allocation>[]>(
    () => [
      k.code(t('store.al.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => (r.projectId ? codeOf(r.projectId) : t('svc.parts.service')), 'project'),
      k.label(
        'warehouse',
        t('store.warehouse'),
        (r) => r.warehouseId,
        (r) => f.l(warehouseById(r.warehouseId)?.name)
      ),
      k.number('lines', t('tech.mr.lines'), (r) => r.lines.length),
      k.money('cost', t('store.al.cost'), (r) => r.cost),
      k.date('date', t('store.date'), (r) => r.date)
    ],

    [k, f, t, codeOf, warehouseById]
  );

  return (
    <div className={page}>
      <PageHeader title={t('store.al.title')} description={t('store.al.subtitle')} />
      {ready.length > 0 && (
        <Card>
          <CardHeader title={t('store.al.ready')} subtitle={t('store.al.readySub')} />
          <ul className="grid gap-2 px-5 pb-4 md:grid-cols-2 xl:grid-cols-3">
            {ready.map((o) => (
              <li
                key={o.code}
                className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-[13px]"
              >
                <Link to={o.to} className="min-w-0 hover:text-accent">
                  <span className="block font-mono text-xs">{o.code}</span>
                  <span className="block text-[11px] text-fg-subtle">
                    {o.projectId ? codeOf(o.projectId) : t('svc.parts.service')}
                  </span>
                </Link>
                <span className="flex shrink-0 items-center gap-1.5">
                  {o.mrId &&
                    (pickedOf(o.mrId) ? (
                      <Badge tone="success" dot>
                        {t('stk.pick.done')}
                      </Badge>
                    ) : (
                      mayCall(role, 'store', 'pick', false) && (
                        <Button
                          size="xs"
                          variant="ghost"
                          loading={pick.isPending}
                          onClick={() =>
                            pick.mutate(
                              { id: o.mrId ?? '' },
                              {
                                onSuccess: () => toast.success(t('stk.pick.toast')),
                                onError: (e) => toast.error(errorText(t, e))
                              }
                            )
                          }
                        >
                          {t('stk.pick.mark')}
                        </Button>
                      )
                    ))}
                  <Button
                    size="xs"
                    variant="primary"
                    icon={<WarehouseIcon />}
                    disabledReason={can('procurement', 'edit') ? undefined : t('common.noPermission')}
                    onClick={() => setIssuing(o)}
                  >
                    {t('store.al.allocate')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <DataTable<Allocation>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="allocations"
        exportTitle={t('store.al.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('store.al.search')}
        onRowClick={(r) => setOpen(r.id)}
        emptyState={<EmptyState icon={WarehouseIcon} title={t('store.al.emptyTitle')} />}
      />

      {mayCall(role, 'store', 'listReservations', true) && <ReservationsCard />}
      <IssueDialog ready={issuing} onClose={() => setIssuing(null)} />
      {openId && !isLoading && (
        <AllocationDetails allocation={findRecord(data, openId)} open onClose={() => setOpen(null)} />
      )}
    </div>
  );
}

export function StockAlertsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<InventoryItem>();
  const { data, isLoading, isError, refetch } = useInventory();
  // A low-stock notification shows its item, even once it is restocked; the chip lifts the filter.
  const drill = useDrilldownSearch(parseStockItemSearch);
  const itemChips = useStockItemChips(drill.search.item, data);
  const { item } = drill.search;
  const { shown, open, close } = useShownRecord(item);
  const [raising, setRaising] = useState(false);
  const canRaise = can('procurement', 'create');
  const rows = useMemo(() => (data ?? []).filter((i) => (item ? i.id === item : isLowStock(i))), [data, item]);

  const columns = useMemo<ColumnDef<InventoryItem>[]>(
    () => [
      k.code(t('store.sku'), (r) => r.sku),
      k.text('item', t('materials.col.name'), (r) => `${r.brand} ${r.model}`, true),
      k.label(
        'system',
        t('materials.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      k.number('total', t('store.total'), totalStock),
      k.number('min', t('store.min'), (r) => r.minStock),
      k.number('short', t('store.short'), (r) => r.minStock - totalStock(r))
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('store.alerts.title')}
        description={t('store.alerts.subtitle')}
        actions={
          <Badge tone="warning" dot>
            {t('store.alerts.count', { n: f.number(rows.length) })}
          </Badge>
        }
      />
      <FilterChips chips={itemChips} onRemove={() => drill.remove('item')} onClear={drill.clear} />
      <DataTable<InventoryItem>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="low-stock"
        exportTitle={t('store.alerts.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('store.inv.search')}
        initialSorting={[{ id: 'short', desc: true }]}
        onRowClick={(r) => open(r.id)}
        emptyState={
          <EmptyState
            icon={TriangleAlertIcon}
            title={t('store.alerts.emptyTitle')}
            description={t('store.alerts.emptyBody')}
          />
        }
      />
      {shown && !isLoading && (
        <InventoryItemDetails
          item={findRecord(data, shown)}
          open
          onClose={close}
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={<PlusIcon />}
              disabledReason={canRaise ? undefined : t('common.noPermission')}
              onClick={() => {
                close();
                setRaising(true);
              }}
            >
              {t('opsForms.pr.new')}
            </Button>
          }
        />
      )}
      <ManualPurchaseRequestDialog open={raising} onClose={() => setRaising(false)} />
    </div>
  );
}

export function InventoryReportsPage() {
  const warehouses = useWarehouseList();
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useInventory();
  const moves = useMovements();
  const [tab, setTab] = useState<'valuation' | 'movement' | 'aging'>('valuation');
  const [openId, setOpen] = useRecordParam();
  const rows = data ?? [];
  const money = (v: number) => f.money(v, { compact: true });

  const chart =
    tab === 'valuation'
      ? {
          data: warehouses.map((w) => ({ name: f.l(w.name), value: warehouseValue(rows, w.id) })),
          format: money,
          label: t('store.inv.value')
        }
      : tab === 'movement'
        ? {
            data: (['in', 'out', 'allocation', 'return', 'adjustment'] as const).map((k) => ({
              name: t(`store.mv.${k}`),
              value: (moves.data ?? []).filter((m) => m.kind === k).reduce((s, m) => s + m.qty, 0)
            })),
            format: (v: number) => f.number(v),
            label: t('boq.col.qty')
          }
        : {
            data: agingBuckets.map((b) => ({
              name: t('store.rep.days', { range: b }),
              value: rows.filter((i) => agingBucket(i) === b).reduce((s, i) => s + stockValue(i), 0)
            })),
            format: money,
            label: t('store.inv.value')
          };

  return (
    <div className={page}>
      <PageHeader
        title={t('store.rep.title')}
        description={t('store.rep.subtitle')}
        actions={<DrilldownLink route="/procurement/shortages" label={t('shortage.title')} />}
      />
      <Tabs<'valuation' | 'movement' | 'aging'>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'valuation', label: t('store.rep.valuation') },
          { id: 'movement', label: t('store.rep.movement') },
          { id: 'aging', label: t('store.rep.aging') }
        ]}
      />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={BoxesIcon} title={t('store.inv.emptyTitle')} />
        </Card>
      ) : (
        <Card>
          <CardHeader title={t(`store.rep.${tab}`)} />
          <SimpleBarChart data={chart.data} format={chart.format} label={chart.label} />
        </Card>
      )}
      {tab === 'valuation' && !isError && rows.length > 0 && (
        <InventoryValuationTable
          items={rows}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          onOpenItem={setOpen}
        />
      )}
      {openId && !isLoading && (
        <InventoryItemDetails item={findRecord(data, openId)} open onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
