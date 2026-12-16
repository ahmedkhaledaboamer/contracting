import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { Building2Icon, PlusIcon, UserCogIcon } from 'lucide-react';
import type { Client } from '../../../types/domain';
import { useAppDispatch } from '../../../store';
import { openDialog } from '../../../store/uiSlice';
import { cities, cityById } from '../../../config/cities';

import { systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Avatar } from '../../../components/ui/Avatar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useReassignClients } from '../../sales/recordsApi';
import { useClients } from '../api';
import { useEmployeeById, useSalesEngineerList } from '../../../hooks/useLookups';
import { reassignSchema } from '../schemas';
import { clientSearchText } from '../../../lib/search';

export function ClientsPage() {
  const employeeById = useEmployeeById();
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { can, ownDataOnly, role } = usePermission();
  const inScope = useDataScope();
  const reassign = useReassignClients();
  const [reassigning, setReassigning] = useState<{ ids: string[]; clear: () => void } | null>(null);
  const { data, isLoading, isError, refetch } = useClients();

  const rows = useMemo(
    () => (data ?? []).filter((c) => inScope({ clientId: c.id, ownerId: c.ownerId })),
    [data, inScope]
  );

  const columns = useMemo<ColumnDef<Client>[]>(
    () => [
      {
        id: 'name',
        size: 280,
        accessorFn: (r) => `${f.l(r.name)} ${r.code}`,
        header: t('clients.col.client'),
        meta: { label: t('clients.col.client'), exportValue: (r) => f.l(r.name), searchValue: clientSearchText },
        cell: ({ row }) => (
          <div className="flex min-w-[220px] items-center gap-2.5">
            <Avatar name={f.l(row.original.name)} seed={row.original.id} square size="md" />
            <div className="min-w-0">
              <p className="truncate font-medium text-fg">{f.l(row.original.name)}</p>
              <p className="font-mono text-[11px] text-fg-subtle">{row.original.code}</p>
            </div>
          </div>
        )
      },
      {
        id: 'phone',
        accessorFn: (r) => r.contacts[0]?.phone ?? '',
        header: t('common.phone'),
        meta: { label: t('common.phone') },
        cell: ({ getValue }) => (
          <span dir="ltr" className="whitespace-nowrap tabular-nums text-fg-muted">
            {getValue<string>()}
          </span>
        )
      },
      {
        id: 'type',
        accessorKey: 'type',
        filterFn: 'equalsString',
        header: t('clients.col.type'),
        meta: { label: t('clients.col.type'), exportValue: (r) => t(`clients.type.${r.type}`) },
        cell: ({ row }) => <span className="text-fg-muted">{t(`clients.type.${row.original.type}`)}</span>
      },
      {
        id: 'city',
        accessorFn: (r) => r.cityId,
        filterFn: 'equalsString',
        header: t('clients.col.city'),
        meta: { label: t('clients.col.city'), exportValue: (r) => f.l(cityById[r.cityId].name) },
        cell: ({ row }) => <span className="text-fg-muted">{f.l(cityById[row.original.cityId].name)}</span>
      },
      {
        id: 'owner',
        accessorFn: (r) => f.l(employeeById(r.ownerId)?.name),
        header: t('clients.col.owner'),
        meta: { label: t('clients.col.owner') },
        cell: ({ row }) => {
          const e = employeeById(row.original.ownerId);
          return (
            <span className="flex items-center gap-2">
              <Avatar name={f.l(e?.name)} seed={e?.id} size="xs" />
              <span className="text-fg-muted">{f.l(e?.name)}</span>
            </span>
          );
        }
      },
      {
        id: 'status',
        accessorKey: 'status',
        filterFn: 'equalsString',
        header: t('clients.col.status'),
        meta: { label: t('clients.col.status'), exportValue: (r) => t(`status.${r.status}`) },
        cell: ({ row }) => <StatusBadge status={row.original.status} />
      },
      {
        id: 'systems',
        enableSorting: false,
        accessorFn: (r) => r.systems.map((s) => f.l(systemById[s].label)).join(', '),
        header: t('clients.col.systems'),
        meta: { label: t('clients.col.systems') },
        cell: ({ row }) => (
          <div className="flex gap-1">
            {row.original.systems.slice(0, 4).map((s) => {
              const def = systemById[s];
              const Icon = def.icon;
              return (
                <span
                  key={s}
                  title={f.l(def.label)}
                  className="flex size-5 items-center justify-center rounded"
                  style={{ backgroundColor: `${def.color}1f`, color: def.color }}
                >
                  <Icon className="size-3" />
                </span>
              );
            })}
          </div>
        )
      },
      {
        id: 'ltv',
        accessorFn: (r) => r.lifetimeValue,
        header: t('clients.col.ltv'),
        meta: { label: t('clients.col.ltv'), align: 'end' },
        cell: ({ getValue }) => <span className="font-medium">{f.money(getValue<number>(), { compact: true })}</span>
      },
      {
        id: 'outstanding',
        accessorFn: (r) => r.outstanding,
        header: t('clients.col.outstanding'),
        meta: { label: t('clients.col.outstanding'), align: 'end' },
        cell: ({ getValue }) => {
          const v = getValue<number>();
          return <span className={v > 0 ? 'text-warning' : 'text-fg-subtle'}>{f.money(v, { compact: true })}</span>;
        }
      },
      {
        id: 'activity',
        accessorFn: (r) => new Date(r.lastActivity).getTime(),
        header: t('clients.col.activity'),
        meta: { label: t('clients.col.activity'), exportValue: (r) => r.lastActivity.slice(0, 10) },
        cell: ({ row }) => <span className="text-fg-subtle">{f.relative(row.original.lastActivity)}</span>
      }
    ],

    [f, t, employeeById]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('clients.title')}
        description={ownDataOnly ? t('clients.subtitleOwn') : t('clients.subtitle', { n: f.number(rows.length) })}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => dispatch(openDialog('newLead'))}
            disabledReason={!can('sales', 'create') ? t('common.noPermission') : undefined}
          >
            {t('clients.new')}
          </Button>
        }
      />

      <DataTable<Client>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['name']}
        importEntity="customers"
        exportName="clients"
        exportTitle={t('clients.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('clients.search')}
        onRowClick={(r) => navigate({ to: '/clients/$clientId', params: { clientId: r.id } })}
        filters={[
          {
            columnId: 'status',
            label: t('clients.col.status'),
            options: (['vip', 'active', 'prospect', 'inactive'] as const).map((s) => ({
              value: s,
              label: t(`status.${s}`)
            }))
          },
          {
            columnId: 'type',
            label: t('clients.col.type'),
            options: (['developer', 'hotel', 'company', 'individual'] as const).map((s) => ({
              value: s,
              label: t(`clients.type.${s}`)
            }))
          },
          {
            columnId: 'city',
            label: t('clients.col.city'),
            options: cities.map((c) => ({ value: c.id, label: f.l(c.name) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <Button
            size="xs"
            icon={<UserCogIcon />}
            disabledReason={role !== 'salesManager' ? t('leads.assignManagerOnly') : undefined}
            onClick={() => setReassigning({ ids: selected.map((c) => c.id), clear })}
          >
            {t('clients.reassign')}
          </Button>
        )}
        emptyState={
          <EmptyState icon={Building2Icon} title={t('clients.emptyTitle')} description={t('clients.emptyBody')} />
        }
      />

      <FormDialog
        schema={reassignSchema}
        serverError={reassign.error}
        open={reassigning !== null}
        onClose={() => setReassigning(null)}
        title={t('clients.reassign')}
        submitLabel={t('clients.reassign')}
        busy={reassign.isPending}
        fields={[
          {
            name: 'ownerId',
            label: t('clients.col.owner'),
            type: 'select',
            required: true,
            full: true,
            options: salesEngineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          }
        ]}
        onSubmit={({ ownerId }) =>
          reassigning &&
          reassign.mutate(
            { ids: reassigning.ids, ownerId },
            {
              onSuccess: () => {
                toast.success(t('clients.reassigned', { count: reassigning.ids.length }));
                reassigning.clear();
                setReassigning(null);
              },
              onError: () => toast.error(t('common.errorTitle'))
            }
          )
        }
      />
    </div>
  );
}
