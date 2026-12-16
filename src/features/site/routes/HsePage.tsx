import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  CheckIcon,
  FileWarningIcon,
  LockIcon,
  MegaphoneIcon,
  PencilIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  XIcon
} from 'lucide-react';
import type { HseIncident, PermitToWork, ToolboxTalk } from '../../../types/site';
import { incidentKinds, incidentStatuses, permitTypes, severities } from '../../../types/site';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useEmployeeById, useEmployeeList } from '../../../hooks/useLookups';
import { useOpenRecord } from '../../../hooks/useOpenRecord';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import type { ColumnDef } from '../../../lib/table';
import { siteToday, useIncidents, usePermits, useSiteProjects, useToolboxTalks } from '../api';
import { SeverityBadge } from '../components/SeverityBadge';
import { SiteStatusBadge } from '../components/SiteStatusBadge';
import { useSiteColumns } from '../components/useSiteColumns';
import {
  activePermitCount,
  daysSinceLostTime,
  incidentDay,
  nearMissCount,
  openIncidentCount,
  permitState
} from '../hseRules';
import { siteRepository } from '../repository';
import { closePermitSchema, incidentSchema, permitSchema, reasonSchema, toolboxTalkSchema } from '../schemas';
import { dubaiClock, dubaiInstant, monthOf } from '../siteDates';

type Tab = 'incidents' | 'talks' | 'permits';
type IncidentForm = { kind: 'new' } | { kind: 'edit'; row: HseIncident };
const rowId = (r: { id: string }) => r.id;

/**
 * Site Operations › HSE: incidents (near misses included) from report to investigation and close-out, toolbox talks,
 * and permits to work; the safety figures on top follow the project chosen.
 */
