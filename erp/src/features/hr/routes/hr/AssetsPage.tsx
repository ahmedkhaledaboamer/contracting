import { useState, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { PencilLineIcon, BanIcon, Undo2Icon, PlusIcon, BoxesIcon } from 'lucide-react';
import type { CompanyAsset } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useAssets } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useEmployeeById, useEmployeeList } from '../../../../hooks/useLookups';
import { assetAssignSchema, assetSchema, reasonSchema } from '../../schemas';
import { errorText } from '../../../../lib/api/errorText';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useHrWrite, byId, byCode, employeeLink } from './shared';

export function AssetsPage() {
  const employeeById = useEmployeeById();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<CompanyAsset>();
  const { data, isLoading, isError, refetch } = useAssets();
  const assign = useCommand(hrRepository.assignAsset);
  const giveBack = useCommand(hrRepository.returnAsset, (id: string) => ({ id }));
  const [assigning, setAssigning] = useState<CompanyAsset | null>(null);
  /** The asset form: a new asset, or the one being edited. */
  const [editingAsset, setEditingAsset] = useState<{ asset?: CompanyAsset } | null>(null);
  const [retiring, setRetiring] = useState<CompanyAsset | null>(null);
  const addAsset = useCommand(hrRepository.addAsset);
  const updateAsset = useCommand(hrRepository.updateAsset);
  const retire = useCommand(hrRepository.retireAsset);
  const saveAsset = editingAsset?.asset ? updateAsset : addAsset;
  const rows = data ?? [];
  const canEdit = useHrWrite()('assignAsset');
  const canRegister = useHrWrite()('addAsset');
  const assetKinds = ['laptop', 'phone', 'vehicle', 'tool', 'other'] as const;
  const late = rows.filter((a) => a.returnDue && a.returnDue < new Date().toISOString()).length;
  const { record: viewing, open, close } = useOpenRecord(data, byId, { keys: byCode });
  const holderName = (id?: string) => (id ? f.l(employeeById(id)?.name) || id : undefined);

  const columns = useMemo<ColumnDef<CompanyAsset>[]>(
    () => [
      k.code(t('hr.asset.code'), (r) => r.code),
      k.text('name', t('hr.asset.name'), (r) => r.name, true),
      k.label(
        'kind',
        t('hr.asset.kind'),
        (r) => r.kind,
        (r) => t(`hr.asset.${r.kind}`)
      ),
      k.code(t('hr.asset.serial'), (r) => r.serial, 'serial'),
      k.text('holder', t('hr.asset.holder'), (r) => (r.employeeId ? f.l(employeeById(r.employeeId)?.name) : '—')),
      k.date('due', t('hr.asset.due'), (r) => r.returnDue),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) =>
        r.status === 'retired' ? (
          <span className="text-xs text-fg-subtle" title={r.retirement?.reason}>
            {r.retirement?.reason}
          </span>
        ) : (
          <div className="flex justify-end gap-1">
            <Button
              size="xs"
              variant="ghost"
              icon={<PencilLineIcon />}
              disabledReason={canRegister ? undefined : t('hr.onlyHrManager')}
              onClick={() => setEditingAsset({ asset: r })}
            >
              {t('hr.asset.edit')}
            </Button>
            {r.status === 'available' && (
              <Button
                size="xs"
                variant="ghost"
                icon={<BanIcon />}
                disabledReason={canRegister ? undefined : t('hr.onlyHrManager')}
                onClick={() => setRetiring(r)}
              >
                {t('hr.asset.retire')}
              </Button>
            )}
            {assetAction(r)}
          </div>
        )
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, canRegister, employeeById]
  );

  function assetAction(r: CompanyAsset) {
    if (r.kind === 'vehicle')
      return (
        <Link to="/hr/fleet" className="text-xs text-accent hover:underline">
          {t('hrFleet.title')}
        </Link>
      );
    return r.status === 'assigned' ? (
      <Button
        size="xs"
        icon={<Undo2Icon className="rtl:-scale-x-100" />}
        disabledReason={canEdit ? undefined : t('hr.onlyHrManager')}
        loading={giveBack.pendingInputs.includes(r.id)}
        onClick={() =>
          giveBack.mutate(r.id, {
            onSuccess: () => toast.success(t('hr.asset.returned')),
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      >
        {t('hr.asset.return')}
      </Button>
    ) : (
      <Button size="xs" disabledReason={canEdit ? undefined : t('hr.onlyHrManager')} onClick={() => setAssigning(r)}>
        {t('hr.asset.assign')}
      </Button>
    );
  }

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.asset.title')}
        description={t('hr.asset.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            disabledReason={canRegister ? undefined : t('hr.onlyHrManager')}
            onClick={() => setEditingAsset({})}
          >
            {t('hr.asset.add')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('common.total'), value: f.number(rows.length) },
          { label: t('status.assigned'), value: f.number(rows.filter((a) => a.status === 'assigned').length) },
          { label: t('status.available'), value: f.number(rows.filter((a) => a.status === 'available').length) },
          { label: t('hr.asset.late'), value: f.number(late) }
        ]}
      />

      <DataTable<CompanyAsset>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="companyAssets"
        exportName="company-assets"
        exportTitle={t('hr.asset.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.asset.search')}
        onRowClick={open}
        filters={[
          {
            columnId: 'kind',
            label: t('hr.asset.kind'),
            options: assetKinds.map((v) => ({ value: v, label: t(`hr.asset.${v}`) }))
          },
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['assigned', 'available', 'retired'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={BoxesIcon} title={t('hr.asset.emptyTitle')} />}
      />

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${viewing.code} · ${viewing.name}` : ''}
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hr.asset.kind'), value: t(`hr.asset.${viewing.kind}`) },
                { label: t('hr.asset.serial'), value: viewing.serial },
                { label: t('hr.asset.holder'), value: holderName(viewing.employeeId) },
                {
                  label: t('hr.details.assignedOn'),
                  value: viewing.assignedAt ? f.date(viewing.assignedAt) : undefined
                },
                { label: t('hr.asset.due'), value: viewing.returnDue ? f.date(viewing.returnDue) : undefined },
                {
                  label: t('hr.asset.purchaseDate'),
                  value: viewing.purchaseDate ? f.date(viewing.purchaseDate) : undefined
                },
                ...(viewing.retirement
                  ? [
                      {
                        label: t('status.retired'),
                        value: `${t('hr.details.byOn', {
                          name: holderName(viewing.retirement.by),
                          date: f.date(viewing.retirement.at)
                        })} · ${viewing.retirement.reason}`,
                        full: true
                      }
                    ]
                  : []),
                { label: t('hr.asset.notes'), value: viewing.notes, full: true }
              ]
            : []
        }
        links={viewing?.employeeId ? [employeeLink(viewing.employeeId, holderName(viewing.employeeId) ?? '')] : []}
        actions={
          viewing &&
          viewing.status !== 'retired' && (
            <>
              {viewing.status === 'available' && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<BanIcon />}
                  disabledReason={canRegister ? undefined : t('hr.onlyHrManager')}
                  onClick={() => {
                    setRetiring(viewing);
                    close();
                  }}
                >
                  {t('hr.asset.retire')}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={<PencilLineIcon />}
                disabledReason={canRegister ? undefined : t('hr.onlyHrManager')}
                onClick={() => {
                  setEditingAsset({ asset: viewing });
                  close();
                }}
              >
                {t('hr.asset.edit')}
              </Button>
              {viewing.status === 'assigned' ? (
                assetAction(viewing)
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabledReason={canEdit ? undefined : t('hr.onlyHrManager')}
                  onClick={() => {
                    setAssigning(viewing);
                    close();
                  }}
                >
                  {t('hr.asset.assign')}
                </Button>
              )}
            </>
          )
        }
      />

      <FormDialog
        key={assigning?.id ?? 'assigning-none'}
        schema={assetAssignSchema}
        serverError={assign.error}
        open={assigning !== null}
        onClose={() => setAssigning(null)}
        title={t('hr.asset.assign')}
        description={assigning?.name}
        submitLabel={t('hr.asset.assign')}
        busy={assign.isPending}
        fields={[
          {
            name: 'employeeId',
            label: t('hr.col.employee'),
            type: 'select',
            required: true,
            full: true,
            options: employees.map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          { name: 'returnDue', label: t('hr.asset.returnDue'), type: 'date', full: true }
        ]}
        onSubmit={(v) =>
          assigning &&
          assign.mutate(
            {
              id: assigning.id,
              employeeId: v.employeeId,
              returnDue: v.returnDue ? new Date(v.returnDue).toISOString() : undefined
            },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setAssigning(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={editingAsset ? (editingAsset.asset?.id ?? 'new') : 'closed'}
        schema={assetSchema}
        serverError={saveAsset.error}
        open={editingAsset !== null}
        onClose={() => setEditingAsset(null)}
        title={editingAsset?.asset ? t('hr.asset.editTitle') : t('hr.asset.addTitle')}
        description={editingAsset?.asset?.code}
        submitLabel={editingAsset?.asset ? t('common.save') : t('common.add')}
        busy={saveAsset.isPending}
        initial={
          editingAsset?.asset
            ? {
                kind: editingAsset.asset.kind,
                name: editingAsset.asset.name,
                serial: editingAsset.asset.serial,
                purchaseDate: editingAsset.asset.purchaseDate?.slice(0, 10) ?? '',
                notes: editingAsset.asset.notes ?? ''
              }
            : undefined
        }
        fields={[
          {
            name: 'kind',
            label: t('hr.asset.kind'),
            type: 'select',
            required: true,
            options: assetKinds.map((v) => ({ value: v, label: t(`hr.asset.${v}`) }))
          },
          { name: 'serial', label: t('hr.asset.serial'), required: true },
          { name: 'name', label: t('hr.asset.name'), required: true, full: true },
          { name: 'purchaseDate', label: t('hr.asset.purchaseDate'), type: 'date' },
          { name: 'notes', label: t('hr.asset.notes'), type: 'textarea' }
        ]}
        onSubmit={(v) => {
          const input = { ...v, purchaseDate: v.purchaseDate || undefined, notes: v.notes || undefined };
          const options = {
            onSuccess: () => {
              toast.success(t('hr.asset.saved'));
              setEditingAsset(null);
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (editingAsset?.asset) updateAsset.mutate({ id: editingAsset.asset.id, ...input }, options);
          else addAsset.mutate(input, options);
        }}
      />
      <FormDialog
        key={retiring?.id ?? 'retiring-none'}
        schema={reasonSchema}
        serverError={retire.error}
        open={retiring !== null}
        onClose={() => setRetiring(null)}
        title={t('hr.asset.retireTitle')}
        description={retiring ? `${retiring.code} · ${retiring.name}` : undefined}
        submitLabel={t('hr.asset.retire')}
        submitTone="danger"
        busy={retire.isPending}
        fields={[
          {
            name: 'reason',
            label: t('hr.asset.retireReason'),
            type: 'textarea',
            required: true,
            hint: t('hr.asset.retireHint')
          }
        ]}
        onSubmit={(v) =>
          retiring &&
          retire.mutate(
            { id: retiring.id, reason: v.reason },
            {
              onSuccess: () => {
                toast.success(t('hr.asset.retired'));
                setRetiring(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
