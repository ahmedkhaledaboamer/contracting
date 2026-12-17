import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ClipboardCheckIcon, FileXIcon, GavelIcon, LockIcon, PencilIcon, RepeatIcon, XIcon } from 'lucide-react';
import type { InspectionRequest, Ncr } from '../../../types/site';
import { inspectionKinds, inspectionStatuses, ncrSources, severities } from '../../../types/site';
import { systemById, systems } from '../../../config/systems';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useEmployeeById } from '../../../hooks/useLookups';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { siteToday, useInspections, useNcrs, useSiteProjects } from '../api';
import { SeverityBadge } from '../components/SeverityBadge';
import { SiteStatusBadge } from '../components/SiteStatusBadge';
import { useSiteColumns } from '../components/useSiteColumns';
import { DECISIONS, isNcrOverdue, ncrState, passRate, passRates } from '../inspectionRules';
import { siteRepository } from '../repository';
import { decisionSchema, inspectionSchema, ncrSchema, reasonSchema } from '../schemas';

type Tab = 'requests' | 'ncrs' | 'passRate';
/** A new request, or the re-inspection of a rejected one. */
type RequestForm = { kind: 'new' } | { kind: 'reinspect'; of: InspectionRequest };
/** A new NCR (perhaps from a rejected request), or one being updated. */
type NcrForm = { kind: 'new'; from?: InspectionRequest } | { kind: 'edit'; row: Ncr };
const rowId = (r: { id: string }) => r.id;

/**
 * Site Operations › Inspections & NCRs: the requests to the consultant to inspect work or material, their decisions
 * and re-inspections (with the first-time pass rate per project), and the non-conformance reports until closed.
 */
