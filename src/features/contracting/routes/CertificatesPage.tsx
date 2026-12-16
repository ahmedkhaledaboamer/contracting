import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileCheck2Icon, PlusIcon, PrinterIcon } from 'lucide-react';
import type { IpcView } from '../../../types/contracting';
import { ipcStatuses } from '../../../types/contracting';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useProjectById, useProjectList } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { dayText, ipcCertifySchema, ipcCreateSchema, ipcRejectSchema, ipcTone, periodText, useIpcs } from '../api';
import { businessToday, monthEnd } from '../calendar';
import { CertificateBody } from '../components/CertificateBody';
import { usePrintCertificate } from '../components/usePrintCertificate';
import { contractingRepository } from '../repository';

const ipcId = (c: IpcView) => c.id;
const DONE = ['certified', 'invoiced'];
/** Certified and not all on a live invoice: never invoiced, or a rejected or voided invoice gave its amount back. */
const mayInvoice = (c: IpcView) => DONE.includes(c.status) && c.uninvoiced >= 0.01;

/**
 * Contracting › Payment certificates: the monthly interim payment certificates (IPCs) to the client. The project
 * team measures the BOQ and submits; the consultant's decision is recorded by someone else; Accounts invoices.
 */
export function CertificatesPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const ipcs = useIpcs();
  const projects = useProjectList();
  const projectById = useProjectById();
  const recordLinks = useRecordLinks();
  const print = usePrintCertificate();
  const kit = useColumnKit<IpcView>();
  const create = useCommand(contractingRepository.createIpc);
  const update = useCommand(contractingRepository.updateIpc);
  const submit = useCommand(contractingRepository.submitIpc);
  const certify = useCommand(contractingRepository.certifyIpc);
  const reject = useCommand(contractingRepository.rejectIpc);
  const reopen = useCommand(contractingRepository.reopenIpc);
  const invoice = useCommand(contractingRepository.invoiceIpc);
  const { record: viewing, open, close } = useOpenRecord(ipcs.data, ipcId);
  const [adding, setAdding] = useState(false);
  const [dialog, setDialog] = useState<'certify' | 'reject' | 'invoice' | null>(null);
  const may = (operation: string) => mayCall(role, 'contracting', operation, false);
  const today = businessToday();
  const rows = useMemo(() => ipcs.data ?? [], [ipcs.data]);
  const projectText = (id: string) => {
    const p = projectById(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id;
  };
  const said = (message: string, done?: () => void) => ({
    onSuccess: () => {
      toast.success(message);
      done?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const closeDialog = () => setDialog(null);
  const statusLabel = (s: string) => t(`contracting.status.${s}`);

  const tiles = useMemo(() => {
    const month = today.slice(0, 7);
    const sum = (list: IpcView[], get: (c: IpcView) => number) => list.reduce((s, c) => s + get(c), 0);
    const certified = rows.filter((c) => DONE.includes(c.status) && c.certifiedOn?.startsWith(month));
    const submitted = rows.filter((c) => c.status === 'submitted');
    const toInvoice = rows.filter(mayInvoice);
    // Retention held to date: what the latest certified certificate of each project holds.
    const latest = new Map<string, IpcView>();
    rows
      .filter((c) => DONE.includes(c.status))
      .forEach((c) => {
        const seen = latest.get(c.projectId);
        if (!seen || c.number > seen.number) latest.set(c.projectId, c);
      });
    return [
      {
        label: t('contracting.ipc.tiles.certifiedMonth'),
        value: f.money(sum(certified, (c) => c.certifiedNet ?? 0)),
        sub: t('contracting.ipc.tiles.count', { n: f.number(certified.length) })
      },
      {
        label: t('contracting.ipc.tiles.withConsultant'),
        value: f.money(sum(submitted, (c) => c.figures.due)),
        sub: t('contracting.ipc.tiles.count', { n: f.number(submitted.length) })
      },
      {
        label: t('contracting.ipc.tiles.toInvoice'),
        value: f.money(sum(toInvoice, (c) => c.certifiedNet ?? 0)),
        sub: t('contracting.ipc.tiles.count', { n: f.number(toInvoice.length) })
      },
      {
        label: t('contracting.ipc.tiles.retention'),
        value: f.money(sum([...latest.values()], (c) => c.figures.retentionCumulative)),
        sub: t('contracting.ipc.tiles.projects', { n: f.number(latest.size) })
      }
    ];
  }, [rows, today, t, f]);

  const columns = useMemo<ColumnDef<IpcView>[]>(
    () => [
      kit.code(t('contracting.ipc.code'), (r) => r.code),
      kit.label(
        'project',
        t('contracting.ipc.project'),
        (r) => r.projectId,
        (r) => projectText(r.projectId)
      ),
      kit.number('number', t('contracting.ipc.number'), (r) => r.number),
      kit.text('period', t('contracting.ipc.period'), (r) => periodText(f, r)),
      kit.money('grossThis', t('contracting.ipc.grossThis'), (r) => r.figures.grossThis),
      kit.money('due', t('contracting.ipc.due'), (r) => r.figures.due),
      kit.text('certified', t('contracting.ipc.certified'), (r) =>
        r.certifiedNet === undefined ? '—' : f.money(r.certifiedNet)
      ),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('contracting.ipc.status'),
        meta: { label: t('contracting.ipc.status'), exportValue: (r) => statusLabel(r.status) },
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.status}
            tone={ipcTone[row.original.status]}
            label={statusLabel(row.original.status)}
          />
        )
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f, projectById]
  );

  const projectOptions = useMemo(
    () => [...new Set(rows.map((r) => r.projectId))].map((id) => ({ value: id, label: projectText(id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, projectById, f]
  );
  /** Projects a certificate may be opened on: those with a BOQ that are not finished, and no open certificate. */
  const newOptions = projects
    .filter((p) => p.boqItems.length > 0 && p.status !== 'completed')
    .filter((p) => role !== 'projectManager' || p.pmId === user.id)
    .map((p) => {
      const busy = rows.some((c) => c.projectId === p.id && (c.status === 'draft' || c.status === 'submitted'));
      return {
        value: p.id,
        label: busy ? `${p.code} · ${f.l(p.title)} (${t('contracting.ipc.hasOpen')})` : `${p.code} · ${f.l(p.title)}`,
        disabled: busy
      };
    });

  const v = viewing;
  const maker = Boolean(v?.makers.includes(user.id));
  const ownReason = maker ? t('contracting.ipc.ownDecision') : undefined;

  return (
    <div className={page}>
      <PageHeader
        title={t('contracting.ipc.title')}
        description={t('contracting.ipc.subtitle')}
        actions={
          may('createIpc') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setAdding(true)}>
              {t('contracting.ipc.new')}
            </Button>
          )
        }
      />
      <StatTiles tiles={tiles} isLoading={ipcs.isLoading} />
      <DataTable<IpcView>
        data={rows}
        columns={columns}
        getRowId={ipcId}
        isLoading={ipcs.isLoading}
        isError={ipcs.isError}
        onRetry={() => void ipcs.refetch()}
        onRowClick={open}
        exportName="payment-certificates"
        exportTitle={t('contracting.ipc.title')}
        filters={[
          {
            columnId: 'status',
            label: t('contracting.ipc.status'),
            options: ipcStatuses.map((s) => ({ value: s, label: statusLabel(s) }))
          },
          { columnId: 'project', label: t('contracting.ipc.project'), options: projectOptions }
        ]}
        emptyState={<EmptyState icon={FileCheck2Icon} title={t('contracting.ipc.empty')} />}
      />

      <RecordDetails
        open={v !== null}
        onClose={close}
        size="xl"
        title={v ? `${v.code} · ${t('contracting.ipc.numberN', { n: v.number })}` : ''}
        subtitle={v && <StatusBadge status={v.status} tone={ipcTone[v.status]} label={statusLabel(v.status)} />}
        fields={
          v
            ? [
                { label: t('contracting.ipc.project'), value: projectText(v.projectId) },
                { label: t('contracting.ipc.period'), value: periodText(f, v) },
                { label: t('contracting.ipc.advanceAmount'), value: f.money(v.advanceAmount) },
                {
                  label: t('contracting.ipc.terms'),
                  value: t('contracting.ipc.termsValue', {
                    retention: f.percent(v.retentionPercent, 2),
                    recovery: f.percent(v.advanceRecoveryPercent, 2)
                  })
                },
                ...(v.consultantReference
                  ? [
                      {
                        label: t('contracting.ipc.certifiedNet'),
                        value: t('contracting.ipc.certifiedValue', {
                          amount: f.money(v.certifiedNet ?? 0),
                          reference: v.consultantReference,
                          date: dayText(f, v.certifiedOn)
                        })
                      }
                    ]
                  : []),
                ...v.invoices.map((i) => ({
                  label: t('contracting.ipc.invoice'),
                  value: `${i.code} · ${t(`status.${i.status}`)} · ${f.money(i.total)}`
                })),
                ...(v.invoices.length > 0 && v.uninvoiced >= 0.01
                  ? [{ label: t('contracting.ipc.uninvoiced'), value: f.money(v.uninvoiced) }]
                  : []),
                ...(v.rejectionReason
                  ? [{ label: t('contracting.ipc.rejectReason'), value: v.rejectionReason, full: true }]
                  : [])
              ]
            : []
        }
        links={
          v
            ? recordLinks([
                {
                  nav: 'projects',
                  label: projectText(v.projectId),
                  to: `/projects/${encodeURIComponent(v.projectId)}`
                },
                ...v.invoices.map((i) => ({
                  nav: 'invoices',
                  label: i.code,
                  to: `/finance/invoices?open=${encodeURIComponent(i.id)}`
                }))
              ])
            : []
        }
        actions={
          v && (
            <>
              <Button size="sm" variant="ghost" icon={<PrinterIcon />} onClick={() => print(v)}>
                {t('contracting.ipc.print.action')}
              </Button>
              {v.status === 'submitted' && may('rejectIpc') && (
                <Button size="sm" variant="secondary" disabledReason={ownReason} onClick={() => setDialog('reject')}>
                  {t('contracting.ipc.reject')}
                </Button>
              )}
              {v.status === 'submitted' && may('certifyIpc') && (
                <Button size="sm" variant="primary" disabledReason={ownReason} onClick={() => setDialog('certify')}>
                  {t('contracting.ipc.certify')}
                </Button>
              )}
              {v.status === 'rejected' && may('reopenIpc') && (
                <Button
                  size="sm"
                  variant="primary"
                  loading={reopen.isPending}
                  onClick={() => reopen.mutate({ id: v.id }, said(t('contracting.ipc.reopened')))}
                >
                  {t('contracting.ipc.reopen')}
                </Button>
              )}
              {mayInvoice(v) && may('invoiceIpc') && (
                <Button size="sm" variant="primary" onClick={() => setDialog('invoice')}>
                  {t('contracting.ipc.invoiceAction')}
                </Button>
              )}
            </>
          )
        }
      >
        {v && (
          <CertificateBody
            ipc={v}
            editable={v.status === 'draft' && may('updateIpc')}
            saving={update.isPending}
            submitting={submit.isPending}
            onSave={(input) => update.mutate(input, said(t('common.updated')))}
            onSubmit={() => submit.mutate({ id: v.id }, said(t('contracting.ipc.submitted')))}
          />
        )}
      </RecordDetails>

      <FormDialog
        key={adding ? 'new-open' : 'new-closed'}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('contracting.ipc.new')}
        description={t('contracting.ipc.newHint')}
        submitLabel={t('contracting.ipc.create')}
        busy={create.isPending}
        serverError={create.error}
        schema={ipcCreateSchema}
        initial={{ periodTo: monthEnd(today) }}
        fields={[
          {
            name: 'projectId',
            label: t('contracting.ipc.project'),
            type: 'select',
            required: true,
            full: true,
            options: newOptions
          },
          {
            name: 'periodFrom',
            label: t('contracting.ipc.periodFrom'),
            type: 'date',
            hint: t('contracting.ipc.periodFromHint')
          },
          { name: 'periodTo', label: t('contracting.ipc.periodTo'), type: 'date', required: true }
        ]}
        onSubmit={(values) =>
          create.mutate(
            { projectId: values.projectId, periodTo: values.periodTo, periodFrom: values.periodFrom || undefined },
            {
              onSuccess: (ipc) => {
                toast.success(t('common.created'));
                setAdding(false);
                open(ipc);
              },
              onError: (error: Error) => toast.error(errorText(t, error))
            }
          )
        }
      />
      <FormDialog
        key={dialog === 'certify' ? `certify-${v?.id}` : 'certify-closed'}
        open={dialog === 'certify' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.ipc.certify')} · ${v?.code ?? ''}`}
        description={t('contracting.ipc.certifyHint', { amount: f.money(v?.figures.due ?? 0, { decimals: 2 }) })}
        submitLabel={t('contracting.ipc.certify')}
        busy={certify.isPending}
        serverError={certify.error}
        schema={ipcCertifySchema}
        initial={{ certifiedOn: today, certifiedNet: String(v?.figures.due ?? '') }}
        fields={[
          { name: 'consultantReference', label: t('contracting.ipc.consultantReference'), required: true },
          { name: 'certifiedOn', label: t('contracting.ipc.certifiedOn'), type: 'date', required: true },
          { name: 'certifiedNet', label: t('contracting.ipc.certifiedNet'), type: 'amount', required: true }
        ]}
        onSubmit={(values) =>
          v && certify.mutate({ id: v.id, ...values }, said(t('contracting.ipc.certifiedDone'), closeDialog))
        }
      />
      <FormDialog
        key={dialog === 'reject' ? `reject-${v?.id}` : 'reject-closed'}
        open={dialog === 'reject' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.ipc.reject')} · ${v?.code ?? ''}`}
        description={t('contracting.ipc.rejectHint')}
        submitLabel={t('contracting.ipc.reject')}
        submitTone="danger"
        busy={reject.isPending}
        serverError={reject.error}
        schema={ipcRejectSchema}
        fields={[
          { name: 'reason', label: t('contracting.ipc.rejectReason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(values) =>
          v && reject.mutate({ id: v.id, reason: values.reason }, said(t('contracting.ipc.returned'), closeDialog))
        }
      />
      <ConfirmDialog
        open={dialog === 'invoice' && v !== null}
        onClose={closeDialog}
        tone="primary"
        title={`${t('contracting.ipc.invoiceAction')} · ${v?.code ?? ''}`}
        description={t('contracting.ipc.invoiceConfirm', { amount: f.money(v?.uninvoiced ?? 0, { decimals: 2 }) })}
        confirmLabel={t('contracting.ipc.invoiceAction')}
        onConfirm={() => {
          if (v) invoice.mutate({ id: v.id }, said(t('contracting.ipc.invoiced')));
        }}
      />
    </div>
  );
}
