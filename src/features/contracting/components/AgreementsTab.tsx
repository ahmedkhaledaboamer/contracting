import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FileSignatureIcon, PencilIcon, PlusIcon } from 'lucide-react';
import type {
  SubcontractCertificateView,
  Subcontractor,
  SubcontractStatus,
  SubcontractView
} from '../../../types/contracting';
import { subcontractStatuses } from '../../../types/contracting';
import { systems } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useProjectById, useProjectList } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { ColumnDef } from '../../../lib/table';
import { dayText, reasonSchema, spcTone, subcontractSchema, subcontractTone, tradeText } from '../api';
import { businessToday } from '../calendar';
import { contractingRepository } from '../repository';
import { DEFAULT_SUBCONTRACT_RETENTION, subcontractorAlert } from '../subcontract';
import { HistoryList } from './Sections';

const byId = (r: SubcontractView) => r.id;
const byCode = (r: SubcontractView) => [r.code];
const NONE: never[] = [];

interface Props {
  /** Undefined while loading: a record named in the address is looked for once they are in. */
  rows: SubcontractView[] | undefined;
  subcontractors: Subcontractor[];
  certificates: SubcontractCertificateView[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Contracting › Subcontractors › Agreements: what each subcontractor does on a project, for how much and on what
 * terms. A draft can be changed; once marked as signed its terms are fixed and certificates are raised on it, until it
 * is completed or terminated.
 */
export function AgreementsTab({ rows, subcontractors, certificates, isLoading, isError, onRetry }: Props) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const projects = useProjectList();
  const projectById = useProjectById();
  const recordLinks = useRecordLinks();
  const kit = useColumnKit<SubcontractView>();
  const create = useCommand(contractingRepository.createSubcontract);
  const update = useCommand(contractingRepository.updateSubcontract);
  const setStatus = useCommand(contractingRepository.setSubcontractStatus);
  const { record: v, open, close } = useOpenRecord(rows, byId, { param: 'agreement', keys: byCode });
  const list = rows ?? NONE;
  const [editing, setEditing] = useState<SubcontractView | 'new' | null>(null);
  const [dialog, setDialog] = useState<'sign' | 'complete' | 'terminate' | null>(null);
  const today = businessToday();
  const may = (operation: string) => mayCall(role, 'contracting', operation, false);
  const subcontractorById = useMemo(() => new Map(subcontractors.map((s) => [s.id, s])), [subcontractors]);
  const subName = (id: string) => {
    const s = subcontractorById.get(id);
    return s ? f.l(s.name) : id;
  };
  const projectText = (id: string) => {
    const p = projectById(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id;
  };
  const statusLabel = (s: SubcontractStatus) => t(`contracting.sct.statuses.${s}`);
  const share = (a: SubcontractView) => (a.value > 0 ? (a.certified / a.value) * 100 : 0);
  const said = (message: string, done?: () => void) => ({
    onSuccess: () => {
      toast.success(message);
      done?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const closeDialog = () => setDialog(null);

  const columns = useMemo<ColumnDef<SubcontractView>[]>(
    () => [
      kit.code(t('contracting.sct.code'), (r) => r.code),
      kit.label(
        'subcontractor',
        t('contracting.sct.subcontractor'),
        (r) => r.subcontractorId,
        (r) => subName(r.subcontractorId)
      ),
      kit.label(
        'project',
        t('contracting.sct.project'),
        (r) => r.projectId,
        (r) => projectText(r.projectId)
      ),
      kit.money('value', t('contracting.sct.value'), (r) => r.value),
      kit.money('certified', t('contracting.sct.certified'), (r) => r.certified),
      kit.progress('progress', t('contracting.sct.progress'), share),
      kit.money('retentionHeld', t('contracting.sct.retentionHeld'), (r) => r.retentionHeld),
      kit.text('dates', t('contracting.sct.period'), (r) => `${dayText(f, r.startDate)} – ${dayText(f, r.endDate)}`),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('contracting.sct.status'),
        meta: { label: t('contracting.sct.status'), exportValue: (r) => statusLabel(r.status) },
        cell: ({ row }) => (
          <StatusBadge
            status={row.original.status}
            tone={subcontractTone[row.original.status]}
            label={statusLabel(row.original.status)}
          />
        )
      }
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kit, t, f, projectById, subcontractorById]
  );

  const subcontractorOptions = useMemo(
    () => [...new Set(list.map((r) => r.subcontractorId))].map((id) => ({ value: id, label: subName(id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, subcontractorById, f]
  );
  const projectOptions = useMemo(
    () => [...new Set(list.map((r) => r.projectId))].map((id) => ({ value: id, label: projectText(id) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, projectById, f]
  );

  /** Agreements are made with active subcontractors, on running projects (a Project Manager: his own). */
  const formSubcontractors = subcontractors.map((s) => ({
    value: s.id,
    label:
      s.status === 'active'
        ? `${s.code} · ${f.l(s.name)}`
        : `${s.code} · ${f.l(s.name)} (${t('contracting.sct.inactive')})`,
    disabled: s.status !== 'active'
  }));
  const formProjects = projects
    .filter((p) => p.status !== 'completed')
    .filter((p) => role !== 'projectManager' || p.pmId === user.id)
    .map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }));
  const current = editing === 'new' ? null : editing;

  // What stops the agreement being signed or closed now, said on the button.
  const firm = v ? subcontractorById.get(v.subcontractorId) : undefined;
  const signBlock =
    firm && firm.status !== 'active'
      ? t('contracting.sct.err.inactive')
      : firm && subcontractorAlert(firm, today) === 'expired'
        ? t('contracting.sct.err.documents')
        : undefined;
  const own = v ? certificates.filter((c) => c.agreementId === v.id) : [];
  const closeBlock = own.some((c) => c.status === 'draft') ? t('contracting.sct.err.openCertificate') : undefined;

  return (
    <>
      <DataTable<SubcontractView>
        data={list}
        columns={columns}
        getRowId={byId}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        onRowClick={open}
        exportName="subcontract-agreements"
        exportTitle={t('contracting.sub.tabs.agreements')}
        filters={[
          {
            columnId: 'status',
            label: t('contracting.sct.status'),
            options: subcontractStatuses.map((s) => ({ value: s, label: statusLabel(s) }))
          },
          { columnId: 'subcontractor', label: t('contracting.sct.subcontractor'), options: subcontractorOptions },
          { columnId: 'project', label: t('contracting.sct.project'), options: projectOptions }
        ]}
        toolbar={
          may('createSubcontract') && (
            <Button size="sm" variant="primary" icon={<PlusIcon />} onClick={() => setEditing('new')}>
              {t('contracting.sct.new')}
            </Button>
          )
        }
        emptyState={<EmptyState icon={FileSignatureIcon} title={t('contracting.sct.empty')} />}
      />

      <RecordDetails
        open={v !== null}
        onClose={close}
        size="lg"
        title={v ? `${v.code} · ${subName(v.subcontractorId)}` : ''}
        subtitle={v && <StatusBadge status={v.status} tone={subcontractTone[v.status]} label={statusLabel(v.status)} />}
        fields={
          v
            ? [
                { label: t('contracting.sct.project'), value: projectText(v.projectId) },
                { label: t('contracting.sct.value'), value: f.money(v.value, { decimals: 2 }) },
                { label: t('contracting.sct.scope'), value: v.scope, full: true },
                { label: t('contracting.sct.trades'), value: tradeText(f, v.trades), full: true },
                {
                  label: t('contracting.sct.terms'),
                  value: t('contracting.sct.termsValue', {
                    retention: f.percent(v.retentionPercent, 2),
                    advance: f.percent(v.advancePercent, 2)
                  })
                },
                { label: t('contracting.sct.period'), value: `${dayText(f, v.startDate)} – ${dayText(f, v.endDate)}` },
                {
                  label: t('contracting.sct.certified'),
                  value: t('contracting.sct.certifiedValue', {
                    amount: f.money(v.certified),
                    percent: f.percent(share(v), 1)
                  })
                },
                { label: t('contracting.sct.retentionHeld'), value: f.money(v.retentionHeld) }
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
                {
                  nav: 'subcontractors',
                  label: subName(v.subcontractorId),
                  to: `/contracting/subcontractors?sub=${encodeURIComponent(v.subcontractorId)}`
                },
                ...own.map((c) => ({
                  nav: 'subcontractors',
                  label: (
                    <span className="flex items-center gap-2">
                      {c.code}
                      <StatusBadge
                        status={c.status}
                        tone={spcTone[c.status]}
                        label={t(`contracting.spc.statuses.${c.status}`)}
                      />
                    </span>
                  ),
                  to: `/contracting/subcontractors?certificate=${encodeURIComponent(c.id)}`
                }))
              ])
            : []
        }
        actions={
          v && (
            <>
              {v.status === 'draft' && may('updateSubcontract') && (
                <Button size="sm" variant="ghost" icon={<PencilIcon />} onClick={() => setEditing(v)}>
                  {t('contracting.sct.edit')}
                </Button>
              )}
              {v.status === 'active' && may('setSubcontractStatus') && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabledReason={closeBlock}
                    onClick={() => setDialog('terminate')}
                  >
                    {t('contracting.sct.terminate')}
                  </Button>
                  <Button size="sm" variant="primary" disabledReason={closeBlock} onClick={() => setDialog('complete')}>
                    {t('contracting.sct.complete')}
                  </Button>
                </>
              )}
              {v.status === 'draft' && may('setSubcontractStatus') && (
                <Button size="sm" variant="primary" disabledReason={signBlock} onClick={() => setDialog('sign')}>
                  {t('contracting.sct.sign')}
                </Button>
              )}
            </>
          )
        }
      >
        {v && (
          <HistoryList
            title={t('contracting.sct.history.title')}
            events={v.history}
            label={(action) => t(`contracting.sct.history.${action}`)}
          />
        )}
      </RecordDetails>

      <FormDialog
        key={editing === 'new' ? 'sct-new' : current ? `sct-${current.id}` : 'sct-closed'}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? `${t('contracting.sct.editTitle')} · ${current.code}` : t('contracting.sct.new')}
        description={current ? undefined : t('contracting.sct.newHint')}
        submitLabel={current ? t('common.save') : t('contracting.sct.create')}
        size="lg"
        busy={create.isPending || update.isPending}
        serverError={current ? update.error : create.error}
        schema={subcontractSchema}
        initial={
          current
            ? {
                subcontractorId: current.subcontractorId,
                projectId: current.projectId,
                scope: current.scope,
                trades: current.trades,
                value: String(current.value),
                retentionPercent: String(current.retentionPercent),
                advancePercent: String(current.advancePercent),
                startDate: current.startDate,
                endDate: current.endDate
              }
            : { retentionPercent: String(DEFAULT_SUBCONTRACT_RETENTION), advancePercent: '0', startDate: today }
        }
        fields={[
          {
            name: 'subcontractorId',
            label: t('contracting.sct.subcontractor'),
            type: 'select',
            required: true,
            options: formSubcontractors
          },
          {
            name: 'projectId',
            label: t('contracting.sct.project'),
            type: 'select',
            required: true,
            options: formProjects
          },
          { name: 'scope', label: t('contracting.sct.scope'), type: 'textarea', required: true, full: true },
          {
            name: 'trades',
            label: t('contracting.sct.trades'),
            type: 'multiselect',
            required: true,
            full: true,
            options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
          },
          { name: 'value', label: t('contracting.sct.value'), type: 'amount', required: true },
          { name: 'retentionPercent', label: t('contracting.sct.retentionPercent'), type: 'percent', required: true },
          { name: 'advancePercent', label: t('contracting.sct.advancePercent'), type: 'percent', required: true },
          { name: 'startDate', label: t('contracting.sct.startDate'), type: 'date', required: true },
          { name: 'endDate', label: t('contracting.sct.endDate'), type: 'date', required: true }
        ]}
        onSubmit={(values) => {
          const done = {
            onSuccess: (a: SubcontractView) => {
              toast.success(current ? t('common.updated') : t('common.created'));
              setEditing(null);
              open(a);
            },
            onError: (error: Error) => toast.error(errorText(t, error))
          };
          if (current) update.mutate({ id: current.id, ...values }, done);
          else create.mutate(values, done);
        }}
      />
      <ConfirmDialog
        open={dialog === 'sign' && v !== null}
        onClose={closeDialog}
        tone="primary"
        title={`${t('contracting.sct.sign')} · ${v?.code ?? ''}`}
        description={t('contracting.sct.signConfirm', { code: v?.code ?? '' })}
        confirmLabel={t('contracting.sct.sign')}
        onConfirm={() => {
          if (v) setStatus.mutate({ id: v.id, status: 'active' }, said(t('contracting.sct.signed')));
        }}
      />
      <ConfirmDialog
        open={dialog === 'complete' && v !== null}
        onClose={closeDialog}
        tone="primary"
        title={`${t('contracting.sct.complete')} · ${v?.code ?? ''}`}
        description={t('contracting.sct.completeConfirm', { code: v?.code ?? '' })}
        confirmLabel={t('contracting.sct.complete')}
        onConfirm={() => {
          if (v) setStatus.mutate({ id: v.id, status: 'completed' }, said(t('contracting.sct.completed')));
        }}
      />
      <FormDialog
        key={dialog === 'terminate' ? `terminate-${v?.id}` : 'terminate-closed'}
        open={dialog === 'terminate' && v !== null}
        onClose={closeDialog}
        title={`${t('contracting.sct.terminate')} · ${v?.code ?? ''}`}
        description={t('contracting.sct.terminateHint')}
        submitLabel={t('contracting.sct.terminate')}
        submitTone="danger"
        busy={setStatus.isPending}
        serverError={setStatus.error}
        schema={reasonSchema}
        fields={[
          {
            name: 'reason',
            label: t('contracting.sct.terminateReason'),
            type: 'textarea',
            required: true,
            full: true
          }
        ]}
        onSubmit={(values) =>
          v &&
          setStatus.mutate(
            { id: v.id, status: 'terminated', note: values.reason },
            said(t('contracting.sct.terminated'), closeDialog)
          )
        }
      />
    </>
  );
}
