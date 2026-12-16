import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PackageSearchIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useSupplierById } from '../../../hooks/useLookups';
import { seesStockBalances } from '../../../lib/accessPolicy';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { parseShortageSearch, shortageStatusFilters, type ShortageStatusFilter } from '../../../lib/drilldownSearch';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import {
  useMaterialRequests,
  useProjects,
  usePurchaseOrders,
  usePurchaseRequests,
  useTasks
} from '../../operations/api';
import { materialShortages, type ShortageRow, type ShortageStatus } from '../shortage';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { MissingRecord } from '../components/ProcurementDetails';

const statusTone: Record<ShortageStatus, Tone> = {
  noPr: 'danger',
  requested: 'warning',
  ordered: 'info',
  partial: 'info',
  delivered: 'success'
};

const linkCls = 'font-mono text-xs text-accent hover:underline';

export function ShortageReportPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role } = usePermission();
  const [openId, setOpen] = useRecordParam();
  const supplierById = useSupplierById();
  const showStock = seesStockBalances(role);
  const requests = useMaterialRequests();
  const prs = usePurchaseRequests();
  const pos = usePurchaseOrders();
  const tasks = useTasks();
  const projects = useProjects();
  const { search, update, remove, clear } = useDrilldownSearch(parseShortageSearch);
  const isLoading = requests.isLoading || prs.isLoading || pos.isLoading || tasks.isLoading || projects.isLoading;
  const isError = requests.isError || prs.isError || pos.isError || tasks.isError || projects.isError;
  const retry = () => {
    void requests.refetch();
    void prs.refetch();
    void pos.refetch();
    void tasks.refetch();
    void projects.refetch();
  };
  const codeOf = useMemo(() => {
    const map = new Map((projects.data ?? []).map((p) => [p.id, p.code]));
    return (id: string) => map.get(id) ?? '';
  }, [projects.data]);

  const all = useMemo(
    () =>
      materialShortages({
        requests: requests.data ?? [],
        purchaseRequests: prs.data ?? [],
        purchaseOrders: pos.data ?? [],
        tasks: tasks.data ?? [],
        projects: projects.data ?? [],
        nowMs: currentTime()
      }),
    [requests.data, prs.data, pos.data, tasks.data, projects.data]
  );
  const rows = useMemo(
    () =>
      all.filter(
        (r) =>
          (!search.project || r.projectId === search.project) &&
          (!search.supplier || r.supplierId === search.supplier) &&
          // With no status picked the page shows what is still open: a delivered shortage is history, kept one filter away.
          (!search.status ? r.status !== 'delivered' : search.status === 'late' ? r.late : r.status === search.status)
      ),
    [all, search.project, search.supplier, search.status]
  );
  const suppliers = useMemo(() => [...new Set(all.flatMap((r) => (r.supplierId ? [r.supplierId] : [])))], [all]);
  const projectIds = useMemo(() => [...new Set(all.map((r) => r.projectId))], [all]);

  const k = useColumnKit<ShortageRow>();
  const columns = useMemo<ColumnDef<ShortageRow>[]>(
    () => [
      {
        id: 'project',
        accessorFn: (r) => codeOf(r.projectId),
        header: t('shortage.col.project'),
        meta: { label: t('shortage.col.project') },
        cell: ({ row, getValue }) => (
          <Link
            to="/projects/$projectId"
            params={{ projectId: row.original.projectId }}
            onClick={(e) => e.stopPropagation()}
            className={linkCls}
          >
            {getValue<string>()}
          </Link>
        )
      },
      {
        id: 'request',
        accessorFn: (r) => r.mrCode,
        header: t('shortage.col.request'),
        meta: { label: t('shortage.col.request') },
        cell: ({ row, getValue }) => (
          <Link
            to="/technical/material-requests"
            search={{ project: row.original.projectId }}
            onClick={(e) => e.stopPropagation()}
            className={linkCls}
          >
            {getValue<string>()}
          </Link>
        )
      },
      {
        id: 'item',
        accessorFn: (r) => `${f.l(r.item)} ${r.model}`,
        header: t('shortage.col.item'),
        meta: { label: t('shortage.col.item') },
        cell: ({ row }) => (
          <span className="block">
            <span className="block font-medium text-fg">{f.l(row.original.item)}</span>
            <span className="block font-mono text-[11px] text-fg-subtle">{row.original.model}</span>
          </span>
        )
      },
      k.number('required', t('shortage.col.required'), (r) => r.required),
      ...(showStock ? [k.number('fromStock', t('shortage.col.fromStock'), (r) => r.fromStock)] : []),
      {
        id: 'shortage',
        accessorFn: (r) => r.shortage,
        header: t('shortage.col.shortage'),
        meta: { label: t('shortage.col.shortage'), align: 'end' },
        cell: ({ getValue }) => (
          <span className="font-semibold tabular-nums text-danger">{f.number(getValue<number>())}</span>
        )
      },
      {
        id: 'pr',
        accessorFn: (r) => r.prCode ?? '',
        header: t('shortage.col.pr'),
        meta: {
          label: t('shortage.col.pr'),
          exportValue: (r) => (r.prCode ? `${r.prCode} (${t(`status.${r.prStatus}`)})` : '—')
        },
        cell: ({ row }) =>
          row.original.prCode ? (
            <Link
              to="/procurement/requests"
              search={{ pr: row.original.prId }}
              onClick={(e) => e.stopPropagation()}
              className={linkCls}
            >
              {row.original.prCode}
            </Link>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      {
        id: 'po',
        accessorFn: (r) => r.poCode ?? '',
        header: t('shortage.col.po'),
        meta: { label: t('shortage.col.po'), exportValue: (r) => r.poCode ?? '—' },
        cell: ({ row }) =>
          row.original.poCode ? (
            <Link
              to="/procurement/orders"
              search={{ po: row.original.poCode }}
              onClick={(e) => e.stopPropagation()}
              className={linkCls}
            >
              {row.original.poCode}
            </Link>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      k.text('supplier', t('shortage.col.supplier'), (r) =>
        r.supplierId ? f.l(supplierById(r.supplierId)?.name) : '—'
      ),
      k.date('eta', t('shortage.col.eta'), (r) => r.eta),
      k.date('planned', t('shortage.col.planned'), (r) => r.plannedDate),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        header: t('shortage.col.status'),
        meta: { label: t('shortage.col.status'), exportValue: (r) => t(`shortage.status.${r.status}`) },
        cell: ({ row }) => (
          <Badge tone={statusTone[row.original.status]} dot>
            {t(`shortage.status.${row.original.status}`)}
          </Badge>
        )
      },
      {
        id: 'impact',
        accessorFn: (r) => (r.delaysProject ? 2 : r.delayedTasks.length ? 1 : 0),
        header: t('shortage.col.impact'),
        meta: {
          label: t('shortage.col.impact'),
          exportValue: (r) =>
            [
              ...r.delayedTasks.map((x) => t('shortage.impact.task', { code: x.code, n: f.number(x.lateDays) })),
              ...(r.delaysProject ? [t('shortage.impact.project')] : []),
              ...(r.late && !r.delayedTasks.length && !r.delaysProject ? [t('shortage.impact.late')] : [])
            ].join('; ') || t('shortage.impact.none')
        },
        cell: ({ row }) => {
          const r = row.original;
          if (!r.delayedTasks.length && !r.delaysProject)
            return r.late ? (
              <Badge tone="warning">{t('shortage.impact.late')}</Badge>
            ) : (
              <span className="text-xs text-fg-subtle">{t('shortage.impact.none')}</span>
            );
          return (
            <ul className="space-y-0.5 text-xs">
              {r.delayedTasks.map((x) => (
                <li key={x.id} className="text-danger">
                  <Link
                    to="/technical/tasks"
                    search={{ task: x.code }}
                    onClick={(e) => e.stopPropagation()}
                    className="hover:underline"
                  >
                    {t('shortage.impact.task', { code: x.code, n: f.number(x.lateDays) })}
                  </Link>
                  <span className="block text-[11px] text-fg-subtle">{f.l(x.title)}</span>
                </li>
              ))}
              {r.delaysProject && <li className="font-medium text-danger">{t('shortage.impact.project')}</li>}
            </ul>
          );
        }
      }
    ],
    [k, t, f, codeOf, supplierById, showStock]
  );

  const chips: FilterChip[] = [
    ...(search.project
      ? [{ key: 'project', label: t('shortage.col.project'), value: codeOf(search.project) || search.project }]
      : []),
    ...(search.status
      ? [{ key: 'status', label: t('shortage.col.status'), value: t(`shortage.status.${search.status}`) }]
      : []),
    ...(search.supplier
      ? [
          {
            key: 'supplier',
            label: t('shortage.col.supplier'),
            value: f.l(supplierById(search.supplier)?.name) || search.supplier
          }
        ]
      : [])
  ];
  const shown = openId ? all.find((r) => r.id === openId) : undefined;
  const delayed = rows.filter((r) => r.delayedTasks.length > 0 || r.delaysProject);

  return (
    <div className={page}>
      <PageHeader title={t('shortage.title')} description={t('shortage.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('shortage.tiles.lines'),
            value: f.number(rows.length),
            sub: t('shortage.tiles.units', { n: f.number(rows.reduce((s, r) => s + r.shortage, 0)) })
          },
          {
            label: t('shortage.tiles.noPo'),
            value: f.number(rows.filter((r) => !r.poId).length)
          },
          {
            label: t('shortage.tiles.late'),
            value: f.number(rows.filter((r) => r.late).length),
            to: '/procurement/shortages?status=late'
          },
          {
            label: t('shortage.tiles.delaying'),
            value: f.number(delayed.length),
            sub: t('shortage.tiles.projects', { n: f.number(new Set(delayed.map((r) => r.projectId)).size) })
          }
        ]}
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-fg-subtle">
          {t('shortage.col.project')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.project ?? ''}
            onChange={(e) => update({ project: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {projectIds.map((id) => (
              <option key={id} value={id}>
                {codeOf(id)}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('shortage.col.status')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.status ?? ''}
            onChange={(e) => update({ status: (e.target.value || undefined) as ShortageStatusFilter | undefined })}
          >
            <option value="">{t('shortage.openOnly')}</option>
            {shortageStatusFilters.map((s) => (
              <option key={s} value={s}>
                {t(`shortage.status.${s}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('shortage.col.supplier')}
          <Select
            className="mt-1 h-8 w-48 text-xs"
            value={search.supplier ?? ''}
            onChange={(e) => update({ supplier: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {suppliers.map((id) => (
              <option key={id} value={id}>
                {f.l(supplierById(id)?.name)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof typeof search)} onClear={clear} />
      {!showStock && <p className="text-xs text-fg-subtle">{t('shortage.stockHidden')}</p>}

      <DataTable<ShortageRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={retry}
        pinned={['project']}
        initialSorting={[{ id: 'impact', desc: true }]}
        exportName="material-shortage"
        exportTitle={t('shortage.title')}
        canExport={can('procurement', 'export') || can('projects', 'export')}
        searchPlaceholder={t('shortage.search')}
        onRowClick={(r) => setOpen(r.id)}
        emptyState={
          <EmptyState icon={PackageSearchIcon} title={t('shortage.emptyTitle')} description={t('shortage.emptyBody')} />
        }
      />
      {shown ? (
        <RecordDetails
          open={!isLoading}
          onClose={() => setOpen(null)}
          title={`${shown.mrCode} · ${f.l(shown.item)}`}
          subtitle={
            <Badge tone={statusTone[shown.status]} dot>
              {t(`shortage.status.${shown.status}`)}
            </Badge>
          }
          fields={[
            { label: t('shortage.col.project'), value: codeOf(shown.projectId) },
            { label: t('shortage.col.request'), value: shown.mrCode },
            { label: t('shortage.col.item'), value: `${f.l(shown.item)} · ${shown.model}` },
            { label: t('shortage.col.required'), value: f.number(shown.required) },
            ...(showStock ? [{ label: t('shortage.col.fromStock'), value: f.number(shown.fromStock) }] : []),
            { label: t('shortage.col.shortage'), value: f.number(shown.shortage) },
            { label: t('proc.del.received'), value: f.number(shown.received) },
            { label: t('shortage.col.pr'), value: shown.prCode ?? '—' },
            { label: t('shortage.col.po'), value: shown.poCode ?? '—' },
            {
              label: t('shortage.col.supplier'),
              value: shown.supplierId ? f.l(supplierById(shown.supplierId)?.name) : '—'
            },
            { label: t('shortage.col.eta'), value: shown.eta ? f.date(shown.eta) : '—' },
            { label: t('shortage.col.planned'), value: f.date(shown.plannedDate) },
            {
              label: t('shortage.col.impact'),
              full: true,
              value:
                [
                  ...shown.delayedTasks.map((x) =>
                    t('shortage.impact.task', { code: x.code, n: f.number(x.lateDays) })
                  ),
                  ...(shown.delaysProject ? [t('shortage.impact.project')] : []),
                  ...(shown.late && !shown.delayedTasks.length && !shown.delaysProject
                    ? [t('shortage.impact.late')]
                    : [])
                ].join(' · ') || t('shortage.impact.none')
            }
          ]}
          links={[
            { label: `${t('shortage.col.project')} ${codeOf(shown.projectId)}`, to: `/projects/${shown.projectId}` },
            {
              label: `${t('shortage.col.request')} ${shown.mrCode}`,
              to: `/technical/material-requests?open=${shown.mrId}`
            },
            ...(shown.prId
              ? [
                  {
                    label: `${t('shortage.col.pr')} ${shown.prCode ?? ''}`,
                    to: `/procurement/requests?open=${shown.prId}`
                  }
                ]
              : []),
            ...(shown.poId
              ? [
                  {
                    label: `${t('shortage.col.po')} ${shown.poCode ?? ''}`,
                    to: `/procurement/orders?open=${shown.poId}`
                  }
                ]
              : []),
            ...(shown.supplierId
              ? [
                  {
                    label: f.l(supplierById(shown.supplierId)?.name),
                    to: `/procurement/suppliers?open=${shown.supplierId}`
                  }
                ]
              : []),
            ...shown.delayedTasks.map((x) => ({ label: x.code, to: `/technical/tasks?open=${x.id}` }))
          ]}
        />
      ) : (
        <MissingRecord open={openId !== null && !isLoading} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
