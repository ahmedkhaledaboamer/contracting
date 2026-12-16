import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PencilIcon, PlusIcon, ReceiptTextIcon } from 'lucide-react';
import type {
  SubcontractCertificateStatus,
  SubcontractCertificateView,
  Subcontractor,
  SubcontractView
} from '../../../types/contracting';
import { subcontractCertificateStatuses } from '../../../types/contracting';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog, type FormField } from '../../../components/ui/FormDialog';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useEmployeeById, useProjectById, useSupplierById } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { round2 } from '../../../utils/money';
import { dayText, reasonSchema, spcCreateSchema, spcEditSchema, spcTone } from '../api';
import { businessToday } from '../calendar';
import { contractingRepository } from '../repository';
import { FigureList, HistoryList } from './Sections';

const byId = (r: SubcontractCertificateView) => r.id;
const byCode = (r: SubcontractCertificateView) => [r.code];
const NONE: never[] = [];
const noon = (day: string) => `${day}T12:00:00`;
/** A bill that no longer stands: the certificate may be billed again. */
const deadBill = (c: SubcontractCertificateView) => !c.bill || c.bill.status === 'void';
const mayBill = (c: SubcontractCertificateView) => c.status === 'approved' || (c.status === 'billed' && deadBill(c));

interface Props {
  /** Undefined while loading: a record named in the address is looked for once they are in. */
  rows: SubcontractCertificateView[] | undefined;
  agreements: SubcontractView[];
  subcontractors: Subcontractor[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Contracting › Subcontractors › Certificates: what is owed to a subcontractor for the work done to date on a signed
 * agreement. The project team prepares it; someone who did not prepare or change it approves it (the Technical
 * Manager, or the GM / CEO); Accounts enters the subcontractor's bill for it in Accounts Payable.
 */
export function SubcontractCertificatesTab({ rows, agreements, subcontractors, isLoading, isError, onRetry }: Props) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const projectById = useProjectById();
  const supplierById = useSupplierById();
  const employeeById = useEmployeeById();
  const recordLinks = useRecordLinks();
  const kit = useColumnKit<SubcontractCertificateView>();
  const create = useCommand(contractingRepository.createSubcontractCertificate);
  const update = useCommand(contractingRepository.updateSubcontractCertificate);
  const approve = useCommand(contractingRepository.approveSubcontractCertificate);
  const reject = useCommand(contractingRepository.rejectSubcontractCertificate);
  const bill = useCommand(contractingRepository.billSubcontractCertificate);
  const { record: v, open, close } = useOpenRecord(rows, byId, { param: 'certificate', keys: byCode });
  const list = rows ?? NONE;
  const [editing, setEditing] = useState<SubcontractCertificateView | 'new' | null>(null);
  const [dialog, setDialog] = useState<'approve' | 'reject' | 'bill' | null>(null);
  const today = businessToday();
  const may = (operation: string) => mayCall(role, 'contracting', operation, false);
  const agreementById = useMemo(() => new Map(agreements.map((a) => [a.id, a])), [agreements]);
  const subcontractorById = useMemo(() => new Map(subcontractors.map((s) => [s.id, s])), [subcontractors]);
  const firmOf = (c: SubcontractCertificateView) =>
    subcontractorById.get(agreementById.get(c.agreementId)?.subcontractorId ?? '');
  const firmName = (c: SubcontractCertificateView) => {
    const s = firmOf(c);
    return s ? f.l(s.name) : '—';
  };
  const projectId = (c: SubcontractCertificateView) => agreementById.get(c.agreementId)?.projectId ?? '';
  const projectText = (id: string) => {
    const p = projectById(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id || '—';
  };
  const statusLabel = (s: SubcontractCertificateStatus) => t(`contracting.spc.statuses.${s}`);
  const said = (message: string, done?: () => void) => ({
    onSuccess: () => {
      toast.success(message);
      done?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const closeDialog = () => setDialog(null);
  const money = (n: number) => f.money(n, { decimals: 2 });

  const columns = useMemo<ColumnDef<SubcontractCertificateView>[]>(
    () => [
      kit.code(t('contracting.spc.code'), (r) => r.code),
      kit.label(
        'subcontractor',
        t('contracting.sct.subcontractor'),
        (r) => agreementById.get(r.agreementId)?.subcontractorId ?? '',
        firmName
      ),
      kit.code(t('contracting.spc.agreement'), (r) => agreementById.get(r.agreementId)?.code ?? '—', 'agreement'),
      kit.label('project', t('contracting.sct.project'), projectId, (r) => projectText(projectId(r))),
      kit.number('number', t('contracting.spc.number'), (r) => r.number),
      kit.date('periodEnd', t('contracting.spc.periodEnd'), (r) => noon(r.periodEnd)),
      kit.money('thisAmount', t('contracting.spc.thisAmount'), (r) => r.figures.thisAmount),
      kit.money('net', t('contracting.spc.net'), (r) => r.figures.net),
      kit.money('total', t('contracting.spc.total'), (r) => r.figures.total),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('contracting.spc.status'),
        meta: { label: t('contracting.spc.status'), exportValue: (r) => statusLabel(r.status) },
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.status}
            tone={spcTone[row.original.status]}
            label={statusLabel(row.original.status)}
          />
        )
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f, projectById, agreementById, subcontractorById]
  );

  const subcontractorOptions = useMemo(
    () =>
      [...new Set(list.map((r) => agreementById.get(r.agreementId)?.subcontractorId ?? ''))]
        .filter(Boolean)
        .map((id) => ({ value: id, label: f.l(subcontractorById.get(id)?.name) || id })),
    [list, agreementById, subcontractorById, f]
  );
  const projectOptions = useMemo(
    () => [...new Set(list.map(projectId))].filter(Boolean).map((id) => ({ value: id, label: projectText(id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, agreementById, projectById, f]
  );

  /** Certificates are raised on signed agreements, one awaiting approval at a time. */
  const agreementOptions = agreements
    .filter((a) => a.status === 'active')
    .map((a) => {
      const busy = list.some((c) => c.agreementId === a.id && c.status === 'draft');
      const name = `${a.code} · ${f.l(subcontractorById.get(a.subcontractorId)?.name)} · ${projectById(a.projectId)?.code ?? ''}`;
      return {
        value: a.id,
        label: busy ? `${name} (${t('contracting.spc.agreementBusy')})` : name,
        disabled: busy
      };
    });

  const current = editing === 'new' ? null : editing;
  const agreement = v ? agreementById.get(v.agreementId) : undefined;
  const firm = v ? firmOf(v) : undefined;
  const supplier = firm?.supplierId ? supplierById(firm.supplierId) : undefined;
  const ownReason = v?.makers.includes(user.id) ? t('contracting.spc.ownDecision') : undefined;
  const pct = (n: number) => f.percent(n, 2);
  const figures = v?.figures;
  const editAgreement = current ? agreementById.get(current.agreementId) : undefined;

  /** The fields both certificate forms share: the work done to date and this period's back-charges. */
  const workFields: FormField[] = [
    { name: 'periodEnd', label: t('contracting.spc.periodEnd'), type: 'date', required: true },
    {
      name: 'basis',
      label: t('contracting.spc.basis'),
      type: 'select',
      required: true,
      options: [
        { value: 'percent', label: t('contracting.spc.basisPercent') },
        { value: 'amount', label: t('contracting.spc.basisAmount') }
      ]
    },
    {
      name: 'cumulativePercent',
      label: t('contracting.spc.cumulativePercent'),
      type: 'percent',
      required: true,
      showWhen: (values) => values.basis !== 'amount'
    },
    {
      name: 'cumulativeAmount',
      label: t('contracting.spc.cumulativeAmount'),
      type: 'amount',
      required: true,
      showWhen: (values) => values.basis === 'amount'
    },
    { name: 'backCharges', label: t('contracting.spc.backCharges'), type: 'amount' },
    {
      name: 'backChargeNote',
      label: t('contracting.spc.backChargeNote'),
      full: true,
      showWhen: (values) => Number(values.backCharges) > 0
    }
  ];

  return (
    <>
      <DataTable<SubcontractCertificateView>
        data={list}
        columns={columns}
        getRowId={byId}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        onRowClick={open}
        exportName="subcontractor-certificates"
        exportTitle={t('contracting.sub.tabs.certificates')}
        initialHidden={['agreement']}
        filters={[
          {
            columnId: 'status',
            label: t('contracting.spc.status'),
            options: subcontractCertificateStatuses.map((s) => ({ value: s, label: statusLabel(s) }))
          },
          { columnId: 'subcontractor', label: t('contracting.sct.subcontractor'), options: subcontractorOptions },
          { columnId: 'project', label: t('contracting.sct.project'), options: projectOptions }
        ]}
        toolbar={
          may('createSubcontractCertificate') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setEditing('new')}>
              {t('contracting.spc.new')}
            </Button>
          )
        }
        emptyState={<EmptyState icon={ReceiptTextIcon} title={t('contracting.spc.empty')} />}
      />

      <RecordDetails
        open={v !== null}
        onClose={close}
        size="lg"
        title={v ? `${v.code} · ${t('contracting.spc.numberN', { n: v.number })}` : ''}
        subtitle={v && <StatusBadge status={v.status} tone={spcTone[v.status]} label={statusLabel(v.status)} />}
        fields={
          v
            ? [
                { label: t('contracting.sct.subcontractor'), value: firmName(v) },
                { label: t('contracting.spc.agreement'), value: agreement?.code ?? '—' },
                { label: t('contracting.sct.project'), value: projectText(projectId(v)) },
                { label: t('contracting.spc.periodEnd'), value: dayText(f, v.periodEnd) },
                ...(v.backChargeNote
                  ? [{ label: t('contracting.spc.backChargeNote'), value: v.backChargeNote, full: true }]
                  : []),
                ...(v.approvedBy
                  ? [
                      {
                        label: t('contracting.spc.approvedBy'),
                        value: `${f.l(employeeById(v.approvedBy)?.name) || v.approvedBy} · ${v.approvedAt ? f.date(v.approvedAt) : ''}`
                      }
                    ]
                  : []),
                ...(v.bill
                  ? [
                      {
                        label: t('contracting.spc.bill'),
                        value: t('contracting.spc.billValue', {
                          code: v.bill.code,
                          status: t(`status.${v.bill.status}`),
                          paid: money(v.bill.paid)
                        })
                      }
                    ]
                  : []),
                ...(v.rejectionReason
                  ? [{ label: t('contracting.spc.rejectReason'), value: v.rejectionReason, full: true }]
                  : [])
              ]
            : []
        }
        links={
          v
            ? recordLinks([
                {
                  nav: 'subcontractors',
                  label: agreement?.code,
                  to: agreement && `/contracting/subcontractors?agreement=${encodeURIComponent(agreement.id)}`
                },
                {
                  nav: 'projects',
                  label: projectText(projectId(v)),
                  to: projectId(v) && `/projects/${encodeURIComponent(projectId(v))}`
                },
                {
                  nav: 'payables',
                  label: v.bill?.code,
                  to: v.billId && `/finance/payables?open=${encodeURIComponent(v.billId)}`
                }
              ])
            : []
        }
        actions={
          v && (
            <>
              {v.status === 'draft' && may('updateSubcontractCertificate') && (
                <Button size="sm" variant="ghost" icon={<PencilIcon />} onClick={() => setEditing(v)}>
                  {t('contracting.spc.edit')}
                </Button>
              )}
              {v.status === 'draft' && may('rejectSubcontractCertificate') && (
                <Button size="sm" variant="secondary" disabledReason={ownReason} onClick={() => setDialog('reject')}>
                  {t('contracting.spc.reject')}
                </Button>
              )}
              {v.status === 'draft' && may('approveSubcontractCertificate') && (
                <Button
                  size="sm"
                  variant="primary"
                  disabledReason={ownReason ?? (v.figures.net > 0 ? undefined : t('contracting.spc.err.nothingDue'))}
                  onClick={() => setDialog('approve')}
                >
                  {t('contracting.spc.approve')}
                </Button>
              )}
              {mayBill(v) && may('billSubcontractCertificate') && (
                <Button
                  size="sm"
                  variant="primary"
                  disabledReason={firm?.supplierId ? undefined : t('contracting.spc.err.noSupplier')}
                  onClick={() => setDialog('bill')}
                >
                  {t('contracting.spc.billAction')}
                </Button>
              )}
            </>
          )
        }
      >
        {v && figures && (
          <div className="space-y-4">
            <FigureList
              title={t('contracting.spc.figures.title')}
              rows={[
                { label: t('contracting.spc.figures.agreementValue'), value: v.agreementValue },
                {
                  label: t('contracting.spc.figures.cumulative', { p: pct(figures.percentComplete) }),
                  value: figures.cumulativeAmount
                },
                { label: t('contracting.spc.figures.previous'), value: -figures.previousAmount },
                { label: t('contracting.spc.figures.thisAmount'), value: figures.thisAmount, strong: true },
                {
                  label: t('contracting.spc.figures.retention', { p: pct(v.retentionPercent) }),
                  value: -figures.retentionThis
                },
                {
                  label: t('contracting.spc.figures.advance', { p: pct(v.advancePercent) }),
                  value: -figures.advanceThis
                },
                { label: t('contracting.spc.figures.backCharges'), value: -figures.backCharges },
                { label: t('contracting.spc.figures.net'), value: figures.net, strong: true },
                { label: t('contracting.spc.figures.vat', { p: pct(v.vatRate) }), value: figures.vat },
                { label: t('contracting.spc.figures.total'), value: figures.total, strong: true },
                { label: t('contracting.spc.figures.retentionHeld'), value: figures.retentionCumulative }
              ]}
            />
            <HistoryList
              title={t('contracting.spc.history.title')}
              events={v.history}
              label={(action) => t(`contracting.spc.history.${action}`)}
            />
          </div>
        )}
      </RecordDetails>

      <FormDialog
        key={editing === 'new' ? 'spc-new' : current ? `spc-${current.id}` : 'spc-closed'}
        open={editing === 'new'}
        onClose={() => setEditing(null)}
        title={t('contracting.spc.new')}
        description={t('contracting.spc.newHint')}
        submitLabel={t('contracting.spc.create')}
        busy={create.isPending}
        serverError={create.error}
        schema={spcCreateSchema}
        initial={{ periodEnd: today, basis: 'percent', backCharges: '0' }}
        fields={[
          {
            name: 'agreementId',
            label: t('contracting.spc.agreement'),
            type: 'select',
            required: true,
            full: true,
            options: agreementOptions
          },
          ...workFields
        ]}
        onSubmit={(values) =>
          create.mutate(values, {
            onSuccess: (c) => {
              toast.success(t('common.created'));
              setEditing(null);
              open(c);
            },
            onError: (error: Error) => toast.error(errorText(t, error))
          })
        }
      />
      <FormDialog
        key={current ? `spc-edit-${current.id}` : 'spc-edit-closed'}
        open={current !== null}
        onClose={() => setEditing(null)}
        title={current ? `${t('contracting.spc.editTitle')} · ${current.code}` : ''}
        description={
          editAgreement &&
          t('contracting.spc.context', {
            value: money(editAgreement.value),
            certified: money(editAgreement.certified),
            percent: pct(editAgreement.value > 0 ? (editAgreement.certified / editAgreement.value) * 100 : 0),
            retention: pct(editAgreement.retentionPercent),
            advance: pct(editAgreement.advancePercent)
          })
        }
        submitLabel={t('common.save')}
        busy={update.isPending}
        serverError={update.error}
        schema={spcEditSchema}
        initial={
          current
            ? {
                periodEnd: current.periodEnd,
                basis: 'amount',
                cumulativeAmount: String(current.cumulativeAmount),
                cumulativePercent: String(round2(current.figures.percentComplete)),
                backCharges: String(current.backCharges),
                backChargeNote: current.backChargeNote ?? ''
              }
            : undefined
        }
        fields={workFields}
        onSubmit={(values) =>
          current &&
          update.mutate(
            { id: current.id, ...values },
            said(t('common.updated'), () => setEditing(null))
          )
        }
      />
      <ConfirmDialog
        open={dialog === 'approve' && v !== null}
        onClose={closeDialog}
        tone="primary"
        title={`${t('contracting.spc.approve')} · ${v?.code ?? ''}`}
        description={t('contracting.spc.approveConfirm', { code: v?.code ?? '', total: money(figures?.total ?? 0) })}
        confirmLabel={t('contracting.spc.approve')}
        onConfirm={() => {
          if (v) approve.mutate({ id: v.id }, said(t('contracting.spc.approved')));
        }}
      />
      <FormDialog
        key={dialog === 'reject' ? `spc-reject-${v?.id}` : 'spc-reject-closed'}
        open={dialog === 'reject' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.spc.reject')} · ${v?.code ?? ''}`}
        description={t('contracting.spc.rejectHint')}
        submitLabel={t('contracting.spc.reject')}
        submitTone="danger"
        busy={reject.isPending}
        serverError={reject.error}
        schema={reasonSchema}
        fields={[
          { name: 'reason', label: t('contracting.spc.rejectReason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(values) =>
          v && reject.mutate({ id: v.id, reason: values.reason }, said(t('contracting.spc.rejected'), closeDialog))
        }
      />
      <ConfirmDialog
        open={dialog === 'bill' && v !== null}
        onClose={closeDialog}
        tone="primary"
        title={`${t('contracting.spc.billAction')} · ${v?.code ?? ''}`}
        description={t('contracting.spc.billConfirm', {
          total: money(figures?.total ?? 0),
          supplier: supplier ? `${supplier.code} · ${f.l(supplier.name)}` : (firm?.supplierId ?? '')
        })}
        confirmLabel={t('contracting.spc.billAction')}
        onConfirm={() => {
          if (v) bill.mutate({ id: v.id }, said(t('contracting.spc.billed')));
        }}
      />
    </>
  );
}