export function HsePage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, user } = usePermission();
  const may = (operation: string) => mayCall(role, 'site', operation, false);
  const [tab, setTab] = useState<Tab>('incidents');
  const [projectId, setProjectId] = useState('');
  const incidents = useIncidents();
  const talks = useToolboxTalks();
  const permitList = usePermits();
  const projects = useSiteProjects();
  const employees = useEmployeeList();
  const employeeById = useEmployeeById();
  const [incidentForm, setIncidentForm] = useState<IncidentForm | null>(null);
  const [closingIncident, setClosingIncident] = useState<HseIncident | null>(null);
  const [talkForm, setTalkForm] = useState(false);
  const [permitForm, setPermitForm] = useState(false);
  const [rejecting, setRejecting] = useState<PermitToWork | null>(null);
  const [closingPermit, setClosingPermit] = useState<PermitToWork | null>(null);
  const ki = useSiteColumns<HseIncident>();
  const kt = useSiteColumns<ToolboxTalk>();
  const kp = useSiteColumns<PermitToWork>();
  const report = useCommand(siteRepository.reportIncident);
  const update = useCommand(siteRepository.updateIncident);
  const closeIncident = useCommand(siteRepository.closeIncident);
  const recordTalk = useCommand(siteRepository.recordToolboxTalk);
  const request = useCommand(siteRepository.requestPermit);
  const decide = useCommand(siteRepository.decidePermit);
  const closePermit = useCommand(siteRepository.closePermit);
  const incidentView = useOpenRecord(incidents.data, rowId);
  const permitView = useOpenRecord(permitList.data, rowId, { param: 'permit' });
  const today = siteToday();
  // Permits turn active and expire with time: the page reads the clock once, when it opens.
  const [now] = useState(Date.now);
  const monthName = f.dateWith(`${monthOf(today)}-01T12:00:00Z`, { month: 'long', year: 'numeric' });

  const inScope = useMemo(
    () =>
      <T extends { projectId: string }>(rows: T[] | undefined): T[] =>
        (rows ?? []).filter((r) => !projectId || r.projectId === projectId),
    [projectId]
  );
  const incidentRows = useMemo(() => inScope(incidents.data), [inScope, incidents.data]);
  const talkRows = useMemo(() => inScope(talks.data), [inScope, talks.data]);
  const permitRows = useMemo(() => inScope(permitList.data), [inScope, permitList.data]);

  const nameOf = (id: string | undefined) => (id ? f.l(employeeById(id)?.name) || id : '—');
  const projectLabel = (id: string) => {
    const p = projects.byId(id);
    return p ? `${p.code} · ${f.l(p.title)}` : id;
  };
  const when = (iso: string) => `${f.date(iso)} · ${f.time(iso)}`;
  const done = (message: string, after?: () => void) => ({
    onSuccess: () => {
      toast.success(t(message));
      after?.();
    },
    onError: (error: Error) => toast.error(errorText(t, error))
  });
  const canEditIncident = (r: HseIncident) => r.status !== 'closed' && may('updateIncident');
  const canCloseIncident = (r: HseIncident) => r.status !== 'closed' && may('closeIncident');
  const canDecide = (p: PermitToWork) =>
    permitState(p, now) === 'requested' && p.requestedBy !== user.id && may('decidePermit');
  const canClosePermit = (p: PermitToWork) => p.status === 'approved' && may('closePermit');
  const busyWith = (pending: { id: string }[], id: string) => pending.some((v) => v.id === id);

  const lostTime = daysSinceLostTime(incidents.data ?? [], today, projectId || undefined);
  const tiles = [
    {
      label: t('siteOps.hse.tiles.sinceLostTime'),
      value: lostTime === null ? '—' : f.number(lostTime),
      sub: lostTime === null ? t('siteOps.hse.tiles.noLostTime') : t('siteOps.hse.tiles.sinceLostTimeHint')
    },
    { label: t('siteOps.hse.tiles.openIncidents'), value: f.number(openIncidentCount(incidentRows)) },
    {
      label: t('siteOps.hse.tiles.nearMisses'),
      value: f.number(nearMissCount(incidentRows, monthOf(today))),
      sub: monthName
    },
    { label: t('siteOps.hse.tiles.activePermits'), value: f.number(activePermitCount(permitRows, now)) }
  ];

  const incidentActions = (r: HseIncident) => (
    <>
      {canEditIncident(r) && (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilIcon />}
          onClick={() => {
            update.reset();
            setIncidentForm({ kind: 'edit', row: r });
          }}
        >
          {t('siteOps.hse.investigate')}
        </Button>
      )}
      {canCloseIncident(r) && (
        <Button size="xs" icon={<LockIcon />} onClick={() => setClosingIncident(r)}>
          {t('siteOps.hse.closeIncident')}
        </Button>
      )}
    </>
  );
  const permitActions = (p: PermitToWork) => (
    <>
      {canDecide(p) && (
        <>
          <Button
            size="xs"
            variant="primary"
            icon={<CheckIcon />}
            loading={busyWith(decide.pendingInputs, p.id)}
            onClick={() => decide.mutate({ id: p.id, approve: true }, done('siteOps.hse.toast.approved'))}
          >
            {t('siteOps.hse.approve')}
          </Button>
          <Button size="xs" icon={<XIcon />} onClick={() => setRejecting(p)}>
            {t('siteOps.hse.reject')}
          </Button>
        </>
      )}
      {canClosePermit(p) && (
        <Button size="xs" icon={<LockIcon />} onClick={() => setClosingPermit(p)}>
          {t('siteOps.hse.closePermit')}
        </Button>
      )}
    </>
  );

  const incidentColumns = useMemo<ColumnDef<HseIncident>[]>(
    () => [
      ki.code(t('siteOps.hse.col.code'), (r) => r.code),
      ki.date('occurredAt', t('siteOps.hse.col.occurred'), (r) => r.occurredAt),
      ki.label(
        'project',
        t('siteOps.common.project'),
        (r) => r.projectId,
        (r) => projects.codeOf(r.projectId)
      ),
      ki.label(
        'kind',
        t('siteOps.hse.fields.kind'),
        (r) => r.kind,
        (r) => t(`siteOps.hse.kinds.${r.kind}`)
      ),
      {
        id: 'severity',
        accessorFn: (r) => r.severity,
        filterFn: 'equalsString',
        sortFn: (a, b) => severities.indexOf(a.original.severity) - severities.indexOf(b.original.severity),
        header: t('siteOps.hse.fields.severity'),
        meta: { label: t('siteOps.hse.fields.severity'), exportValue: (r) => t(`siteOps.severity.${r.severity}`) },
        cell: ({ row }) => <SeverityBadge severity={row.original.severity} />
      },
      ki.text(
        'location',
        t('siteOps.hse.fields.location'),
        (r) => r.location,
        false,
        (r) => r.description
      ),
      ki.number('injured', t('siteOps.hse.col.injured'), (r) => r.personsInjured),
      ki.number('lostDays', t('siteOps.hse.col.lostDays'), (r) => r.lostDays),
      ki.siteStatus('status', t('siteOps.common.status'), (r) => r.status),
      ki.actions(incidentActions)
    ],
    // The actions follow the role.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ki, t, f, role, projects]
  );

  const talkColumns = useMemo<ColumnDef<ToolboxTalk>[]>(
    () => [
      kt.code(t('siteOps.hse.col.talk'), (r) => r.code),
      kt.date('date', t('siteOps.common.date'), (r) => r.date),
      kt.label(
        'project',
        t('siteOps.common.project'),
        (r) => r.projectId,
        (r) => projects.codeOf(r.projectId)
      ),
      kt.text(
        'topic',
        t('siteOps.hse.fields.topic'),
        (r) => r.topic,
        true,
        (r) => r.notes ?? ''
      ),
      kt.employee('conductedBy', t('siteOps.hse.fields.conductedBy'), (r) => r.conductedBy),
      kt.number('attendees', t('siteOps.hse.fields.attendees'), (r) => r.attendees),
      kt.number('duration', t('siteOps.hse.fields.durationMinutes'), (r) => r.durationMinutes),
      kt.text('notes', t('siteOps.common.note'), (r) => r.notes ?? '')
    ],
    [kt, t, projects]
  );

  const permitColumns = useMemo<ColumnDef<PermitToWork>[]>(
    () => [
      kp.code(t('siteOps.hse.col.permit'), (r) => r.code),
      kp.label(
        'project',
        t('siteOps.common.project'),
        (r) => r.projectId,
        (r) => projects.codeOf(r.projectId)
      ),
      kp.label(
        'type',
        t('siteOps.hse.fields.permitType'),
        (r) => r.type,
        (r) => t(`siteOps.hse.permitTypes.${r.type}`)
      ),
      kp.text('description', t('siteOps.hse.fields.workDescription'), (r) => r.description),
      kp.date('validFrom', t('siteOps.hse.col.validFrom'), (r) => r.validFrom),
      kp.date('validTo', t('siteOps.hse.col.validTo'), (r) => r.validTo),
      kp.employee('requestedBy', t('siteOps.hse.col.requestedBy'), (r) => r.requestedBy),
      kp.siteStatus('state', t('siteOps.common.status'), (r) => permitState(r, now)),
      kp.actions(permitActions)
    ],
    // The actions follow the role, the user and the requests in flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kp, t, projects, role, user.id, now, decide.pendingInputs]
  );

  const projectOptions = projects.open.map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }));
  const staff = employees.map((e) => ({ value: e.id, label: f.l(e.name) }));
  const editing = incidentForm?.kind === 'edit' ? incidentForm.row : undefined;
  const isNewIncident = incidentForm?.kind === 'new';
  const incidentFormSchema = useMemo(() => incidentSchema(isNewIncident), [isNewIncident]);
  const incidentFields = [
    ...(isNewIncident
      ? [
          {
            name: 'projectId',
            label: t('siteOps.common.project'),
            type: 'select' as const,
            required: true,
            full: true,
            options: projectOptions
          }
        ]
      : []),
    { name: 'date', label: t('siteOps.common.date'), type: 'date' as const, required: true },
    {
      name: 'time',
      label: t('siteOps.hse.fields.time'),
      required: true,
      hint: t('siteOps.hse.fields.timeHint')
    },
    {
      name: 'kind',
      label: t('siteOps.hse.fields.kind'),
      type: 'select' as const,
      required: true,
      options: incidentKinds.map((k) => ({ value: k, label: t(`siteOps.hse.kinds.${k}`) }))
    },
    {
      name: 'severity',
      label: t('siteOps.hse.fields.severity'),
      type: 'select' as const,
      required: true,
      options: severities.map((s) => ({ value: s, label: t(`siteOps.severity.${s}`) }))
    },
    { name: 'location', label: t('siteOps.hse.fields.location'), required: true, full: true },
    {
      name: 'personsInjured',
      label: t('siteOps.hse.fields.personsInjured'),
      type: 'quantity' as const,
      required: true
    },
    {
      name: 'lostDays',
      label: t('siteOps.hse.fields.lostDays'),
      type: 'quantity' as const,
      required: true,
      hint: t('siteOps.hse.fields.lostDaysHint')
    },
    { name: 'description', label: t('siteOps.hse.fields.description'), type: 'textarea' as const, required: true },
    { name: 'immediateAction', label: t('siteOps.hse.fields.immediateAction'), type: 'textarea' as const },
    { name: 'rootCause', label: t('siteOps.hse.fields.rootCause'), type: 'textarea' as const },
    {
      name: 'correctiveAction',
      label: t('siteOps.hse.fields.correctiveAction'),
      type: 'textarea' as const,
      hint: t('siteOps.hse.fields.correctiveActionHint')
    }
  ];
  const incidentInitial: Record<string, string> = editing
    ? {
        date: incidentDay(editing),
        time: dubaiClock(Date.parse(editing.occurredAt)),
        kind: editing.kind,
        severity: editing.severity,
        location: editing.location,
        personsInjured: String(editing.personsInjured),
        lostDays: String(editing.lostDays),
        description: editing.description,
        immediateAction: editing.immediateAction ?? '',
        rootCause: editing.rootCause ?? '',
        correctiveAction: editing.correctiveAction ?? ''
      }
    : { projectId, date: today, time: dubaiClock(now), personsInjured: '0', lostDays: '0' };
  const pageAction =
    tab === 'incidents'
      ? may('reportIncident') && (
          <Button
            size="sm"
            variant="primary"
            icon={<ShieldAlertIcon />}
            onClick={() => {
              report.reset();
              setIncidentForm({ kind: 'new' });
            }}
          >
            {t('siteOps.hse.reportIncident')}
          </Button>
        )
      : tab === 'talks'
        ? may('recordToolboxTalk') && (
            <Button size="sm" variant="primary" icon={<MegaphoneIcon />} onClick={() => setTalkForm(true)}>
              {t('siteOps.hse.recordTalk')}
            </Button>
          )
        : may('requestPermit') && (
            <Button size="sm" variant="primary" icon={<FileWarningIcon />} onClick={() => setPermitForm(true)}>
              {t('siteOps.hse.requestPermit')}
            </Button>
          );
  const viewing = incidentView.record;
  const permit = permitView.record;

  return (
    <div className={page}>
      <PageHeader title={t('siteOps.hse.title')} description={t('siteOps.hse.subtitle')} actions={pageAction} />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label={t('siteOps.common.project')}
          wrapperClassName="w-full sm:w-80"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
        >
          <option value="">{t('siteOps.hse.allProjects')}</option>
          {projects.list.map((p) => (
            <option key={p.id} value={p.id}>
              {`${p.code} · ${f.l(p.title)}`}
            </option>
          ))}
        </Select>
      </div>
      <StatTiles tiles={tiles} isLoading={incidents.isLoading || permitList.isLoading} />
      <Tabs
        tabs={[
          { id: 'incidents' as const, label: t('siteOps.hse.tabs.incidents'), count: incidentRows.length },
          { id: 'talks' as const, label: t('siteOps.hse.tabs.talks'), count: talkRows.length },
          { id: 'permits' as const, label: t('siteOps.hse.tabs.permits'), count: permitRows.length }
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'incidents' ? (
        <DataTable<HseIncident>
          data={incidentRows}
          columns={incidentColumns}
          getRowId={rowId}
          isLoading={incidents.isLoading}
          isError={incidents.isError}
          onRetry={() => void incidents.refetch()}
          onRowClick={incidentView.open}
          exportName="hse-incidents"
          exportTitle={t('siteOps.hse.tabs.incidents')}
          searchPlaceholder={t('siteOps.hse.searchIncidents')}
          initialSorting={[{ id: 'occurredAt', desc: true }]}
          filters={[
            {
              columnId: 'status',
              label: t('siteOps.common.status'),
              options: incidentStatuses.map((s) => ({ value: s, label: t(`siteOps.status.${s}`) }))
            },
            {
              columnId: 'kind',
              label: t('siteOps.hse.fields.kind'),
              options: incidentKinds.map((k) => ({ value: k, label: t(`siteOps.hse.kinds.${k}`) }))
            },
            {
              columnId: 'severity',
              label: t('siteOps.hse.fields.severity'),
              options: severities.map((s) => ({ value: s, label: t(`siteOps.severity.${s}`) }))
            }
          ]}
          emptyState={
            <EmptyState
              icon={ShieldCheckIcon}
              title={t('siteOps.hse.noIncidents')}
              description={t('siteOps.hse.noIncidentsBody')}
            />
          }
        />
      ) : tab === 'talks' ? (
        <DataTable<ToolboxTalk>
          data={talkRows}
          columns={talkColumns}
          getRowId={rowId}
          isLoading={talks.isLoading}
          isError={talks.isError}
          onRetry={() => void talks.refetch()}
          exportName="toolbox-talks"
          exportTitle={t('siteOps.hse.tabs.talks')}
          initialSorting={[{ id: 'date', desc: true }]}
          emptyState={<EmptyState icon={MegaphoneIcon} title={t('siteOps.hse.noTalks')} />}
        />
      ) : (
        <DataTable<PermitToWork>
          data={permitRows}
          columns={permitColumns}
          getRowId={rowId}
          isLoading={permitList.isLoading}
          isError={permitList.isError}
          onRetry={() => void permitList.refetch()}
          onRowClick={permitView.open}
          exportName="permits-to-work"
          exportTitle={t('siteOps.hse.tabs.permits')}
          initialSorting={[{ id: 'validFrom', desc: true }]}
          filters={[
            {
              columnId: 'type',
              label: t('siteOps.hse.fields.permitType'),
              options: permitTypes.map((p) => ({ value: p, label: t(`siteOps.hse.permitTypes.${p}`) }))
            },
            {
              columnId: 'state',
              label: t('siteOps.common.status'),
              options: (['requested', 'approved', 'active', 'expired', 'rejected', 'closed'] as const).map((s) => ({
                value: s,
                label: t(`siteOps.status.${s}`)
              }))
            }
          ]}
          emptyState={<EmptyState icon={FileWarningIcon} title={t('siteOps.hse.noPermits')} />}
        />
      )}

      <RecordDetails
        open={viewing !== null}
        onClose={incidentView.close}
        title={viewing ? `${viewing.code} · ${t(`siteOps.hse.kinds.${viewing.kind}`)}` : ''}
        subtitle={viewing && <SiteStatusBadge status={viewing.status} />}
        actions={
          viewing && (canEditIncident(viewing) || canCloseIncident(viewing)) ? incidentActions(viewing) : undefined
        }
        fields={
          viewing
            ? [
                { label: t('siteOps.common.project'), value: projectLabel(viewing.projectId), full: true },
                { label: t('siteOps.hse.col.occurred'), value: when(viewing.occurredAt) },
                { label: t('siteOps.hse.fields.severity'), value: <SeverityBadge severity={viewing.severity} /> },
                { label: t('siteOps.hse.fields.location'), value: viewing.location },
                {
                  label: t('siteOps.hse.col.injuredLost'),
                  value: `${f.number(viewing.personsInjured)} · ${f.number(viewing.lostDays)}`
                },
                { label: t('siteOps.hse.fields.description'), value: viewing.description, full: true },
                { label: t('siteOps.hse.fields.immediateAction'), value: viewing.immediateAction, full: true },
                { label: t('siteOps.hse.fields.rootCause'), value: viewing.rootCause, full: true },
                { label: t('siteOps.hse.fields.correctiveAction'), value: viewing.correctiveAction, full: true },
                {
                  label: t('siteOps.hse.col.reportedBy'),
                  value: `${nameOf(viewing.reportedBy)} · ${when(viewing.reportedAt)}`
                },
                {
                  label: t('siteOps.hse.col.closedBy'),
                  value: viewing.closedBy ? `${nameOf(viewing.closedBy)} · ${when(viewing.closedAt ?? '')}` : undefined
                }
              ]
            : []
        }
      >
        <section>
          <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('siteOps.hse.history')}</h3>
          <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
            {viewing?.history.map((h, i) => (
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

      <RecordDetails
        open={permit !== null}
        onClose={permitView.close}
        title={permit ? `${permit.code} · ${t(`siteOps.hse.permitTypes.${permit.type}`)}` : ''}
        subtitle={permit && <SiteStatusBadge status={permitState(permit, now)} />}
        actions={permit && (canDecide(permit) || canClosePermit(permit)) ? permitActions(permit) : undefined}
        fields={
          permit
            ? [
                { label: t('siteOps.common.project'), value: projectLabel(permit.projectId), full: true },
                { label: t('siteOps.hse.fields.workDescription'), value: permit.description, full: true },
                { label: t('siteOps.hse.col.validFrom'), value: when(permit.validFrom) },
                { label: t('siteOps.hse.col.validTo'), value: when(permit.validTo) },
                {
                  label: t('siteOps.hse.col.requestedBy'),
                  value: `${nameOf(permit.requestedBy)} · ${when(permit.requestedAt)}`
                },
                {
                  label: t('siteOps.hse.col.decidedBy'),
                  value: permit.decidedBy ? `${nameOf(permit.decidedBy)} · ${when(permit.decidedAt ?? '')}` : undefined
                },
                ...(permit.rejectionReason
                  ? [{ label: t('siteOps.hse.rejectionReason'), value: permit.rejectionReason, full: true }]
                  : []),
                ...(permit.closedBy
                  ? [
                      {
                        label: t('siteOps.hse.col.closedBy'),
                        value: `${nameOf(permit.closedBy)} · ${when(permit.closedAt ?? '')}`
                      },
                      { label: t('siteOps.common.note'), value: permit.closingNote }
                    ]
                  : []),
                ...(permitState(permit, now) === 'requested' && permit.requestedBy === user.id && may('decidePermit')
                  ? [{ label: t('siteOps.hse.decision'), value: t('siteOps.hse.ownPermit'), full: true }]
                  : [])
              ]
            : []
        }
      />

      <FormDialog
        key={incidentForm ? `incident-${editing?.id ?? 'new'}` : 'incident-closed'}
        open={incidentForm !== null}
        onClose={() => setIncidentForm(null)}
        size="lg"
        title={editing ? t('siteOps.hse.investigateTitle', { code: editing.code }) : t('siteOps.hse.reportIncident')}
        description={editing ? projectLabel(editing.projectId) : t('siteOps.hse.reportHint')}
        submitLabel={t('common.save')}
        busy={report.isPending || update.isPending}
        serverError={editing ? update.error : report.error}
        schema={incidentFormSchema}
        initial={incidentInitial}
        fields={incidentFields}
        onSubmit={(v) => {
          const details = {
            occurredAt: dubaiInstant(v.date, v.time),
            kind: v.kind,
            severity: v.severity,
            location: v.location,
            description: v.description,
            personsInjured: v.personsInjured,
            lostDays: v.lostDays,
            immediateAction: v.immediateAction || undefined,
            rootCause: v.rootCause || undefined,
            correctiveAction: v.correctiveAction || undefined
          };
          const after = done(editing ? 'common.updated' : 'siteOps.hse.toast.reported', () => setIncidentForm(null));
          if (editing) update.mutate({ id: editing.id, ...details }, after);
          else report.mutate({ projectId: v.projectId ?? '', ...details }, after);
        }}
      />
      <ConfirmDialog
        open={closingIncident !== null}
        onClose={() => setClosingIncident(null)}
        tone="primary"
        title={t('siteOps.hse.closeTitle', { code: closingIncident?.code ?? '' })}
        description={t('siteOps.hse.closeBody')}
        confirmLabel={t('siteOps.hse.closeIncident')}
        onConfirm={() => {
          const target = closingIncident;
          setClosingIncident(null);
          if (target) closeIncident.mutate({ id: target.id }, done('siteOps.hse.toast.closed'));
        }}
      />
      <FormDialog
        key={talkForm ? 'talk-open' : 'talk-closed'}
        open={talkForm}
        onClose={() => setTalkForm(false)}
        title={t('siteOps.hse.recordTalk')}
        submitLabel={t('common.save')}
        busy={recordTalk.isPending}
        serverError={recordTalk.error}
        schema={toolboxTalkSchema}
        initial={{ projectId, date: today, conductedBy: user.id, durationMinutes: '15' }}
        fields={[
          {
            name: 'projectId',
            label: t('siteOps.common.project'),
            type: 'select',
            required: true,
            full: true,
            options: projectOptions
          },
          { name: 'date', label: t('siteOps.common.date'), type: 'date', required: true },
          {
            name: 'conductedBy',
            label: t('siteOps.hse.fields.conductedBy'),
            type: 'select',
            required: true,
            options: staff
          },
          { name: 'topic', label: t('siteOps.hse.fields.topic'), required: true, full: true },
          { name: 'attendees', label: t('siteOps.hse.fields.attendees'), type: 'quantity', required: true },
          {
            name: 'durationMinutes',
            label: t('siteOps.hse.fields.durationMinutes'),
            type: 'quantity',
            required: true
          },
          { name: 'notes', label: t('siteOps.common.note'), type: 'textarea' }
        ]}
        onSubmit={(v) =>
          recordTalk.mutate(
            { ...v, notes: v.notes || undefined },
            done('common.created', () => setTalkForm(false))
          )
        }
      />
      <FormDialog
        key={permitForm ? 'permit-open' : 'permit-closed'}
        open={permitForm}
        onClose={() => setPermitForm(false)}
        size="lg"
        title={t('siteOps.hse.requestPermit')}
        description={t('siteOps.hse.permitHint')}
        submitLabel={t('siteOps.hse.sendRequest')}
        busy={request.isPending}
        serverError={request.error}
        schema={permitSchema}
        initial={{ projectId, fromDate: today, fromTime: '07:00', toDate: today, toTime: '17:00' }}
        fields={[
          {
            name: 'projectId',
            label: t('siteOps.common.project'),
            type: 'select',
            required: true,
            full: true,
            options: projectOptions
          },
          {
            name: 'type',
            label: t('siteOps.hse.fields.permitType'),
            type: 'select',
            required: true,
            full: true,
            options: permitTypes.map((p) => ({ value: p, label: t(`siteOps.hse.permitTypes.${p}`) }))
          },
          {
            name: 'description',
            label: t('siteOps.hse.fields.workDescription'),
            type: 'textarea',
            required: true
          },
          { name: 'fromDate', label: t('siteOps.hse.fields.fromDate'), type: 'date', required: true },
          {
            name: 'fromTime',
            label: t('siteOps.hse.fields.fromTime'),
            required: true,
            hint: t('siteOps.hse.fields.timeHint')
          },
          { name: 'toDate', label: t('siteOps.hse.fields.toDate'), type: 'date', required: true },
          {
            name: 'toTime',
            label: t('siteOps.hse.fields.toTime'),
            required: true,
            hint: t('siteOps.hse.fields.timeHint')
          }
        ]}
        onSubmit={(v) =>
          request.mutate(
            {
              projectId: v.projectId,
              type: v.type,
              description: v.description,
              validFrom: dubaiInstant(v.fromDate, v.fromTime),
              validTo: dubaiInstant(v.toDate, v.toTime)
            },
            done('siteOps.hse.toast.requested', () => setPermitForm(false))
          )
        }
      />
      <FormDialog
        key={rejecting ? `reject-${rejecting.id}` : 'reject-closed'}
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t('siteOps.hse.rejectTitle', { code: rejecting?.code ?? '' })}
        submitLabel={t('siteOps.hse.reject')}
        submitTone="danger"
        busy={decide.isPending}
        serverError={decide.error}
        schema={reasonSchema}
        fields={[{ name: 'reason', label: t('siteOps.hse.rejectionReason'), type: 'textarea', required: true }]}
        onSubmit={(v) =>
          rejecting &&
          decide.mutate(
            { id: rejecting.id, approve: false, reason: v.reason },
            done('siteOps.hse.toast.rejected', () => setRejecting(null))
          )
        }
      />
      <FormDialog
        key={closingPermit ? `close-${closingPermit.id}` : 'close-closed'}
        open={closingPermit !== null}
        onClose={() => setClosingPermit(null)}
        title={t('siteOps.hse.closePermitTitle', { code: closingPermit?.code ?? '' })}
        description={t('siteOps.hse.closePermitHint')}
        submitLabel={t('siteOps.hse.closePermit')}
        busy={closePermit.isPending}
        serverError={closePermit.error}
        schema={closePermitSchema}
        fields={[{ name: 'note', label: t('siteOps.common.note'), type: 'textarea' }]}
        onSubmit={(v) =>
          closingPermit &&
          closePermit.mutate(
            { id: closingPermit.id, note: v.note || undefined },
            done('siteOps.hse.toast.permitClosed', () => setClosingPermit(null))
          )
        }
      />
    </div>
  );
}
