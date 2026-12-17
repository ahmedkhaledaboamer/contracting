import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { HardHatIcon, PencilIcon, PlusIcon } from 'lucide-react';
import type { Subcontractor, SubcontractorStatus, SubcontractView } from '../../../types/contracting';
import { systems } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useSupplierById, useSupplierList } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { alertTone, dayText, subcontractorSchema, subcontractorTone, tradeText } from '../api';
import { businessToday } from '../calendar';
import { contractingRepository } from '../repository';
import { documentAlert, subcontractorAlert, type DocumentAlert } from '../subcontract';

const byId = (r: Subcontractor) => r.id;
const byCode = (r: Subcontractor) => [r.code];
/** A business day at noon, so the date column shows the same day in any time zone. */
const noon = (day: string) => `${day}T12:00:00`;
const STATUSES: SubcontractorStatus[] = ['active', 'inactive'];
const NONE: never[] = [];

interface Props {
  /** Undefined while loading: a record named in the address is looked for once they are in. */
  rows: Subcontractor[] | undefined;
  agreements: SubcontractView[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Contracting › Subcontractors › Subcontractors: the register of subcontracting firms, with a badge on any whose
 * trade licence or insurance runs out within 30 days (or has run out: nothing new is signed with it then).
 */
export function SubcontractorsTab({ rows, agreements, isLoading, isError, onRetry }: Props) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const suppliers = useSupplierList();
  const supplierById = useSupplierById();
  const recordLinks = useRecordLinks();
  const kit = useColumnKit<Subcontractor>();
  const create = useCommand(contractingRepository.createSubcontractor);
  const update = useCommand(contractingRepository.updateSubcontractor);
  const { record: v, open, close } = useOpenRecord(rows, byId, { param: 'sub', keys: byCode });
  const [editing, setEditing] = useState<Subcontractor | 'new' | null>(null);
  const today = businessToday();
  const may = (operation: string) => mayCall(role, 'contracting', operation, false);
  const alertLabel = (a: DocumentAlert | undefined) => t(`contracting.sub.alerts.${a ?? 'ok'}`);
  const statusLabel = (s: SubcontractorStatus) => t(`contracting.sub.statuses.${s}`);
  const supplierText = (id: string | undefined) => {
    if (!id) return t('contracting.sub.noSupplier');
    const s = supplierById(id);
    return s ? `${s.code} · ${f.l(s.name)}` : id;
  };

  const columns = useMemo<ColumnDef<Subcontractor>[]>(
    () => [
      kit.code(t('contracting.sub.code'), (r) => r.code),
      kit.text(
        'name',
        t('contracting.sub.name'),
        (r) => f.l(r.name),
        true,
        (r) => `${r.name.en} ${r.name.ar} ${r.licenceNo}`
      ),
      kit.systems(t('contracting.sub.trades'), (r) => r.trades),
      kit.text('contact', t('contracting.sub.contactPerson'), (r) => r.contactPerson),
      kit.phone('phone', t('contracting.sub.phone'), (r) => r.phone),
      {
        id: 'papers',
        accessorFn: (r) => subcontractorAlert(r, today) ?? 'ok',
        filterFn: 'equalsString',
        header: t('contracting.sub.papers'),
        meta: {
          label: t('contracting.sub.papers'),
          exportValue: (r) => alertLabel(subcontractorAlert(r, today))
        },
        cell: ({ row }) => {
          const alert = subcontractorAlert(row.original, today);
          return alert ? (
            <StatusBadge status={alert} tone={alertTone[alert]} label={alertLabel(alert)} />
          ) : (
            <span className="text-fg-subtle">{alertLabel(undefined)}</span>
          );
        }
      },
      kit.date('licenceExpiry', t('contracting.sub.licenceExpiry'), (r) => noon(r.licenceExpiry)),
      kit.date('insuranceExpiry', t('contracting.sub.insuranceExpiry'), (r) => noon(r.insuranceExpiry)),
      kit.number('rating', t('contracting.sub.rating'), (r) => r.rating),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('contracting.sub.status'),
        meta: { label: t('contracting.sub.status'), exportValue: (r) => statusLabel(r.status) },
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.status}
            tone={subcontractorTone[row.original.status]}
            label={statusLabel(row.original.status)}
          />
        )
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f, today]
  );

  /** A subcontractor is paid through a supplier account in AED that is in use. */
  const supplierOptions = suppliers
    .filter((s) => s.status === 'active' && (s.currency ?? 'AED') === 'AED')
    .map((s) => ({ value: s.id, label: `${s.code} · ${f.l(s.name)}` }));
  const signed = v ? agreements.filter((a) => a.subcontractorId === v.id && a.status === 'active') : [];
  const alert = v ? subcontractorAlert(v, today) : undefined;
  const papers = (day: string) => {
    const alert = documentAlert(day, today);
    return (
      <span className="flex flex-wrap items-center gap-2">
        {dayText(f, day)}
        {alert && <StatusBadge status={alert} tone={alertTone[alert]} label={alertLabel(alert)} />}
      </span>
    );
  };
  const current = editing === 'new' ? null : editing;
  const done = (message: string) => ({
    onSuccess: (s: Subcontractor) => {
      toast.success(message);
      setEditing(null);
      open(s);
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });

  return (
    <>
      <DataTable<Subcontractor>
        data={rows ?? NONE}
        columns={columns}
        getRowId={byId}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        onRowClick={open}
        exportName="subcontractors"
        exportTitle={t('contracting.sub.title')}
        filters={[
          {
            columnId: 'papers',
            label: t('contracting.sub.papers'),
            options: (['ok', 'expiring', 'expired'] as const).map((a) => ({
              value: a,
              label: alertLabel(a === 'ok' ? undefined : a)
            }))
          },
          {
            columnId: 'status',
            label: t('contracting.sub.status'),
            options: STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))
          }
        ]}
        toolbar={
          may('createSubcontractor') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setEditing('new')}>
              {t('contracting.sub.new')}
            </Button>
          )
        }
        emptyState={<EmptyState icon={HardHatIcon} title={t('contracting.sub.empty')} />}
      />

      <RecordDetails
        open={v !== null}
        onClose={close}
        size="lg"
        title={v ? `${v.code} · ${f.l(v.name)}` : ''}
        subtitle={
          v && (
            <span className="flex flex-wrap gap-2">
              <StatusBadge status={v.status} tone={subcontractorTone[v.status]} label={statusLabel(v.status)} />
              {alert && <StatusBadge status={alert} tone={alertTone[alert]} label={alertLabel(alert)} />}
            </span>
          )
        }
        fields={
          v
            ? [
                { label: t('contracting.sub.trades'), value: tradeText(f, v.trades), full: true },
                { label: t('contracting.sub.contactPerson'), value: v.contactPerson },
                { label: t('contracting.sub.phone'), value: <span dir="ltr">{v.phone}</span> },
                { label: t('contracting.sub.email'), value: v.email || '—' },
                { label: t('contracting.sub.licenceNo'), value: v.licenceNo },
                { label: t('contracting.sub.licenceExpiry'), value: papers(v.licenceExpiry) },
                { label: t('contracting.sub.insuranceExpiry'), value: papers(v.insuranceExpiry) },
                { label: t('contracting.sub.rating'), value: t('contracting.sub.ratingValue', { n: v.rating }) },
                { label: t('contracting.sub.supplier'), value: supplierText(v.supplierId) },
                {
                  label: t('contracting.sub.tiles.signed'),
                  value: t('contracting.sub.signedValue', {
                    n: f.number(signed.length),
                    amount: f.money(signed.reduce((sum, a) => sum + a.value, 0))
                  })
                }
              ]
            : []
        }
        links={
          v
            ? recordLinks([
                {
                  nav: 'suppliers',
                  label: supplierText(v.supplierId),
                  to: v.supplierId && `/procurement/suppliers?open=${encodeURIComponent(v.supplierId)}`
                }
              ])
            : []
        }
        actions={
          v &&
          may('updateSubcontractor') && (
            <Button size="sm" variant="secondary" icon={<PencilIcon />} onClick={() => setEditing(v)}>
              {t('contracting.sub.edit')}
            </Button>
          )
        }
      />

      <FormDialog
        key={editing === 'new' ? 'sub-new' : current ? `sub-${current.id}` : 'sub-closed'}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? `${t('contracting.sub.editTitle')} · ${current.code}` : t('contracting.sub.new')}
        submitLabel={t('common.save')}
        size="lg"
        busy={create.isPending || update.isPending}
        serverError={current ? update.error : create.error}
        schema={subcontractorSchema}
        initial={
          current
            ? {
                nameEn: current.name.en,
                nameAr: current.name.ar,
                trades: current.trades,
                contactPerson: current.contactPerson,
                phone: current.phone,
                email: current.email,
                licenceNo: current.licenceNo,
                licenceExpiry: current.licenceExpiry,
                insuranceExpiry: current.insuranceExpiry,
                rating: String(current.rating),
                status: current.status,
                supplierId: current.supplierId ?? ''
              }
            : { rating: '3', status: 'active' }
        }
        fields={[
          { name: 'nameEn', label: t('contracting.sub.nameEn'), required: true },
          { name: 'nameAr', label: t('contracting.sub.nameAr'), required: true },
          {
            name: 'trades',
            label: t('contracting.sub.trades'),
            type: 'multiselect',
            required: true,
            full: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { name: 'contactPerson', label: t('contracting.sub.contactPerson'), required: true },
          { name: 'phone', label: t('contracting.sub.phone'), required: true },
          { name: 'email', label: t('contracting.sub.email') },
          { name: 'licenceNo', label: t('contracting.sub.licenceNo'), required: true },
          { name: 'licenceExpiry', label: t('contracting.sub.licenceExpiry'), type: 'date', required: true },
          { name: 'insuranceExpiry', label: t('contracting.sub.insuranceExpiry'), type: 'date', required: true },
          {
            name: 'rating',
            label: t('contracting.sub.rating'),
            type: 'select',
            required: true,
            options: [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: t('contracting.sub.ratingValue', { n }) }))
          },
          {
            name: 'status',
            label: t('contracting.sub.status'),
            type: 'select',
            required: true,
            options: STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))
          },
          {
            name: 'supplierId',
            label: t('contracting.sub.supplier'),
            type: 'select',
            full: true,
            hint: t('contracting.sub.supplierHint'),
            options: supplierOptions
          }
        ]}
        onSubmit={(values) =>
          current
            ? update.mutate({ id: current.id, ...values }, done(t('contracting.sub.saved')))
            : create.mutate(values, done(t('contracting.sub.saved')))
        }
      />
    </>
  );
}
