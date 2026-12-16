import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BoxesIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { InventoryItem } from '../../../types/operations';
import { systemById, systems } from '../../../config/systems';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useWarehouseList } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { valuationRows, valuationTotals, type ValuationRow } from '../../../utils/stock';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { StatTiles } from '../../../components/ui/StatTiles';

/**
 * Inventory valuation (proposal p.13): quantity × unit cost per item and warehouse, totals per warehouse and per
 * system, and the minimum-stock flag. Procurement, Accounts and CEO / GM; engineers never see stock balances.
 */
export function InventoryValuationTable({
  items,
  isLoading,
  isError,
  onRetry,
  onOpenItem
}: {
  items: InventoryItem[];
  isLoading?: boolean;
  /** The stock list failed to load: the table shows the error and a retry, never "no items". */
  isError?: boolean;
  onRetry?: () => void;
  /** Clicking a row opens that item's details. */
  onOpenItem?: (itemId: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const warehouses = useWarehouseList();
  const rows = useMemo(() => valuationRows(items), [items]);
  const totals = useMemo(() => valuationTotals(rows), [rows]);
  const warehouseName = useMemo(() => {
    const byId = new Map(warehouses.map((w) => [w.id, w.name]));
    return (id: string) => f.l(byId.get(id as ValuationRow['warehouseId'])) || id;
  }, [warehouses, f]);

  const k = useColumnKit<ValuationRow>();
  const columns = useMemo<ColumnDef<ValuationRow>[]>(
    () => [
      k.code(t('invVal.col.sku'), (r) => r.sku, 'sku'),
      k.text('name', t('invVal.col.item'), (r) => f.l(r.name), true),
      k.label(
        'system',
        t('invVal.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system]?.label)
      ),
      k.label(
        'warehouse',
        t('invVal.col.warehouse'),
        (r) => r.warehouseId,
        (r) => warehouseName(r.warehouseId)
      ),
      k.number('qty', t('invVal.col.qty'), (r) => r.qty),
      k.money('unitCost', t('invVal.col.unitCost'), (r) => r.unitCost),
      k.money('value', t('invVal.col.value'), (r) => r.value),
      {
        id: 'low',
        accessorFn: (r) => (r.low ? 'low' : 'ok'),
        filterFn: 'equalsString',
        header: t('invVal.col.stock'),
        meta: { label: t('invVal.col.stock'), exportValue: (r) => t(r.low ? 'invVal.low' : 'invVal.ok') },
        cell: ({ row }) =>
          row.original.low ? (
            <Badge tone="danger" dot>
              {t('invVal.low')}
            </Badge>
          ) : (
            <span className="text-xs text-fg-subtle">{t('invVal.ok')}</span>
          )
      }
    ],
    [k, t, f, warehouseName]
  );

  return (
    <>
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('invVal.total'), value: f.money(totals.total, { compact: true }) },
          ...warehouses.map((w) => ({
            label: f.l(w.name),
            value: f.money(totals.byWarehouse[w.id] ?? 0, { compact: true })
          })),
          { label: t('invVal.lowItems'), value: f.number(totals.lowItems) }
        ]}
      />
      <Card>
        <CardHeader title={t('invVal.bySystem')} />
        <ul className="grid gap-x-6 px-5 pb-4 text-[13px] sm:grid-cols-2 lg:grid-cols-3">
          {systems
            .filter((s) => totals.bySystem[s.id])
            .map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 border-b border-line py-2">
                <span>{f.l(s.label)}</span>
                <span className="font-semibold tabular-nums">
                  {f.money(totals.bySystem[s.id] ?? 0, { compact: true })}
                </span>
              </li>
            ))}
        </ul>
      </Card>
      <DataTable<ValuationRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        initialSorting={[{ id: 'value', desc: true }]}
        exportName="inventory-valuation"
        exportTitle={t('invVal.title')}
        canExport={can('procurement', 'view')}
        searchPlaceholder={t('invVal.search')}
        onRowClick={onOpenItem ? (r) => onOpenItem(r.itemId) : undefined}
        filters={[
          {
            columnId: 'warehouse',
            label: t('invVal.col.warehouse'),
            options: warehouses.map((w) => ({ value: w.id, label: f.l(w.name) }))
          },
          {
            columnId: 'system',
            label: t('invVal.col.system'),
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          {
            columnId: 'low',
            label: t('invVal.col.stock'),
            options: [
              { value: 'low', label: t('invVal.low') },
              { value: 'ok', label: t('invVal.ok') }
            ]
          }
        ]}
        emptyState={<EmptyState icon={BoxesIcon} title={t('store.inv.emptyTitle')} />}
      />
    </>
  );
}
