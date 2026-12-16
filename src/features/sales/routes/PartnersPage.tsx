import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { BanIcon, CheckIcon, HandshakeIcon, PencilLineIcon, PlusIcon } from 'lucide-react';
import type { Partner } from '../../../types/records';
import { cities, cityById } from '../../../config/cities';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog, type FormField } from '../../../components/ui/FormDialog';
import { systemById, systems } from '../../../config/systems';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useCreatePartner, usePartners, useSetPartnerStatus, useUpdatePartner } from '../recordsApi';
import { errorText } from '../../../lib/api/errorText';
import { partnerSchema } from '../schemas';

const partnerId = (p: Partner) => p.id;
const partnerKeys = (p: Partner) => [p.code];

export function PartnersPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<Partner>();
  const { data, isLoading, isError, refetch } = usePartners();
  const create = useCreatePartner();
  const setStatus = useSetPartnerStatus();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);
  const update = useUpdatePartner();
  const canEdit = can('sales', 'edit');
  const details = useOpenRecord(data, partnerId, { keys: partnerKeys });
  const employeeById = useEmployeeById();
  const canCreate = can('sales', 'create');
  const noAccess = t('common.noPermission');
  const typeLabel = (v: string) => t(`partners.type.${v}`);
  const specialtyField: FormField = {
    name: 'specialty',
    label: t('partners.col.specialty'),
    type: 'multiselect',
    required: true,
    full: true,
    hint: t('crmForms.partner.specialtyHint'),
    options: systems.map((sys) => ({ value: sys.id, label: f.l(sys.label) }))
  };

  const columns = useMemo<ColumnDef<Partner>[]>(
    () => [
      k.code(t('partners.col.code'), (r) => r.code),
      k.text('name', t('partners.col.name'), (r) => f.l(r.name), true),
      k.label(
        'type',
        t('partners.col.type'),
        (r) => r.type,
        (r) => t(`partners.type.${r.type}`)
      ),
      k.text('contact', t('partners.col.contact'), (r) => f.l(r.contact)),
      k.phone('phone', t('partners.col.phone'), (r) => r.phone),
      k.label(
        'city',
        t('partners.col.city'),
        (r) => r.cityId,
        (r) => f.l(cityById[r.cityId].name)
      ),
      k.systems(t('partners.col.specialty'), (r) => r.specialty),
      k.number('rating', t('partners.col.rating'), (r) => r.rating),
      k.number('projects', t('partners.col.projects'), (r) => r.activeProjects),
      k.status('status', t('partners.col.status'), (r) => r.status),
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          disabledReason={canEdit ? undefined : noAccess}
          onClick={() => setEditing(r)}
        >
          {t('crmForms.partner.edit')}
        </Button>
      ))
    ],

    [k, f, t, canEdit, noAccess]
  );

  const change = (ids: string[], status: Partner['status'], clear: () => void) =>
    setStatus.mutate(
      { ids, status },
      {
        onSuccess: () => {
          toast.success(t('common.updated'));
          clear();
        },
        onError: () => toast.error(t('common.errorTitle'))
      }
    );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('partners.title')}
        description={t('partners.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={canCreate ? undefined : noAccess}
          >
            {t('partners.new')}
          </Button>
        }
      />

      <DataTable<Partner>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="partners"
        exportName="contractors-consultants"
        exportTitle={t('partners.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('partners.search')}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'type',
            label: t('partners.col.type'),
            options: ['contractor', 'consultant'].map((v) => ({ value: v, label: typeLabel(v) }))
          },
          {
            columnId: 'status',
            label: t('partners.col.status'),
            options: ['active', 'inactive'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        bulkActions={(selected, clear) => (
          <>
            <Button
              size="xs"
              icon={<CheckIcon />}
              disabledReason={can('sales', 'edit') ? undefined : noAccess}
              onClick={() =>
                change(
                  selected.map((p) => p.id),
                  'active',
                  clear
                )
              }
            >
              {t('partners.activate')}
            </Button>
            <Button
              size="xs"
              icon={<BanIcon />}
              disabledReason={can('sales', 'edit') ? undefined : noAccess}
              onClick={() =>
                change(
                  selected.map((p) => p.id),
                  'inactive',
                  clear
                )
              }
            >
              {t('partners.deactivate')}
            </Button>
          </>
        )}
        emptyState={
          <EmptyState icon={HandshakeIcon} title={t('partners.emptyTitle')} description={t('partners.emptyBody')} />
        }
      />

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.name)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('partners.col.type'), value: typeLabel(details.record.type) },
            { label: t('partners.col.contact'), value: f.l(details.record.contact) },
            { label: t('partners.col.phone'), value: <span dir="ltr">{details.record.phone}</span> },
            { label: t('partners.col.city'), value: f.l(cityById[details.record.cityId]?.name) },
            { label: t('partners.col.rating'), value: f.number(details.record.rating) },
            { label: t('partners.col.projects'), value: f.number(details.record.activeProjects) },
            { label: t('recSales.owner'), value: f.l(employeeById(details.record.ownerId)?.name) },
            {
              label: t('partners.col.specialty'),
              value: details.record.specialty.map((sys) => f.l(systemById[sys].label)).join(', '),
              full: true
            }
          ]}
          actions={
            <>
              <Button
                size="sm"
                icon={details.record.status === 'active' ? <BanIcon /> : <CheckIcon />}
                disabledReason={canEdit ? undefined : noAccess}
                onClick={() =>
                  details.record &&
                  change(
                    [details.record.id],
                    details.record.status === 'active' ? 'inactive' : 'active',
                    () => undefined
                  )
                }
              >
                {details.record.status === 'active' ? t('partners.deactivate') : t('partners.activate')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<PencilLineIcon />}
                disabledReason={canEdit ? undefined : noAccess}
                onClick={() => setEditing(details.record)}
              >
                {t('crmForms.partner.edit')}
              </Button>
            </>
          }
        />
      )}

      <FormDialog
        key={`edit-${editing?.id ?? 'none'}`}
        schema={partnerSchema}
        serverError={update.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.partner.editTitle')}
        description={editing?.code}
        submitLabel={t('common.save')}
        busy={update.isPending}
        initial={{
          name: editing ? f.l(editing.name) : '',
          type: editing?.type ?? '',
          cityId: editing?.cityId ?? '',
          contact: editing ? f.l(editing.contact) : '',
          phone: editing?.phone ?? '',
          specialty: editing?.specialty ?? []
        }}
        fields={[
          { name: 'name', label: t('partners.col.name'), required: true, full: true },
          {
            name: 'type',
            label: t('partners.col.type'),
            type: 'select',
            required: true,
            options: ['contractor', 'consultant'].map((v) => ({ value: v, label: typeLabel(v) }))
          },
          {
            name: 'cityId',
            label: t('partners.col.city'),
            type: 'select',
            required: true,
            options: cities.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          { name: 'contact', label: t('partners.col.contact'), required: true },
          { name: 'phone', label: t('partners.col.phone'), required: true },
          specialtyField
        ]}
        onSubmit={(v) =>
          editing &&
          update.mutate(
            { id: editing.id, ...v },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        schema={partnerSchema}
        serverError={create.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('partners.new')}
        submitLabel={t('common.add')}
        busy={create.isPending}
        fields={[
          { name: 'name', label: t('partners.col.name'), required: true, full: true },
          {
            name: 'type',
            label: t('partners.col.type'),
            type: 'select',
            required: true,
            options: ['contractor', 'consultant'].map((v) => ({ value: v, label: typeLabel(v) }))
          },
          {
            name: 'cityId',
            label: t('partners.col.city'),
            type: 'select',
            required: true,
            options: cities.map((c) => ({ value: c.id, label: f.l(c.name) }))
          },
          { name: 'contact', label: t('partners.col.contact'), required: true },
          { name: 'phone', label: t('partners.col.phone'), required: true },
          specialtyField
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              name: { en: v.name, ar: v.name },
              type: v.type,
              cityId: v.cityId,
              contact: { en: v.contact, ar: v.contact },
              phone: v.phone,
              specialty: v.specialty,
              ownerId: user.id
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
