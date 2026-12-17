import { useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { TruckIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useProjectList, useSupplierById, useSupplierList } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import {
  parseSupplierDelaysSearch,
  supplierDelayStatusFilters,
  type SupplierDelaysSearch
} from '../../../lib/drilldownSearch';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { useGoodsReceipts, usePurchaseOrders } from '../../operations/api';
import {
  poDelayRows,
  supplierDelaySummaries,
  type PoDelayRow,
  type PoDelayStatus,
  type SupplierDelaySummary
} from '../supplierDelays';

const statusTone: Record<PoDelayStatus, Tone> = {
  onTime: 'success',
  late: 'warning',
  open: 'info',
  openLate: 'danger'
};

/** Supplier delays (proposal p.13): on-time record per supplier and expected vs received per purchase order. */
export function SupplierDelaysPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const supplierById = useSupplierById();
  const suppliers = useSupplierList();
  const projects = useProjectList();
  const orders = usePurchaseOrders();
  const receipts = useGoodsReceipts();
  const { search, update, remove, clear } = useDrilldownSearch(parseSupplierDelaysSearch);
  const isLoading = orders.isLoading || receipts.isLoading;
  const isError = orders.isError || receipts.isError;
  const projectCode = useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p.code]));
    return (id: string) => byId.get(id) ?? id;
  }, [projects]);

  const all = useMemo(
    () => poDelayRows(orders.data ?? [], receipts.data ?? [], new Date(currentTime())),
    [orders.data, receipts.data]
  );
  const inScope = useMemo(
    () =>
      all.filter(
        (r) =>
          (!search.supplier || r.supplierId === search.supplier) && (!search.project || r.projectId === search.project)
      ),
    [all, search.supplier, search.project]
  );
  const rows = useMemo(
    () => inScope.filter((r) => !search.status || r.status === search.status),
    [inScope, search.status]
  );
  const summaries = useMemo(() => supplierDelaySummaries(inScope), [inScope]);
  const delivered = inScope.filter((r) => r.status === 'onTime' || r.status === 'late');
  const onTime = delivered.filter((r) => r.status === 'onTime').length;
  const openLate = inScope.filter((r) => r.status === 'openLate');

  const ks = useColumnKit<SupplierDelaySummary>();
  const supplierColumns = useMemo<ColumnDef<SupplierDelaySummary>[]>(
    () => [
      ks.text('supplier', t('supDelay.col.supplier'), (r) => f.l(supplierById(r.supplierId)?.name), true),
      ks.number('orders', t('supDelay.col.orders'), (r) => r.orders),
      ks.number('delivered', t('supDelay.col.delivered'), (r) => r.delivered),
      ks.number('onTime', t('supDelay.status.onTime'), (r) => r.onTime),
      ks.number('late', t('supDelay.status.late'), (r) => r.late),
      ks.percent('onTimePct', t('supDelay.col.onTimePct'), (r) => r.onTimePct ?? 0),
      ks.number('averageDaysLate', t('supDelay.col.avgDaysLate'), (r) => r.averageDaysLate),
      {
        ...ks.number('openLate', t('supDelay.status.openLate'), (r) => r.openLate),
        cell: ({ row }) =>
          row.original.openLate ? (
            <Link
              to="/procurement/orders"
              search={{ supplier: row.original.supplierId, late: true }}
              onClick={(e) => e.stopPropagation()}
              className="font-semibold text-danger hover:underline"
            >
              {f.number(row.original.openLate)}
            </Link>
          ) : (
            <span className="text-fg-muted">{f.number(0)}</span>
          )
      },
      {
        id: 'projects',
        accessorFn: (r) => r.affectedProjects.map(projectCode).join(', '),
        header: t('supDelay.col.affectedProjects'),
        enableSorting: false,
        meta: { label: t('supDelay.col.affectedProjects') },
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1.5">
            {row.original.affectedProjects.length === 0
              ? '—'
              : row.original.affectedProjects.map((id) => (
                  <Link
                    key={id}
                    to="/projects/$projectId"
                    params={{ projectId: id }}
                    onClick={(e) => e.stopPropagation()}
                    className="font-mono text-xs text-accent hover:underline"
                  >
                    {projectCode(id)}
                  </Link>
                ))}
          </span>
        )
      }
    ],
    [ks, t, f, supplierById, projectCode]
  );

  const k = useColumnKit<PoDelayRow>();
  const poColumns = useMemo<ColumnDef<PoDelayRow>[]>(
    () => [
      k.code(t('supDelay.col.po'), (r) => r.code),
      k.text('supplier', t('supDelay.col.supplier'), (r) => f.l(supplierById(r.supplierId)?.name)),
      {
        id: 'project',
        accessorFn: (r) => projectCode(r.projectId),
        header: t('drill.project'),
        meta: { label: t('drill.project') },
        cell: ({ row }) => (
          <Link
            to="/projects/$projectId"
            params={{ projectId: row.original.projectId }}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs text-accent hover:underline"
          >
            {projectCode(row.original.projectId)}
          </Link>
        )
      },
      k.date('expected', t('supDelay.col.expected'), (r) => r.expected),
      k.date('received', t('supDelay.col.received'), (r) => r.received),
      k.number('daysLate', t('supDelay.col.daysLate'), (r) => r.daysLate),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('drill.status'),
        meta: { label: t('drill.status'), exportValue: (r) => t(`supDelay.status.${r.status}`) },
        cell: ({ row }) => (
          <Badge tone={statusTone[row.original.status]} dot>
            {t(`supDelay.status.${row.original.status}`)}
          </Badge>
        )
      },
      k.money('total', t('supDelay.col.value'), (r) => r.total)
    ],
    [k, t, f, supplierById, projectCode]
  );

  const chips: FilterChip[] = [
    search.supplier && {
      key: 'supplier',
      label: t('supDelay.col.supplier'),
      value: f.l(supplierById(search.supplier)?.name) || search.supplier
    },
    search.project && { key: 'project', label: t('drill.project'), value: projectCode(search.project) },
    search.status && { key: 'status', label: t('drill.status'), value: t(`supDelay.status.${search.status}`) }
  ].filter((chip): chip is FilterChip => Boolean(chip));

  return (
    <div className={page}>
      <PageHeader title={t('supDelay.title')} description={t('supDelay.subtitle')} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-fg-subtle">
          {t('supDelay.col.supplier')}
          <Select
            className="mt-1 h-8 w-48 text-xs"
            value={search.supplier ?? ''}
            onChange={(e) => update({ supplier: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {f.l(s.name)}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('drill.project')}
          <Select
            className="mt-1 h-8 w-40 text-xs"
            value={search.project ?? ''}
            onChange={(e) => update({ project: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('drill.status')}
          <Select
            className="mt-1 h-8 w-40 text-xs"
            value={search.status ?? ''}
            onChange={(e) => update({ status: (e.target.value || undefined) as SupplierDelaysSearch['status'] })}
          >
            <option value="">{t('drill.all')}</option>
            {supplierDelayStatusFilters.map((s) => (
              <option key={s} value={s}>
                {t(`supDelay.status.${s}`)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof SupplierDelaysSearch)} onClear={clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('supDelay.col.onTimePct'),
            value: delivered.length ? f.percent((onTime / delivered.length) * 100, 1) : '—',
            sub: t('supDelay.tiles.deliveredSub', { n: f.number(delivered.length) })
          },
          { label: t('supDelay.status.late'), value: f.number(delivered.length - onTime) },
          { label: t('supDelay.status.openLate'), value: f.number(openLate.length) },
          {
            label: t('supDelay.col.affectedProjects'),
            value: f.number(new Set(openLate.map((r) => r.projectId)).size)
          }
        ]}
      />
      <p className="text-xs text-fg-subtle">{t('supDelay.note')}</p>
      <Card>
        <CardHeader title={t('supDelay.bySupplier')} />
        <DataTable<SupplierDelaySummary>
          flush
          data={summaries}
          columns={supplierColumns}
          getRowId={(r) => r.supplierId}
          isLoading={isLoading}
          isError={isError}
          initialSorting={[{ id: 'onTimePct', desc: false }]}
          exportName="supplier-on-time"
          exportTitle={t('supDelay.bySupplier')}
          canExport={can('procurement', 'export')}
          onRowClick={(r) => update({ supplier: r.supplierId })}
          pageSize={10}
          emptyState={<EmptyState icon={TruckIcon} title={t('supDelay.empty')} />}
        />
      </Card>
      <DataTable<PoDelayRow>
        data={rows}
        columns={poColumns}
        getRowId={(r) => r.poId}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => {
          void orders.refetch();
          void receipts.refetch();
        }}
        initialSorting={[{ id: 'daysLate', desc: true }]}
        exportName="supplier-delays"
        exportTitle={t('supDelay.title')}
        canExport={can('procurement', 'export')}
        searchPlaceholder={t('supDelay.search')}
        onRowClick={(r) => void navigate({ to: '/procurement/orders', search: { po: r.code } })}
        emptyState={<EmptyState icon={TruckIcon} title={t('supDelay.empty')} />}
      />
    </div>
  );
}