export function InspectionsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const may = (operation: string) => mayCall(role, 'site', operation, false);
  const [tab, setTab] = useState<Tab>('requests');
  const requests = useInspections();
  const ncrList = useNcrs();
  const projects = useSiteProjects();
  const employeeById = useEmployeeById();
  const [requestForm, setRequestForm] = useState<RequestForm | null>(null);
  const [deciding, setDeciding] = useState<InspectionRequest | null>(null);
  const [cancelling, setCancelling] = useState<InspectionRequest | null>(null);
  const [ncrForm, setNcrForm] = useState<NcrForm | null>(null);
  const [closingNcr, setClosingNcr] = useState<Ncr | null>(null);
  const kr = useSiteColumns<InspectionRequest>();
  const kn = useSiteColumns<Ncr>();
  const create = useCommand(siteRepository.createInspection);
  const decide = useCommand(siteRepository.decideInspection);
  const cancel = useCommand(siteRepository.cancelInspection);
  const raise = useCommand(siteRepository.createNcr);
  const updateNcr = useCommand(siteRepository.updateNcr);
  const closeNcr = useCommand(siteRepository.closeNcr);
  const requestView = useOpenRecord(requests.data, rowId);
  const ncrView = useOpenRecord(ncrList.data, rowId, { param: 'ncr' });
  const today = siteToday();
  const irs = useMemo(() => requests.data ?? [], [requests.data]);
  const list = useMemo(() => ncrList.data ?? [], [ncrList.data]);
  const rates = useMemo(() => passRates(irs), [irs]);

  const nameOf = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');
  const projectLabel = (id: string) => {
    const p = projects.byId(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id;
  };
  const tradeLabel = (trade: string) => f.l(systemById[trade as keyof typeof systemById]?.label) || trade;
  const codeOf = (id: string | undefined) => (id ? (irs.find((r) => r.id === id)?.code ?? id) : '');
  const when = (iso: string) => `${f.date(iso)} · ${f.time(iso)}`;
  const percent = (rate: number | null) => (rate === null ? '—' : f.percent(rate, 1));
  const done = (message: string, after?: () => void) => ({
    onSuccess: () => {
      toast.success(t(message));
      after?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const reinspected = (r: InspectionRequest) => irs.some((x) => x.reinspectionOf === r.id && x.status !== 'cancelled');
  const canDecide = (r: InspectionRequest) => r.status === 'pending' && may('decideInspection');
  const canCancel = (r: InspectionRequest) => r.status === 'pending' && may('cancelInspection');
  const canReinspect = (r: InspectionRequest) => r.status === 'rejected' && !reinspected(r) && may('createInspection');
  const canRaiseFrom = (r: InspectionRequest) => r.status === 'rejected' && may('createNcr');
  const canEditNcr = (n: Ncr) => n.status !== 'closed' && may('updateNcr');
  const canCloseNcr = (n: Ncr) => n.status !== 'closed' && may('closeNcr');

  const requestActions = (r: InspectionRequest) => (
    <>
      {canDecide(r) && (
        <Button size="xs" variant="primary" icon={<GavelIcon />} onClick={() => setDeciding(r)}>
          {t('siteOps.inspections.recordDecision')}
        </Button>
      )}
      {canCancel(r) && (
        <Button size="xs" variant="ghost" icon={<XIcon />} onClick={() => setCancelling(r)}>
          {t('siteOps.inspections.cancel')}
        </Button>
      )}
      {canReinspect(r) && (
        <Button
          size="xs"
          icon={<RepeatIcon />}
          onClick={() => {
            create.reset();
            setRequestForm({ kind: 'reinspect', of: r });
          }}
        >
          {t('siteOps.inspections.reinspect')}
        </Button>
      )}
      {canRaiseFrom(r) && (
        <Button
          size="xs"
          variant="ghost"
          icon={<FileXIcon />}
          onClick={() => {
            raise.reset();
            setNcrForm({ kind: 'new', from: r });
          }}
        >
          {t('siteOps.inspections.raiseNcr')}
        </Button>
      )}
    </>
  );
  const ncrActions = (n: Ncr) => (
    <>
      {canEditNcr(n) && (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilIcon />}
          onClick={() => {
            updateNcr.reset();
            setNcrForm({ kind: 'edit', row: n });
          }}
        >
          {t('siteOps.inspections.updateNcr')}
        </Button>
      )}
      {canCloseNcr(n) && (
        <Button size="xs" icon={<LockIcon />} onClick={() => setClosingNcr(n)}>
          {t('siteOps.inspections.closeNcr')}
        </Button>
      )}
    </>
  );

  const requestColumns = useMemo<ColumnDef<InspectionRequest>[]>(
    () => [
      kr.code(t('siteOps.inspections.col.request'), (r) => r.code),
      kr.date('requestedFor', t('siteOps.inspections.fields.requestedFor'), (r) => r.requestedFor),
      kr.label(
        'project',
        t('siteOps.common.project'),
        (r) => r.projectId,
        (r) => projects.codeOf(r.projectId)
      ),
      kr.label(
        'kind',
        t('siteOps.inspections.fields.kind'),
        (r) => r.kind,
        (r) => t(`siteOps.inspections.kinds.${r.kind}`)
      ),
      kr.label(
        'trade',
        t('siteOps.inspections.fields.trade'),
        (r) => r.trade,
        (r) => tradeLabel(r.trade)
      ),
      kr.text(
        'location',
        t('siteOps.inspections.fields.location'),
        (r) => r.location,
        true,
        (r) => r.description
      ),
      kr.text('consultantRef', t('siteOps.inspections.fields.consultantRef'), (r) => r.consultantRef ?? ''),
      kr.text('reinspectionOf', t('siteOps.inspections.col.reinspectionOf'), (r) => codeOf(r.reinspectionOf)),
      kr.siteStatus('status', t('siteOps.common.status'), (r) => r.status),
      kr.actions(requestActions)
    ],
    // The actions follow the role and the requests on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kr, t, f, role, projects, irs]
  );

  const ncrColumns = useMemo<ColumnDef<Ncr>[]>(
    () => [
      kn.code(t('siteOps.inspections.col.ncr'), (n) => n.code),
      kn.label(
        'project',
        t('siteOps.common.project'),
        (n) => n.projectId,
        (n) => projects.codeOf(n.projectId)
      ),
      kn.label(
        'raisedBy',
        t('siteOps.inspections.fields.raisedBy'),
        (n) => n.raisedBy,
        (n) => t(`siteOps.inspections.sources.${n.raisedBy}`)
      ),
      kn.label(
        'trade',
        t('siteOps.inspections.fields.trade'),
        (n) => n.trade,
        (n) => tradeLabel(n.trade)
      ),
      kn.text(
        'location',
        t('siteOps.inspections.fields.location'),
        (n) => n.location,
        true,
        (n) => n.description
      ),
      {
        id: 'severity',
        accessorFn: (n) => n.severity,
        filterFn: 'equalsString',
        sortFn: (a, b) => severities.indexOf(a.original.severity) - severities.indexOf(b.original.severity),
        header: t('siteOps.inspections.fields.severity'),
        meta: {
          label: t('siteOps.inspections.fields.severity'),
          exportValue: (n) => t(`siteOps.severity.${n.severity}`)
        },
        cell: ({ row }) => <SeverityBadge severity={row.original.severity} />
      },
      kn.date('dueDate', t('siteOps.inspections.fields.dueDate'), (n) => n.dueDate),
      kn.text('inspection', t('siteOps.inspections.col.inspection'), (n) => codeOf(n.inspectionId)),
      kn.siteStatus('state', t('siteOps.common.status'), (n) => ncrState(n, today)),
      kn.actions(ncrActions)
    ],
    // The actions follow the role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kn, t, f, role, projects, irs, today]
  );

  const tiles = [
    {
      label: t('siteOps.inspections.tiles.pending'),
      value: f.number(irs.filter((r) => r.status === 'pending').length)
    },
    {
      label: t('siteOps.inspections.tiles.passRate'),
      value: percent(passRate(irs)),
      sub: t('siteOps.inspections.tiles.passRateHint')
    },
    {
      label: t('siteOps.inspections.tiles.openNcrs'),
      value: f.number(list.filter((n) => n.status !== 'closed').length)
    },
    {
      label: t('siteOps.inspections.tiles.overdueNcrs'),
      value: f.number(list.filter((n) => isNcrOverdue(n, today)).length)
    }
  ];

  const projectOptions = projects.open.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }));
  const tradeOptions = systems.map((s) => ({ value: s.id, label: f.l(s.label) }));
  const reinspecting = requestForm?.kind === 'reinspect' ? requestForm.of : undefined;
  const requestSchema = useMemo(() => inspectionSchema(!reinspecting), [reinspecting]);
  const editingNcr = ncrForm?.kind === 'edit' ? ncrForm.row : undefined;
  const ncrFrom = ncrForm?.kind === 'new' ? ncrForm.from : undefined;
  // The project is chosen once: not when updating, nor for an NCR raised from a request (it stays on its project).
  const ncrProject = editingNcr?.projectId ?? ncrFrom?.projectId;
  const ncrFormSchema = useMemo(() => ncrSchema(!ncrProject), [ncrProject]);
  const ncrInitial: Record<string, string> = editingNcr
    ? {
        raisedBy: editingNcr.raisedBy,
        trade: editingNcr.trade,
        severity: editingNcr.severity,
        location: editingNcr.location,
        description: editingNcr.description,
        dueDate: editingNcr.dueDate,
        inspectionId: editingNcr.inspectionId ?? '',
        rootCause: editingNcr.rootCause ?? '',
        correctiveAction: editingNcr.correctiveAction ?? ''
      }
    : ncrFrom
      ? {
          raisedBy: 'consultant',
          trade: ncrFrom.trade,
          location: ncrFrom.location,
          description: ncrFrom.comments ?? '',
          inspectionId: ncrFrom.id
        }
      : { raisedBy: 'consultant' };
  const viewing = requestView.record;
  const ncr = ncrView.record;

  return (
    <div className={page}>
      <PageHeader
        title={t('siteOps.inspections.title')}
        description={t('siteOps.inspections.subtitle')}
        actions={
          tab === 'ncrs'
            ? may('createNcr') && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={<FileXIcon />}
                  onClick={() => {
                    raise.reset();
                    setNcrForm({ kind: 'new' });
                  }}
                >
                  {t('siteOps.inspections.raiseNcr')}
                </Button>
              )
            : may('createInspection') && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={<ClipboardCheckIcon />}
                  onClick={() => {
                    create.reset();
                    setRequestForm({ kind: 'new' });
                  }}
                >
                  {t('siteOps.inspections.newRequest')}
                </Button>
              )
        }
      />
      <StatTiles tiles={tiles} isLoading={requests.isLoading || ncrList.isLoading} />
      <Tabs
        tabs={[
          { id: 'requests' as const, label: t('siteOps.inspections.tabs.requests'), count: requests.data?.length },
          { id: 'ncrs' as const, label: t('siteOps.inspections.tabs.ncrs'), count: ncrList.data?.length },
          { id: 'passRate' as const, label: t('siteOps.inspections.tabs.passRate') }
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'requests' ? (
        <DataTable<InspectionRequest>
          data={irs}
          columns={requestColumns}
          getRowId={rowId}
          isLoading={requests.isLoading}
          isError={requests.isError}
          onRetry={() => void requests.refetch()}
          onRowClick={requestView.open}
          exportName="inspection-requests"
          exportTitle={t('siteOps.inspections.tabs.requests')}
          searchPlaceholder={t('siteOps.inspections.search')}
          initialSorting={[{ id: 'requestedFor', desc: true }]}
          filters={[
            {
              columnId: 'status',
              label: t('siteOps.common.status'),
              options: inspectionStatuses.map((s) => ({ value: s, label: t(`siteOps.status.${s}`) }))
            },
            {
              columnId: 'project',
              label: t('siteOps.common.project'),
              options: [...new Set(irs.map((r) => r.projectId))].map((id) => ({
                value: id,
                label: projects.codeOf(id)
              }))
            },
            {
              columnId: 'kind',
              label: t('siteOps.inspections.fields.kind'),
              options: inspectionKinds.map((k) => ({ value: k, label: t(`siteOps.inspections.kinds.${k}`) }))
            }
          ]}
          emptyState={
            <EmptyState
              icon={ClipboardCheckIcon}
              title={t('siteOps.inspections.noRequests')}
              description={t('siteOps.inspections.noRequestsBody')}
            />
          }
        />
      ) : tab === 'ncrs' ? (
        <DataTable<Ncr>
          data={list}
          columns={ncrColumns}
          getRowId={rowId}
          isLoading={ncrList.isLoading}
          isError={ncrList.isError}
          onRetry={() => void ncrList.refetch()}
          onRowClick={ncrView.open}
          exportName="ncrs"
          exportTitle={t('siteOps.inspections.tabs.ncrs')}
          searchPlaceholder={t('siteOps.inspections.search')}
          initialSorting={[{ id: 'dueDate', desc: false }]}
          filters={[
            {
              columnId: 'state',
              label: t('siteOps.common.status'),
              options: (['open', 'actionProposed', 'overdue', 'closed'] as const).map((s) => ({
                value: s,
                label: t(`siteOps.status.${s}`)
              }))
            },
            {
              columnId: 'severity',
              label: t('siteOps.inspections.fields.severity'),
              options: severities.map((s) => ({ value: s, label: t(`siteOps.severity.${s}`) }))
            },
            {
              columnId: 'raisedBy',
              label: t('siteOps.inspections.fields.raisedBy'),
              options: ncrSources.map((s) => ({ value: s, label: t(`siteOps.inspections.sources.${s}`) }))
            }
          ]}
          emptyState={<EmptyState icon={FileXIcon} title={t('siteOps.inspections.noNcrs')} />}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <p className="border-b border-line px-3 py-2 text-xs text-fg-subtle">
            {t('siteOps.inspections.passRateHint')}
          </p>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-start">{t('siteOps.common.project')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.inspections.col.decided')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.inspections.col.firstTime')}</th>
                <th className="px-3 py-2 text-end">{t('siteOps.inspections.col.passRate')}</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.projectId} className="border-t border-line">
                  <td className="px-3 py-2 font-medium">{projectLabel(r.projectId)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.decided)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{f.number(r.firstTimeApprovals)}</td>
                  <td className="px-3 py-2 text-end font-medium tabular-nums">{percent(r.rate)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="px-3 py-2">{t('siteOps.common.total')}</td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {f.number(rates.reduce((s, r) => s + r.decided, 0))}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">
                  {f.number(rates.reduce((s, r) => s + r.firstTimeApprovals, 0))}
                </td>
                <td className="px-3 py-2 text-end tabular-nums">{percent(passRate(irs))}</td>
              </tr>
            </tfoot>
          </table>
          {!requests.isLoading && rates.length === 0 && (
            <EmptyState icon={ClipboardCheckIcon} title={t('siteOps.inspections.noDecisions')} />
          )}
        </div>
      )}

      <RecordDetails
        open={viewing !== null}
        onClose={requestView.close}
        title={viewing ? `${viewing.code} · ${viewing.location}` : ''}
        subtitle={viewing && <SiteStatusBadge status={viewing.status} />}
        actions={
          viewing && (canDecide(viewing) || canCancel(viewing) || canReinspect(viewing) || canRaiseFrom(viewing))
            ? requestActions(viewing)
            : undefined
        }
        fields={
          viewing
            ? [
                { label: t('siteOps.common.project'), value: projectLabel(viewing.projectId), full: true },
                { label: t('siteOps.inspections.fields.kind'), value: t(`siteOps.inspections.kinds.${viewing.kind}`) },
                { label: t('siteOps.inspections.fields.trade'), value: tradeLabel(viewing.trade) },
                { label: t('siteOps.inspections.fields.description'), value: viewing.description, full: true },
                { label: t('siteOps.inspections.fields.requestedFor'), value: f.date(viewing.requestedFor) },
                { label: t('siteOps.inspections.fields.consultantRef'), value: viewing.consultantRef },
                {
                  label: t('siteOps.inspections.col.requestedBy'),
                  value: `${nameOf(viewing.requestedBy)} · ${when(viewing.requestedAt)}`
                },
                {
                  label:
                    viewing.status === 'cancelled'
                      ? t('siteOps.inspections.col.cancelledBy')
                      : t('siteOps.inspections.col.decidedBy'),
                  value: viewing.decidedBy
                    ? `${nameOf(viewing.decidedBy)} · ${when(viewing.decidedAt ?? '')}`
                    : undefined
                },
                {
                  label:
                    viewing.status === 'cancelled'
                      ? t('siteOps.inspections.cancelReason')
                      : t('siteOps.inspections.fields.comments'),
                  value: viewing.comments,
                  full: true
                },
                {
                  label: t('siteOps.inspections.col.reinspectionOf'),
                  value: viewing.reinspectionOf ? codeOf(viewing.reinspectionOf) : undefined
                },
                {
                  label: t('siteOps.inspections.col.reinspectedBy'),
                  value:
                    irs
                      .filter((x) => x.reinspectionOf === viewing.id)
                      .map((x) => `${x.code} (${t(`siteOps.status.${x.status}`)})`)
                      .join(' · ') || undefined
                },
                {
                  label: t('siteOps.inspections.tabs.ncrs'),
                  value:
                    list
                      .filter((n) => n.inspectionId === viewing.id)
                      .map((n) => n.code)
                      .join(' · ') || undefined
                }
              ]
            : []
        }
      />

      <RecordDetails
        open={ncr !== null}
        onClose={ncrView.close}
        title={ncr ? `${ncr.code} · ${ncr.location}` : ''}
        subtitle={ncr && <SiteStatusBadge status={ncrState(ncr, today)} />}
        actions={ncr && (canEditNcr(ncr) || canCloseNcr(ncr)) ? ncrActions(ncr) : undefined}
        fields={
          ncr
            ? [
                { label: t('siteOps.common.project'), value: projectLabel(ncr.projectId), full: true },
                {
                  label: t('siteOps.inspections.fields.raisedBy'),
                  value: t(`siteOps.inspections.sources.${ncr.raisedBy}`)
                },
                { label: t('siteOps.inspections.fields.trade'), value: tradeLabel(ncr.trade) },
                { label: t('siteOps.inspections.fields.severity'), value: <SeverityBadge severity={ncr.severity} /> },
                { label: t('siteOps.inspections.fields.dueDate'), value: f.date(ncr.dueDate) },
                { label: t('siteOps.inspections.fields.description'), value: ncr.description, full: true },
                { label: t('siteOps.inspections.fields.rootCause'), value: ncr.rootCause, full: true },
                { label: t('siteOps.inspections.fields.correctiveAction'), value: ncr.correctiveAction, full: true },
                {
                  label: t('siteOps.inspections.col.inspection'),
                  value: ncr.inspectionId ? codeOf(ncr.inspectionId) : undefined
                },
                {
                  label: t('siteOps.inspections.col.recordedBy'),
                  value: `${nameOf(ncr.createdBy)} · ${when(ncr.createdAt)}`
                },
                {
                  label: t('siteOps.inspections.col.closedBy'),
                  value: ncr.closedBy ? `${nameOf(ncr.closedBy)} · ${when(ncr.closedAt ?? '')}` : undefined
                }
              ]
            : []
        }
      >
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.inspections.history')}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {ncr?.history.map((h, i) => (
              <li key={i} className="px-3 py-1.5">
                <p className="font-medium">{t(`siteOps.status.${h.status}`)}</p>
                <p className="text-xs text-fg-subtle">
                  {nameOf(h.by)} · {when(h.at)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </RecordDetails>

      <FormDialog
        key={requestForm ? `request-${reinspecting?.id ?? 'new'}` : 'request-closed'}
        open={requestForm !== null}
        onClose={() => setRequestForm(null)}
        size="lg"
        title={
          reinspecting
            ? t('siteOps.inspections.reinspectTitle', { code: reinspecting.code })
            : t('siteOps.inspections.newRequest')
        }
        description={reinspecting ? projectLabel(reinspecting.projectId) : t('siteOps.inspections.requestHint')}
        submitLabel={t('siteOps.inspections.sendRequest')}
        busy={create.isPending}
        serverError={create.error}
        schema={requestSchema}
        initial={
          reinspecting
            ? {
                kind: reinspecting.kind,
                trade: reinspecting.trade,
                location: reinspecting.location,
                description: reinspecting.description,
                requestedFor: today
              }
            : { kind: 'work', requestedFor: today }
        }
        fields={[
          ...(reinspecting
            ? []
            : [
                {
                  name: 'projectId',
                  label: t('siteOps.common.project'),
                  type: 'select' as const,
                  required: true,
                  full: true,
                  options: projectOptions
                }
              ]),
          {
            name: 'kind',
            label: t('siteOps.inspections.fields.kind'),
            type: 'select',
            required: true,
            options: inspectionKinds.map((k) => ({ value: k, label: t(`siteOps.inspections.kinds.${k}`) }))
          },
          {
            name: 'trade',
            label: t('siteOps.inspections.fields.trade'),
            type: 'select',
            required: true,
            options: tradeOptions
          },
          { name: 'location', label: t('siteOps.inspections.fields.location'), required: true },
          { name: 'requestedFor', label: t('siteOps.inspections.fields.requestedFor'), type: 'date', required: true },
          {
            name: 'description',
            label: t('siteOps.inspections.fields.description'),
            type: 'textarea',
            required: true
          },
          { name: 'consultantRef', label: t('siteOps.inspections.fields.consultantRef') }
        ]}
        onSubmit={(v) =>
          create.mutate(
            {
              projectId: reinspecting?.projectId ?? v.projectId ?? '',
              kind: v.kind,
              trade: v.trade,
              location: v.location,
              description: v.description,
              requestedFor: v.requestedFor,
              consultantRef: v.consultantRef || undefined,
              reinspectionOf: reinspecting?.id
            },
            done('siteOps.inspections.toast.requested', () => setRequestForm(null))
          )
        }
      />
      <FormDialog
        key={deciding ? `decide-${deciding.id}` : 'decide-closed'}
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={t('siteOps.inspections.decisionTitle', { code: deciding?.code ?? '' })}
        description={deciding ? `${deciding.location} · ${deciding.description}` : ''}
        submitLabel={t('common.save')}
        busy={decide.isPending}
        serverError={decide.error}
        schema={decisionSchema}
        fields={[
          {
            name: 'status',
            label: t('siteOps.inspections.fields.decision'),
            type: 'select',
            required: true,
            full: true,
            options: DECISIONS.map((s) => ({ value: s, label: t(`siteOps.status.${s}`) }))
          },
          {
            name: 'comments',
            label: t('siteOps.inspections.fields.comments'),
            type: 'textarea',
            hint: t('siteOps.inspections.fields.commentsHint')
          }
        ]}
        onSubmit={(v) =>
          deciding &&
          decide.mutate(
            { id: deciding.id, status: v.status, comments: v.comments || undefined },
            done('siteOps.inspections.toast.decided', () => setDeciding(null))
          )
        }
      />
      <FormDialog
        key={cancelling ? `cancel-${cancelling.id}` : 'cancel-closed'}
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title={t('siteOps.inspections.cancelTitle', { code: cancelling?.code ?? '' })}
        submitLabel={t('siteOps.inspections.cancel')}
        submitTone="danger"
        busy={cancel.isPending}
        serverError={cancel.error}
        schema={reasonSchema}
        fields={[{ name: 'reason', label: t('siteOps.inspections.cancelReason'), type: 'textarea', required: true }]}
        onSubmit={(v) =>
          cancelling &&
          cancel.mutate(
            { id: cancelling.id, reason: v.reason },
            done('siteOps.inspections.toast.cancelled', () => setCancelling(null))
          )
        }
      />
      <FormDialog
        key={ncrForm ? `ncr-${editingNcr?.id ?? ncrFrom?.id ?? 'new'}` : 'ncr-closed'}
        open={ncrForm !== null}
        onClose={() => setNcrForm(null)}
        size="lg"
        title={
          editingNcr
            ? t('siteOps.inspections.updateTitle', { code: editingNcr.code })
            : t('siteOps.inspections.raiseNcr')
        }
        description={ncrProject ? projectLabel(ncrProject) : t('siteOps.inspections.ncrHint')}
        submitLabel={t('common.save')}
        busy={raise.isPending || updateNcr.isPending}
        serverError={editingNcr ? updateNcr.error : raise.error}
        schema={ncrFormSchema}
        initial={ncrInitial}
        fields={[
          ...(ncrProject
            ? []
            : [
                {
                  name: 'projectId',
                  label: t('siteOps.common.project'),
                  type: 'select' as const,
                  required: true,
                  full: true,
                  options: projectOptions
                }
              ]),
          {
            name: 'raisedBy',
            label: t('siteOps.inspections.fields.raisedBy'),
            type: 'select',
            required: true,
            options: ncrSources.map((s) => ({ value: s, label: t(`siteOps.inspections.sources.${s}`) }))
          },
          {
            name: 'trade',
            label: t('siteOps.inspections.fields.trade'),
            type: 'select',
            required: true,
            options: tradeOptions
          },
          {
            name: 'severity',
            label: t('siteOps.inspections.fields.severity'),
            type: 'select',
            required: true,
            options: severities.map((s) => ({ value: s, label: t(`siteOps.severity.${s}`) }))
          },
          { name: 'dueDate', label: t('siteOps.inspections.fields.dueDate'), type: 'date', required: true },
          { name: 'location', label: t('siteOps.inspections.fields.location'), required: true, full: true },
          {
            name: 'description',
            label: t('siteOps.inspections.fields.description'),
            type: 'textarea',
            required: true
          },
          {
            name: 'inspectionId',
            label: t('siteOps.inspections.col.inspection'),
            type: 'select',
            full: true,
            options: [
              { value: '', label: '—' },
              ...irs
                .filter((r) => !ncrProject || r.projectId === ncrProject)
                .map((r) => ({ value: r.id, label: `${r.code} · ${projects.codeOf(r.projectId)} · ${r.location}` }))
            ]
          },
          { name: 'rootCause', label: t('siteOps.inspections.fields.rootCause'), type: 'textarea' },
          {
            name: 'correctiveAction',
            label: t('siteOps.inspections.fields.correctiveAction'),
            type: 'textarea',
            hint: t('siteOps.inspections.fields.correctiveActionHint')
          }
        ]}
        onSubmit={(v) => {
          const details = {
            raisedBy: v.raisedBy,
            trade: v.trade,
            severity: v.severity,
            location: v.location,
            description: v.description,
            dueDate: v.dueDate,
            inspectionId: v.inspectionId || undefined,
            rootCause: v.rootCause || undefined,
            correctiveAction: v.correctiveAction || undefined
          };
          if (editingNcr)
            updateNcr.mutate(
              { id: editingNcr.id, ...details },
              done('common.updated', () => setNcrForm(null))
            );
          else
            raise.mutate(
              { projectId: ncrProject ?? v.projectId ?? '', ...details },
              done('siteOps.inspections.toast.raised', () => setNcrForm(null))
            );
        }}
      />
      <ConfirmDialog
        open={closingNcr !== null}
        onClose={() => setClosingNcr(null)}
        tone="primary"
        title={t('siteOps.inspections.closeTitle', { code: closingNcr?.code ?? '' })}
        description={t('siteOps.inspections.closeBody')}
        confirmLabel={t('siteOps.inspections.closeNcr')}
        onConfirm={() => {
          const target = closingNcr;
          setClosingNcr(null);
          if (target) closeNcr.mutate({ id: target.id }, done('siteOps.inspections.toast.closed'));
        }}
      />
    </div>
  );
}
