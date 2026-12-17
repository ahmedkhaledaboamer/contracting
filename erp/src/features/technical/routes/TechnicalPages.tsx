import type { ReportMaterial } from '../../../types/backoffice';
import { siteReportTypes, type SiteReportType } from '../../../types/operations';
import { MaterialRows } from '../../service/components/ReportParts';
import { SignaturePad } from '../../../components/ui/SignaturePad';
import { useMemo, useState } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/api/errorText';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  CameraIcon,
  ClipboardListIcon,
  ImagePlusIcon,
  ListChecksIcon,
  PackagePlusIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  TriangleAlertIcon
} from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import {
  overBoqReasons,
  type OverBoqReason,
  taskStatuses,
  teamRoles,
  type Checklist,
  type MaterialKit,
  type MaterialLine,
  type MaterialRequest,
  type Project,
  type RequestPriority,
  type SiteReport,
  type Snag,
  type TaskStatus,
  type TechTask
} from '../../../types/operations';
import { mayCall } from '../../../lib/accessPolicy';
import { seesOnlyOwnTasks } from '../../../lib/permissions';

import { systemById } from '../../../config/systems';

import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { daysFromNow, currentTime } from '../../../lib/dates';
import { projectProgress, systemProgress } from '../../../utils/projects';
import { Avatar } from '../../../components/ui/Avatar';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { KanbanBoard } from '../../../components/ui/KanbanBoard';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { NumberInput, QuantityInput } from '../../../components/ui/NumberInput';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Tabs } from '../../../components/ui/Tabs';
import { cn } from '../../../lib/cn';
import {
  useChecklists,
  useMaterialRequests,
  useProjects,
  useSiteReports,
  useSnags,
  useTasks,
  useWastePercents
} from '../../operations/api';
import { useChainProgress } from '../../operations/chainLinks';
import { useOnChange } from '../../../hooks/useOnChange';
import { readPhotos } from '../../../utils/readPhotos';
import { checkSrfAnswers } from '../../procurement/srfFormRules';
import { SrfFormFields, type SrfAnswers } from '../components/SrfFormFields';
import { useRequestForms } from '../useRequestForms';
import { page } from '../../../lib/layout';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { taskKeys, snagKeys } from '../../../lib/api/queryKeys';
import { technicalRepository } from '../../../features/technical/repository';
import { projectsRepository } from '../../../features/projects/repository';
import { qcRejectReasonSchema } from '../../projects/schemas';
import { PlannedVsActualTable } from '../../projects/components/PlannedVsActual';
import { useVarianceText } from '../../projects/useVarianceText';
import { finishVariance } from '../../projects/delays';
import { teamBlocker } from '../../projects/team';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { isTaskOverdue, matchesTaskSearch, parseTasksSearch } from '../../../lib/drilldownSearch';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import {
  useClientById,
  useEmployeeById,
  useProjectCode,
  usePurchaseOrderList,
  usePurchaseRequestList,
  useTeams
} from '../../../hooks/useLookups';
import {
  checkItemSchema,
  materialRequestQuantitySchema,
  siteReportNumbersSchema,
  snagEditSchema,
  snagSchema,
  techTaskEditSchema,
  techTaskSchema
} from '../schemas';
import { boqRemaining, overBoq } from '../../procurement/boqCover';
import { wastePercentFor } from '../../procurement/waste';
import { useSettings } from '../../../hooks/useLookups';
import { MaterialKits } from '../components/MaterialKits';
import { SiteIssuesCard } from '../components/SiteIssuesCard';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import {
  ChecklistDetails,
  MaterialRequestDetails,
  SiteReportDetails,
  SnagDetails,
  TaskDetails
} from '../components/TechnicalRecordDetails';

const live = (p: Project) => p.status !== 'completed' && p.status !== 'onHold';

export function TeamPage() {
  const employeeById = useEmployeeById();
  const { teamByRole } = useTeams();
  const { t } = useTranslation();
  const f = useFormat();
  const { data, isLoading, isError, refetch } = useTasks();
  const open = (id: string) => (data ?? []).filter((x) => x.assigneeId === id && x.status !== 'done').length;
  return (
    <div className={page}>
      <PageHeader title={t('tech.team.title')} description={t('tech.team.subtitle')} />
      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <Skeleton className="h-[420px] rounded-xl" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {teamRoles.map((role) => (
            <Card key={role}>
              <CardHeader
                title={t(`tech.team.${role}`)}
                subtitle={t('tech.team.members', { n: f.number(teamByRole[role].length) })}
              />
              <ul className="space-y-2 px-5 pb-4">
                {teamByRole[role].map((id) => {
                  const e = employeeById(id);
                  return (
                    <li key={id}>
                      <Link
                        to="/technical/tasks"
                        search={{ assignee: id, status: 'open' }}
                        className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1 hover:bg-surface-2"
                      >
                        <Avatar name={f.l(e?.name)} seed={id} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{f.l(e?.name)}</span>
                          <span className="block truncate text-[11px] text-fg-subtle">{f.l(e?.title)}</span>
                        </span>
                        {open(id) > 0 && <Badge>{f.number(open(id))}</Badge>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function SheetsPage() {
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Project>();
  const { data, isLoading, isError, refetch } = useProjects();
  const tests = useChecklists();
  const mrs = useMaterialRequests();
  const [openId, setOpenId] = useRecordParam();
  const rows = useMemo(() => (data ?? []).filter((p) => p.status !== 'planning' || p.caseId), [data]);
  const p = (data ?? []).find((x) => x.id === openId || x.code === openId) ?? null;
  const items = p
    ? (tests.data ?? []).filter((c) => c.projectId === p.id && c.kind === 'testing').flatMap((c) => c.items)
    : [];
  const mr = p ? (mrs.data ?? []).find((m) => m.projectId === p.id) : undefined;

  const columns = useMemo<ColumnDef<Project>[]>(
    () => [
      k.code(t('tech.sheet.number'), (r) => r.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.title), true),
      k.employee('engineer', t('projects.engineer'), (r) => r.engineerId),
      k.number('techs', t('tech.sheet.technicians'), (r) => r.technicianIds.length),
      k.date('end', t('tech.sheet.schedule'), (r) => r.endDate),
      k.progress('install', t('tech.sheet.install'), (r) => projectProgress(r)),
      k.status('status', t('tech.sheet.handover'), (r) => r.status)
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader title={t('tech.sheet.title')} description={t('tech.sheet.subtitle')} />
      <DataTable<Project>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="technical-sheets"
        exportTitle={t('tech.sheet.title')}
        canExport={can('technical', 'export')}
        searchPlaceholder={t('projects.search')}
        onRowClick={(r) => setOpenId(r.id)}
        emptyState={<EmptyState icon={ClipboardListIcon} title={t('tech.sheet.emptyTitle')} />}
      />

      <RecordDetails
        open={openId !== null && !isLoading}
        onClose={() => setOpenId(null)}
        title={p ? `${p.code} · ${f.l(p.title)}` : t('records.details')}
        subtitle={p ? f.l(clientById(p.clientId)?.name) : undefined}
        fields={[]}
        links={p ? [{ label: t('tech.mr.openProject'), to: `/projects/${p.id}` }] : undefined}
      >
        {!p && <p className="text-[13px] text-fg-muted">{t('records.notFound')}</p>}
        {p && (
          <div className="space-y-4 text-[13px]">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-fg-subtle">{t('projects.engineer')}</dt>
                <dd className="font-medium">{f.l(employeeById(p.engineerId)?.name)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('tech.sheet.technicians')}</dt>
                <dd className="font-medium">
                  {p.technicianIds.map((id) => f.l(employeeById(id)?.name)).join(f.isRtl ? '، ' : ', ')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('tech.sheet.schedule')}</dt>
                <dd className="font-medium">
                  {f.date(p.startDate)} – {f.date(p.endDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('tech.sheet.materials')}</dt>
                <dd className="font-medium">
                  {t('projects.lines', { n: f.number(p.boqItems.length) })} ·{' '}
                  {mr ? <StatusBadge status={mr.status} /> : t('tech.sheet.noMr')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('tech.sheet.testing')}</dt>
                <dd className="font-medium tabular-nums">
                  {f.number(items.filter((i) => i.state === 'pass').length)} / {f.number(items.length)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">{t('tech.sheet.handover')}</dt>
                <dd>
                  <StatusBadge status={p.status} />
                </dd>
              </div>
            </dl>
            <div>
              <p className="mb-2 text-xs text-fg-subtle">{t('tech.sheet.install')}</p>
              <ul className="space-y-2">
                {p.systems.map((s) => (
                  <li key={s}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-fg-muted">{f.l(systemById[s].label)}</span>
                      <span className="tabular-nums">{f.percent(systemProgress(p, s))}</span>
                    </div>
                    <ProgressBar value={systemProgress(p, s)} label={f.l(systemById[s].label)} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </RecordDetails>
    </div>
  );
}

export function TasksPage() {
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const { fieldTeam } = useTeams();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const { data, isLoading, isError, refetch } = useTasks();
  const projects = useProjects();
  const drill = useDrilldownSearch(parseTasksSearch);
  const project = drill.search.project ?? 'all';
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TechTask | null>(null);
  const [view, setView] = useState<'board' | 'plan'>('board');
  // `?open=` (a card click, a notification) or `?task=` (a drill-down link) opens that task's details.
  const [openId, setOpen] = useRecordParam();
  const [dismissed, setDismissed] = useState<string>();
  const drillTask = drill.search.task !== dismissed ? drill.search.task : undefined;
  const shownTask = openId ?? drillTask ?? null;
  const closeTask = () => {
    setDismissed(drill.search.task);
    if (openId) setOpen(null);
  };
  const canCreate = can('technical', 'create');
  const canEditTask = can('technical', 'edit');
  usePendingForm('task', () => {
    if (canCreate) setAdding(true);
  });
  const variance = useVarianceText();
  const move = useCommand(technicalRepository.moveTask, undefined, {
    optimistic: [
      optimistic<TechTask[], { id: string; status: TaskStatus }>(taskKeys.list(), (rows, { id, status }) =>
        rows.map((x) => (x.id === id ? { ...x, status } : x))
      )
    ]
  });
  const add = useCommand(technicalRepository.createTask);
  const own = seesOnlyOwnTasks(role);
  const nowMs = useMemo(() => currentTime(), []);
  const rows = (data ?? []).filter(
    (x) => (!own || x.assigneeId === user.id) && matchesTaskSearch(x, drill.search, nowMs)
  );
  const active = (projects.data ?? []).filter(live);
  const overdue = (x: TechTask) => isTaskOverdue(x, currentTime());
  const { status, assignee, overdue: overdueOnly, delayed, task } = drill.search;
  const chips: FilterChip[] = [
    ...(task ? [{ key: 'task', label: t('drill.task'), value: task }] : []),
    ...(status ? [{ key: 'status', label: t('drill.status'), value: t(`tech.tasks.${status}`) }] : []),
    ...(drill.search.project
      ? [{ key: 'project', label: t('drill.project'), value: codeOf(drill.search.project) || drill.search.project }]
      : []),
    ...(assignee
      ? [{ key: 'assignee', label: t('drill.assignee'), value: f.l(employeeById(assignee)?.name) || assignee }]
      : []),
    ...(overdueOnly ? [{ key: 'overdue', label: t('drill.due'), value: t('drill.overdue') }] : []),
    ...(delayed ? [{ key: 'delayed', label: t('drill.finish'), value: t('drill.delayed') }] : [])
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('tech.tasks.title')}
        description={own ? t('tech.tasks.subtitleOwn') : t('tech.tasks.subtitle')}
        actions={
          <>
            {!own && (
              <Select
                aria-label={t('projects.pick')}
                value={project}
                className="h-8 w-60 text-[13px]"
                onChange={(e) => drill.update({ project: e.target.value === 'all' ? undefined : e.target.value })}
              >
                <option value="all">{t('tech.tasks.allProjects')}</option>
                {active.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code}
                  </option>
                ))}
              </Select>
            )}
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={canCreate ? undefined : t('common.noPermission')}
            >
              {t('tech.tasks.new')}
            </Button>
          </>
        }
      />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'status')} onClear={drill.clear} />

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-96 w-[280px] rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={ListChecksIcon}
            title={t('tech.tasks.emptyTitle')}
            description={t('tech.tasks.emptyBody')}
          />
        </Card>
      ) : (
        <>
          <Tabs<'board' | 'plan'>
            value={view}
            onChange={setView}
            tabs={[
              { id: 'board', label: t('tech.tasks.boardView') },
              { id: 'plan', label: t('projects.plan.title') }
            ]}
          />
          {view === 'plan' ? (
            <Card className="overflow-hidden">
              <PlannedVsActualTable tasks={rows} showProject />
            </Card>
          ) : (
            <KanbanBoard<TechTask, TaskStatus>
              columns={taskStatuses.map((s) => ({ id: s, label: t(`tech.tasks.${s}`) }))}
              items={rows}
              getId={(x) => x.id}
              getColumn={(x) => x.status}
              canMove={can('technical', 'edit')}
              onMove={(x, status) =>
                move.mutate({ id: x.id, status }, { onError: (e) => toast.error(errorText(t, e)) })
              }
              renderCard={(x) => {
                const e = employeeById(x.assigneeId);
                return (
                  // A click anywhere on the card opens it; the task code button is the keyboard route.
                  // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
                  <article
                    className="cursor-pointer rounded-lg border border-line bg-surface p-3 shadow-card"
                    onClick={() => setOpen(x.id)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        className="font-mono text-[10.5px] text-fg-subtle hover:text-accent hover:underline"
                        aria-label={t('recTech.openTask', { code: x.code })}
                        onPointerDown={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(x.id);
                        }}
                      >
                        {x.code} · {codeOf(x.projectId)}
                      </button>
                      <span className="flex items-center gap-1">
                        <StatusBadge status={x.priority} />
                        {canEditTask && (
                          <Button
                            size="iconSm"
                            variant="ghost"
                            aria-label={t('opsForms.task.edit')}
                            onPointerDown={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditing(x);
                            }}
                          >
                            <PencilIcon />
                          </Button>
                        )}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-medium leading-snug">{f.l(x.title)}</p>
                    <p className="mt-0.5 text-xs text-fg-muted">{f.l(systemById[x.system].label)}</p>
                    <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-[11px]">
                      <span className={overdue(x) ? 'font-medium text-danger' : 'text-fg-subtle'}>
                        {f.date(x.due, 'short')}
                        {(finishVariance(x) ?? 0) > 0 && <> · {variance(finishVariance(x))}</>}
                      </span>
                      <Avatar name={f.l(e?.name)} seed={e?.id} size="xs" />
                    </div>
                  </article>
                );
              }}
            />
          )}
        </>
      )}
      <FormDialog
        schema={techTaskSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('tech.tasks.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          { name: 'title', label: t('tech.tasks.titleField'), required: true, full: true },
          {
            name: 'projectId',
            label: t('projects.pick'),
            type: 'select',
            required: true,
            options: active.map((p) => ({
              value: p.id,
              label: teamBlocker(p) ? `${p.code} · ${t('projects.teamGate.title')}` : p.code,
              disabled: Boolean(teamBlocker(p))
            }))
          },
          // Each project's phases, shown while that project is the one picked.
          ...active.map((p) => ({
            name: `phase_${p.id}`,
            label: t('opsForms.task.phase'),
            type: 'select' as const,
            showWhen: (v: Record<string, string | string[]>) => v.projectId === p.id,
            options: [
              { value: '', label: t('opsForms.task.noPhase') },
              ...p.phases.map((x) => ({ value: x.id, label: f.l(x.name) }))
            ]
          })),
          {
            name: 'assigneeId',
            label: t('tech.tasks.assignee'),
            type: 'select',
            required: true,
            options: fieldTeam.map((id) => ({ value: id, label: f.l(employeeById(id)?.name) }))
          },
          {
            name: 'priority',
            label: t('design.col.priority'),
            type: 'select',
            required: true,
            options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          { name: 'due', label: t('design.col.due'), type: 'date', required: true }
        ]}
        onSubmit={(v) => {
          const p = active.find((x) => x.id === v.projectId);
          add.mutate(
            {
              title: { en: v.title, ar: v.title },
              projectId: v.projectId,
              system: p?.systems[0] ?? 'concrete',
              phaseId: (v[`phase_${v.projectId}`] as string | undefined) || undefined,
              assigneeId: v.assigneeId,
              priority: v.priority,
              status: 'todo',
              due: new Date(v.due).toISOString(),
              plannedStart: new Date(currentTime()).toISOString(),
              plannedFinish: new Date(v.due).toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          );
        }}
      />
      <TaskDetails
        id={editing ? null : shownTask}
        onClose={closeTask}
        onEdit={canEditTask ? (x) => setEditing(x) : undefined}
      />
      <TaskEditDialog task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

const day = (iso?: string) => (iso ? iso.slice(0, 10) : '');

/** Edits a task: title, assignee, priority, dates and the material / purchase records it waits for. */
function TaskEditDialog({ task, onClose }: { task: TechTask | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const { fieldTeam } = useTeams();
  const mrs = useMaterialRequests();
  const prs = usePurchaseRequestList();
  const pos = usePurchaseOrderList();
  const save = useCommand(technicalRepository.updateTask);
  const projectId = task?.projectId;
  const phases = useProjects().data?.find((p) => p.id === projectId)?.phases ?? [];
  const none = { value: '', label: t('opsForms.task.noLink') };
  const assignees = Array.from(new Set([...fieldTeam, ...(task ? [task.assigneeId] : [])]));
  return (
    <FormDialog
      key={task?.id ?? 'none'}
      schema={techTaskEditSchema}
      serverError={save.error}
      open={task !== null}
      onClose={onClose}
      title={t('opsForms.task.edit')}
      description={task?.code}
      submitLabel={t('common.save')}
      busy={save.isPending}
      initial={
        task
          ? {
              title: f.l(task.title),
              phaseId: task.phaseId ?? '',
              assigneeId: task.assigneeId,
              priority: task.priority,
              plannedStart: day(task.plannedStart ?? task.due),
              due: day(task.due),
              materialRequestId: task.materialRequestId ?? '',
              purchaseRequestId: task.purchaseRequestId ?? '',
              purchaseOrderId: task.purchaseOrderId ?? ''
            }
          : undefined
      }
      fields={[
        { name: 'title', label: t('tech.tasks.titleField'), required: true, full: true },
        {
          name: 'phaseId',
          label: t('opsForms.task.phase'),
          type: 'select',
          options: [
            { value: '', label: t('opsForms.task.noPhase') },
            ...phases.map((x) => ({ value: x.id, label: f.l(x.name) }))
          ]
        },
        {
          name: 'assigneeId',
          label: t('tech.tasks.assignee'),
          type: 'select',
          required: true,
          options: assignees.map((id) => ({ value: id, label: f.l(employeeById(id)?.name) }))
        },
        {
          name: 'priority',
          label: t('design.col.priority'),
          type: 'select',
          required: true,
          options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
        },
        { name: 'plannedStart', label: t('projects.plan.plannedStart'), type: 'date', required: true },
        { name: 'due', label: t('design.col.due'), type: 'date', required: true },
        {
          name: 'materialRequestId',
          label: t('chain.mr'),
          type: 'select',
          options: [
            none,
            ...(mrs.data ?? []).filter((m) => m.projectId === projectId).map((m) => ({ value: m.id, label: m.code }))
          ]
        },
        {
          name: 'purchaseRequestId',
          label: t('chain.pr'),
          type: 'select',
          options: [none, ...prs.filter((r) => r.projectId === projectId).map((r) => ({ value: r.id, label: r.code }))]
        },
        {
          name: 'purchaseOrderId',
          label: t('chain.po'),
          type: 'select',
          options: [none, ...pos.filter((o) => o.projectId === projectId).map((o) => ({ value: o.id, label: o.code }))]
        }
      ]}
      onSubmit={(v) =>
        task &&
        save.mutate(
          { id: task.id, ...v },
          {
            onSuccess: () => {
              toast.success(t('common.updated'));
              onClose();
            },
            onError: (e) => toast.error(errorText(t, e))
          }
        )
      }
    />
  );
}

const blankReport = {
  projectId: '',
  summary: '',
  crew: 4,
  hours: 8,
  photos: [] as string[],
  type: 'daily' as SiteReportType,
  materials: [] as ReportMaterial[],
  signedBy: '',
  signature: ''
};

export function SiteReportsPage() {
  const codeOf = useProjectCode();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<SiteReport>();
  const { data, isLoading, isError, refetch } = useSiteReports();
  const projects = useProjects();
  const add = useCommand(technicalRepository.addReport);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(blankReport);
  const [openId, setOpen] = useRecordParam();
  const active = (projects.data ?? []).filter(live);

  const columns = useMemo<ColumnDef<SiteReport>[]>(
    () => [
      k.code(t('tech.reports.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.date('date', t('tech.reports.date'), (r) => r.date),
      k.label(
        'type',
        t('tech.reports.type'),
        (r) => r.type ?? 'daily',
        (r) => t(`tech.reports.types.${r.type ?? 'daily'}`)
      ),
      k.text('summary', t('tech.reports.summary'), (r) => f.l(r.summary)),
      k.label(
        'review',
        t('finance.inv.status'),
        (r) => r.review?.status ?? '',
        (r) => (r.review ? t(`svc.report.status.${r.review.status}`) : '—')
      ),
      k.number('crew', t('tech.reports.crew'), (r) => r.crew),
      k.employee('author', t('tech.reports.author'), (r) => r.authorId),
      k.number('photos', t('tech.reports.photos'), (r) => r.photos.length)
    ],

    [k, f, t, codeOf]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('tech.reports.title')}
        description={t('tech.reports.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<CameraIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('technical', 'edit') ? undefined : t('common.noPermission')}
          >
            {t('tech.reports.new')}
          </Button>
        }
      />

      <DataTable<SiteReport>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="site-reports"
        exportTitle={t('tech.reports.title')}
        canExport={can('technical', 'export')}
        searchPlaceholder={t('tech.reports.search')}
        initialSorting={[{ id: 'date', desc: true }]}
        onRowClick={(r) => setOpen(r.id)}
        emptyState={
          <EmptyState
            icon={CameraIcon}
            title={t('tech.reports.emptyTitle')}
            description={t('tech.reports.emptyBody')}
          />
        }
      />
      <SiteReportDetails id={openId} onClose={() => setOpen(null)} />

      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title={t('tech.reports.new')}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={add.isPending}
              disabled={
                !form.projectId || !form.summary.trim() || Boolean(form.signature) !== Boolean(form.signedBy.trim())
              }
              onClick={() =>
                add.mutate(
                  {
                    projectId: form.projectId,
                    authorId: user.id,
                    date: new Date().toISOString(),
                    summary: { en: form.summary, ar: form.summary },
                    crew: form.crew,
                    hours: form.hours,
                    photos: form.photos,
                    type: form.type,
                    materials: form.materials.filter((m) => m.name.trim() && m.qty > 0),
                    signedBy: form.signature ? form.signedBy.trim() : undefined,
                    signature: form.signature || undefined
                  },
                  {
                    onSuccess: () => {
                      toast.success(t('common.created'));
                      setForm(blankReport);
                      setAdding(false);
                    },
                    onError: (e) => toast.error(errorText(t, e))
                  }
                )
              }
            >
              {t('common.add')}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('projects.pick')} htmlFor="sr-project" required className="sm:col-span-2">
            <Select
              id="sr-project"
              value={form.projectId}
              onChange={(e) => setForm((s) => ({ ...s, projectId: e.target.value }))}
            >
              <option value="">{t('common.choose')}</option>
              {active.map((p) => (
                <option key={p.id} value={p.id} disabled={Boolean(teamBlocker(p))}>
                  {p.code} · {f.l(p.title)}
                  {teamBlocker(p) ? ` · ${t('projects.teamGate.title')}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('tech.reports.crew')} htmlFor="sr-crew">
            <QuantityInput
              id="sr-crew"
              min={1}
              max={100}
              step={1}
              value={String(form.crew)}
              onChange={(value) => {
                const parsed = siteReportNumbersSchema.shape.crew.safeParse(value);
                if (parsed.success) setForm((s) => ({ ...s, crew: parsed.data }));
              }}
            />
          </Field>
          <Field label={t('tech.reports.hours')} htmlFor="sr-hours">
            <NumberInput
              id="sr-hours"
              min={0.5}
              max={24}
              step={0.5}
              decimals={1}
              value={String(form.hours)}
              onChange={(value) => {
                const parsed = siteReportNumbersSchema.shape.hours.safeParse(value);
                if (parsed.success) setForm((s) => ({ ...s, hours: parsed.data }));
              }}
            />
          </Field>
          <Field label={t('tech.reports.type')} htmlFor="sr-type" className="sm:col-span-2">
            <Select
              id="sr-type"
              value={form.type}
              onChange={(e) => setForm((s) => ({ ...s, type: e.target.value as SiteReportType }))}
            >
              {siteReportTypes.map((v) => (
                <option key={v} value={v}>
                  {t(`tech.reports.types.${v}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('tech.reports.summary')} htmlFor="sr-summary" required className="sm:col-span-2">
            <Textarea
              id="sr-summary"
              value={form.summary}
              onChange={(e) => setForm((s) => ({ ...s, summary: e.target.value }))}
            />
          </Field>
          <Field label={t('tech.reports.photos')} className="sm:col-span-2">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line px-3 py-4 text-[13px] text-fg-muted hover:bg-surface-2">
              <ImagePlusIcon className="size-4" />
              {t('tech.reports.addPhotos')}
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) =>
                  void readPhotos(e.target.files).then((list) =>
                    setForm((s) => ({ ...s, photos: [...s.photos, ...list] }))
                  )
                }
              />
            </label>
            {form.photos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {form.photos.map((src, i) => (
                  <img key={i} src={src} alt="" className="size-14 rounded-md object-cover" />
                ))}
              </div>
            )}
          </Field>
          <div className="sm:col-span-2">
            <MaterialRows
              value={form.materials}
              onChange={(materials) => setForm((prev) => ({ ...prev, materials }))}
            />
          </div>
          <Field label={t('tech.reports.signer')} htmlFor="sr-signer" className="sm:col-span-2">
            <Input
              id="sr-signer"
              value={form.signedBy}
              onChange={(e) => setForm((prev) => ({ ...prev, signedBy: e.target.value }))}
            />
          </Field>
          {form.signedBy.trim() && (
            <div className="sm:col-span-2">
              <SignaturePad
                label={t('svc.field.signature')}
                onChange={(data) => setForm((prev) => ({ ...prev, signature: data ?? '' }))}
              />
            </div>
          )}
        </div>
      </Dialog>
    </div>
  );
}

function ChecklistCard({ list, canEdit, onOpen }: { list: Checklist; canEdit: boolean; onOpen: () => void }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const [addingItem, setAddingItem] = useState(false);
  const addItem = useCommand(technicalRepository.addCheckItem);
  const set = useCommand(
    technicalRepository.setCheckItem,
    ({ itemId, state }: { itemId: string; state: Checklist['items'][number]['state'] }) => ({
      id: list.id,
      itemId,
      state
    })
  );
  const passed = list.items.filter((i) => i.state === 'pass').length;
  return (
    <Card>
      <CardHeader
        title={f.l(systemById[list.system].label)}
        subtitle={`${f.l(list.title)} · ${f.l(employeeById(list.inspectorId)?.name)}`}
        action={
          <span className="flex items-center gap-2">
            <Badge tone={passed === list.items.length ? 'success' : 'neutral'}>
              {f.number(passed)} / {f.number(list.items.length)}
            </Badge>
            <Button size="xs" variant="ghost" onClick={onOpen}>
              {list.code}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<PlusIcon />}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
              onClick={() => setAddingItem(true)}
            >
              {t('opsForms.check.add')}
            </Button>
          </span>
        }
      />
      <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
        {list.items.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="min-w-0">{f.l(i.label)}</span>
              {i.mandatory && (
                <Badge tone={i.state === 'pass' ? 'neutral' : 'warning'}>{t('tech.test.mandatory')}</Badge>
              )}
            </span>
            <span className="flex shrink-0 gap-1">
              {(['pass', 'fail'] as const).map((state) => (
                <button
                  key={state}
                  type="button"
                  disabled={!canEdit}
                  aria-pressed={i.state === state}
                  onClick={() =>
                    set.mutate(
                      { itemId: i.id, state: i.state === state ? 'pending' : state },
                      { onError: (e) => toast.error(errorText(t, e)) }
                    )
                  }
                  className={cn(
                    'rounded-md border px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-60',
                    i.state === state
                      ? state === 'pass'
                        ? 'border-success/40 bg-success-soft text-success'
                        : 'border-danger/40 bg-danger-soft text-danger'
                      : 'border-line text-fg-subtle hover:bg-surface-2'
                  )}
                >
                  {t(`tech.test.${state}`)}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <FormDialog
        schema={checkItemSchema}
        serverError={addItem.error}
        open={addingItem}
        onClose={() => setAddingItem(false)}
        title={t('opsForms.check.add')}
        description={`${f.l(systemById[list.system].label)} · ${f.l(list.title)}`}
        submitLabel={t('common.add')}
        busy={addItem.isPending}
        initial={{ label: '', mandatory: 'yes' }}
        fields={[
          { name: 'label', label: t('opsForms.check.label'), required: true, full: true },
          {
            name: 'mandatory',
            label: t('tech.test.mandatory'),
            type: 'select',
            required: true,
            hint: t('opsForms.check.mandatoryHint'),
            options: [
              { value: 'yes', label: t('opsForms.yes') },
              { value: 'no', label: t('opsForms.no') }
            ]
          }
        ]}
        onSubmit={(v) =>
          addItem.mutate(
            { id: list.id, label: v.label, mandatory: v.mandatory === 'yes' },
            {
              onSuccess: () => {
                toast.success(t('opsForms.check.added'));
                setAddingItem(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
    </Card>
  );
}

export function TestingPage() {
  const codeOf = useProjectCode();
  const employeeById = useEmployeeById();
  const { fieldTeam } = useTeams();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role } = usePermission();
  const k = useColumnKit<Snag>();
  const projects = useProjects();
  const { data, isLoading, isError, refetch } = useChecklists();
  const snagQ = useSnags();
  const [tab, setTab] = useState<'testing' | 'qc' | 'snags'>('testing');
  const [id, setId] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingSnag, setEditingSnag] = useState<Snag | null>(null);
  // `?open=` names a checklist (testing or QC) or a snag; the page switches to its tab and project.
  const [openId, setOpen] = useRecordParam();
  const openList = (data ?? []).find((c) => c.id === openId || c.code === openId);
  const openSnag = (snagQ.data ?? []).find((s) => s.id === openId || s.code === openId);
  useOnChange(openList?.id, () => {
    if (!openList) return;
    setId(openList.projectId);
    setTab(openList.kind === 'qc' ? 'qc' : 'testing');
  });
  useOnChange(openSnag?.id, () => {
    if (openSnag) setTab('snags');
  });
  const [rejectingQc, setRejectingQc] = useState(false);
  const add = useCommand(technicalRepository.addSnag);
  const saveSnag = useCommand(technicalRepository.updateSnag);
  const reviewQc = useCommand(projectsRepository.reviewQc);
  const close = useCommand(technicalRepository.setSnagStatus, (id: string) => ({ id, status: 'resolved' as const }), {
    optimistic: [
      optimistic<Snag[], string>(snagKeys.list(), (rows, id) =>
        rows.map((x) => (x.id === id ? { ...x, status: 'resolved' } : x))
      )
    ]
  });
  const canEdit = can('technical', 'edit');
  const withLists = useMemo(
    () => (projects.data ?? []).filter((p) => (data ?? []).some((c) => c.projectId === p.id)),
    [projects.data, data]
  );
  const p = withLists.find((x) => x.id === id) ?? withLists[0];
  const lists = (data ?? []).filter((c) => c.projectId === p?.id && c.kind === (tab === 'qc' ? 'qc' : 'testing'));
  const qcStatus = lists[0]?.reviewStatus ?? 'pending';
  const openMandatory = lists.flatMap((l) => l.items).filter((i) => i.mandatory && i.state !== 'pass').length;
  const qcReason = role !== 'technicalManager' ? t('projects.qc.onlyTechnicalManager') : undefined;
  const approveReason =
    qcReason ?? (openMandatory > 0 ? t('tech.test.mandatoryOpen', { n: openMandatory }) : undefined);

  const columns = useMemo<ColumnDef<Snag>[]>(
    () => [
      k.code(t('tech.snag.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.text('title', t('tech.snag.title'), (r) => f.l(r.title), true),
      k.text('location', t('tech.snag.location'), (r) => f.l(r.location)),
      k.status('severity', t('projects.issue.severity'), (r) => r.severity),
      k.status('status', t('projects.issue.status'), (r) => r.status),
      k.employee('assignee', t('tech.tasks.assignee'), (r) => r.assigneeId),
      k.actions((r) =>
        r.status === 'resolved' ? null : (
          <Button
            size="xs"
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={(e) => {
              e.stopPropagation();
              close.mutate(r.id, { onError: (error) => toast.error(errorText(t, error)) });
            }}
          >
            {t('tech.snag.close')}
          </Button>
        )
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, codeOf, canEdit]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('tech.test.title')}
        description={t('tech.test.subtitle')}
        actions={
          tab === 'snags' ? (
            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabledReason={canEdit ? undefined : t('common.noPermission')}
            >
              {t('tech.snag.new')}
            </Button>
          ) : (
            p && (
              <Select
                aria-label={t('projects.pick')}
                value={p.id}
                className="h-8 w-72 max-w-full text-[13px]"
                onChange={(e) => setId(e.target.value)}
              >
                {withLists.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} · {f.l(x.title)}
                  </option>
                ))}
              </Select>
            )
          )
        }
      />

      <Tabs<'testing' | 'qc' | 'snags'>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'testing', label: t('tech.test.tabTesting') },
          { id: 'qc', label: t('tech.test.tabQc') },
          {
            id: 'snags',
            label: t('tech.test.tabSnags'),
            count: (snagQ.data ?? []).filter((s) => s.status !== 'resolved').length
          }
        ]}
      />

      {tab === 'snags' ? (
        <DataTable<Snag>
          data={snagQ.data ?? []}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={snagQ.isLoading}
          isError={snagQ.isError}
          onRetry={() => void snagQ.refetch()}
          exportName="snag-list"
          exportTitle={t('tech.test.tabSnags')}
          canExport={can('technical', 'export')}
          searchPlaceholder={t('tech.snag.search')}
          onRowClick={(r) => setOpen(r.id)}
          filters={[
            {
              columnId: 'status',
              label: t('projects.issue.status'),
              options: ['open', 'inProgress', 'resolved'].map((v) => ({ value: v, label: t(`status.${v}`) }))
            }
          ]}
          emptyState={<EmptyState icon={TriangleAlertIcon} title={t('tech.snag.emptyTitle')} />}
        />
      ) : isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      ) : lists.length === 0 ? (
        <Card>
          <EmptyState icon={ShieldCheckIcon} title={t('tech.test.emptyTitle')} description={t('tech.test.emptyBody')} />
        </Card>
      ) : (
        <>
          {tab === 'testing' && p && (
            <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t('tech.test.qcApproval')}</p>
                <p className="text-xs text-fg-subtle">{t(`tech.test.review.${qcStatus}`)}</p>
                {qcStatus === 'rejected' && lists[0]?.rejectionReason && (
                  <p className="mt-1 text-xs text-danger">{lists[0].rejectionReason}</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="primary"
                  loading={reviewQc.isPending && reviewQc.variables?.approve === true}
                  disabledReason={approveReason}
                  onClick={() =>
                    reviewQc.mutate(
                      { id: p.id, approve: true },
                      {
                        onSuccess: () => toast.success(t('tech.test.qcApproved')),
                        onError: (error) => toast.error(errorText(t, error))
                      }
                    )
                  }
                >
                  {t('approvals.approve')}
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={reviewQc.isPending}
                  disabledReason={qcReason}
                  onClick={() => setRejectingQc(true)}
                >
                  {t('approvals.reject')}
                </Button>
              </div>
            </Card>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {lists.map((l) => (
              <ChecklistCard key={l.id} list={l} canEdit={canEdit} onOpen={() => setOpen(l.id)} />
            ))}
          </div>
        </>
      )}
      <FormDialog
        schema={qcRejectReasonSchema}
        serverError={reviewQc.error}
        open={rejectingQc}
        onClose={() => setRejectingQc(false)}
        title={t('tech.test.rejectQc')}
        description={p?.code}
        submitLabel={t('approvals.reject')}
        busy={reviewQc.isPending}
        fields={[{ name: 'reason', label: t('approvals.comment'), type: 'textarea', required: true }]}
        onSubmit={({ reason }) =>
          p &&
          reviewQc.mutate(
            { id: p.id, approve: false, reason },
            {
              onSuccess: () => {
                setRejectingQc(false);
                toast.success(t('tech.test.qcRejected'));
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
      <FormDialog
        schema={snagSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('tech.snag.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          { name: 'title', label: t('tech.snag.title'), required: true, full: true },
          {
            name: 'projectId',
            label: t('projects.pick'),
            type: 'select',
            required: true,
            options: (projects.data ?? []).filter(live).map((x) => ({ value: x.id, label: x.code }))
          },
          { name: 'location', label: t('tech.snag.location'), required: true },
          {
            name: 'severity',
            label: t('projects.issue.severity'),
            type: 'select',
            required: true,
            options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            name: 'assigneeId',
            label: t('tech.tasks.assignee'),
            type: 'select',
            required: true,
            options: fieldTeam.map((e) => ({ value: e, label: f.l(employeeById(e)?.name) }))
          }
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              projectId: v.projectId,
              title: { en: v.title, ar: v.title },
              location: { en: v.location, ar: v.location },
              severity: v.severity as Snag['severity'],
              status: 'open',
              assigneeId: v.assigneeId,
              date: new Date().toISOString()
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
      <FormDialog
        key={editingSnag?.id ?? 'none'}
        schema={snagEditSchema}
        serverError={saveSnag.error}
        open={editingSnag !== null}
        onClose={() => setEditingSnag(null)}
        title={t('opsForms.snag.edit')}
        description={editingSnag ? `${editingSnag.code} · ${codeOf(editingSnag.projectId)}` : undefined}
        submitLabel={t('common.save')}
        busy={saveSnag.isPending}
        initial={
          editingSnag
            ? {
                title: f.l(editingSnag.title),
                location: f.l(editingSnag.location),
                severity: editingSnag.severity,
                status: editingSnag.status,
                assigneeId: editingSnag.assigneeId
              }
            : undefined
        }
        fields={[
          { name: 'title', label: t('tech.snag.title'), required: true, full: true },
          { name: 'location', label: t('tech.snag.location'), required: true },
          {
            name: 'severity',
            label: t('projects.issue.severity'),
            type: 'select',
            required: true,
            options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            name: 'status',
            label: t('projects.issue.status'),
            type: 'select',
            required: true,
            options: ['open', 'inProgress', 'resolved'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            name: 'assigneeId',
            label: t('tech.tasks.assignee'),
            type: 'select',
            required: true,
            options: Array.from(new Set([...fieldTeam, ...(editingSnag ? [editingSnag.assigneeId] : [])])).map((e) => ({
              value: e,
              label: f.l(employeeById(e)?.name)
            }))
          }
        ]}
        onSubmit={(v) =>
          editingSnag &&
          saveSnag.mutate(
            { id: editingSnag.id, ...v, severity: v.severity as Snag['severity'] },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditingSnag(null);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
      {openList ? (
        <ChecklistDetails id={openList.id} onClose={() => setOpen(null)} />
      ) : (
        <SnagDetails
          id={isLoading || editingSnag ? null : openId}
          onClose={() => setOpen(null)}
          onEdit={canEdit ? setEditingSnag : undefined}
        />
      )}
    </div>
  );
}

export function MaterialRequestsPage() {
  const chainProgress = useChainProgress();
  const codeOf = useProjectCode();
  const purchaseRequests = usePurchaseRequestList();
  const { t } = useTranslation();
  const f = useFormat();
  const search = useSearch({ strict: false }) as { project?: string };
  const { can, role } = usePermission();
  const seesPurchasing = mayCall(role, 'procurement', 'listPurchaseRequests', true);
  const k = useColumnKit<MaterialRequest>();
  const { data, isLoading, isError, refetch } = useMaterialRequests();
  const projects = useProjects();
  const create = useCommand(technicalRepository.createMaterialRequest);
  const [adding, setAdding] = useState(false);
  const [openId, setOpen] = useRecordParam();
  const [projectId, setProjectId] = useState('');
  const [neededBy, setNeededBy] = useState(daysFromNow(21).slice(0, 10));
  const [qty, setQty] = useState<Record<string, number>>({});
  /** Kit lines outside the BOQ. */
  const [extra, setExtra] = useState<MaterialKit['lines']>([]);
  const [overReason, setOverReason] = useState<OverBoqReason | ''>('');
  // PRJ-06: each model's own percent, else the setting's (as the server decides).
  const settingsWaste = useSettings().automation.boqWastePercent;
  const ownWaste = useWastePercents({ enabled: mayCall(role, 'technical', 'listWastePercents', true) }).data;
  const waste = wastePercentFor(ownWaste ?? [], settingsWaste);
  const [priority, setPriority] = useState<RequestPriority>('normal');
  const [note, setNote] = useState('');
  /** SRF-03: the answers to the forms of the systems asked for. */
  const [answers, setAnswers] = useState<SrfAnswers>({});
  const active = (projects.data ?? []).filter(live);
  const p = active.find((x) => x.id === projectId);
  // What the BOQ still needs after the earlier requests; more takes a reason (the server checks again).
  const left = p ? boqRemaining(p, data ?? []) : undefined;
  const over = Boolean(
    p &&
    overBoq(
      p,
      [...p.boqItems.map((i) => ({ model: i.model, qty: qty[i.id] ?? 0 })), ...extra].filter((l) => l.qty > 0),
      data ?? [],
      undefined,
      waste
    )
  );
  const chosen: MaterialKit['lines'] = [
    ...(p?.boqItems ?? [])
      .filter((i) => (qty[i.id] ?? 0) > 0)
      .map((i) => ({ system: i.system as SystemId, name: i.name, brand: i.brand, model: i.model, qty: qty[i.id] })),
    ...extra
  ];
  const requestForms = useRequestForms([...new Set(chosen.map((l) => l.system))]);
  const formErrors = checkSrfAnswers(requestForms, [...new Set(chosen.map((l) => l.system))], answers).errors;
  const addKit = (lines: MaterialKit['lines']) =>
    lines.forEach((l) => {
      const item = p?.boqItems.find((i) => i.model.toLowerCase() === l.model.toLowerCase());
      if (item) setQty((s) => ({ ...s, [item.id]: (s[item.id] ?? 0) + l.qty }));
      else
        setExtra((rows) =>
          rows.some((r) => r.model === l.model)
            ? rows.map((r) => (r.model === l.model ? { ...r, qty: r.qty + l.qty } : r))
            : [...rows, { ...l }]
        );
    });
  const mrBlocked = p ? teamBlocker(p) : undefined;
  const canCreate = can('technical', 'create');
  usePendingForm('materialRequest', () => {
    if (canCreate) setAdding(true);
  });

  useOnChange(search.project, (project) => {
    if (project) {
      setProjectId(project);
      setAdding(true);
    }
  });

  const columns = useMemo<ColumnDef<MaterialRequest>[]>(
    () => [
      k.code(t('tech.mr.code'), (r) => r.code),
      k.code(t('projects.col.code'), (r) => codeOf(r.projectId), 'project'),
      k.number('lines', t('tech.mr.lines'), (r) => r.lines.length),
      k.employee('by', t('tech.mr.by'), (r) => r.requestedBy),
      k.date('needed', t('tech.mr.neededBy'), (r) => r.neededBy),
      // The site engineer follows the request's status; purchasing records are not his to read.
      ...(seesPurchasing
        ? [k.code(t('chain.pr'), (r) => purchaseRequests.find((x) => x.mrId === r.id)?.code ?? '—', 'pr')]
        : []),
      k.label(
        'priority',
        t('stk.mr.priority'),
        (r) => r.priority ?? 'normal',
        (r) => t(`stk.mr.priorities.${r.priority ?? 'normal'}`)
      ),
      k.status('status', t('tech.mr.status'), (r) => r.status),
      ...(seesPurchasing ? [k.number('chain', t('chain.progress'), (r) => chainProgress(r.id))] : [])
    ],

    [k, t, purchaseRequests, chainProgress, codeOf, seesPurchasing]
  );

  const submit = () => {
    if (!p) return;
    // The server prices every line from its own records.
    const lines: MaterialLine[] = chosen.map((l, i) => ({
      ...l,
      id: `${p.id}-${currentTime()}-${i}`,
      unitCost: p.boqItems.find((x) => x.model === l.model)?.unitCost ?? 0
    }));
    create.mutate(
      {
        projectId: p.id,
        neededBy: new Date(neededBy).toISOString(),
        lines,
        priority,
        note: note.trim() || undefined,
        ...(over && overReason ? { overReason } : {}),
        ...(requestForms.length ? { forms: answers } : {})
      },
      {
        onSuccess: ({ mr }) => {
          toast.success(t('tech.mr.sentOnlyToast', { mr: mr.code }), { description: t('tech.mr.sentBody') });
          setNote('');
          setAnswers({});
          setPriority('normal');
          setAdding(false);
          setQty({});
          setExtra([]);
          setOverReason('');
          setProjectId('');
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  };

  return (
    <div className={page}>
      <PageHeader
        title={t('tech.mr.title')}
        description={t('tech.mr.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PackagePlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={canCreate ? undefined : t('common.noPermission')}
          >
            {t('tech.mr.new')}
          </Button>
        }
      />

      <SiteIssuesCard />
      <DataTable<MaterialRequest>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="material-requests"
        exportTitle={t('tech.mr.title')}
        canExport={can('technical', 'export')}
        searchPlaceholder={t('tech.mr.search')}
        onRowClick={(r) => setOpen(r.id)}
        filters={[
          {
            columnId: 'status',
            label: t('tech.mr.status'),
            options: ['pending', 'reserved', 'inProcurement', 'received', 'allocated', 'rejected', 'cancelled'].map(
              (v) => ({
                value: v,
                label: t(`status.${v}`)
              })
            )
          }
        ]}
        emptyState={
          <EmptyState icon={PackagePlusIcon} title={t('tech.mr.emptyTitle')} description={t('tech.mr.emptyBody')} />
        }
      />

      <MaterialRequestDetails id={openId} onClose={() => setOpen(null)} />
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        size="lg"
        title={t('tech.mr.new')}
        description={t('tech.mr.formHint')}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={create.isPending}
              disabled={
                !p || chosen.length === 0 || (over && note.trim().length < 3) || Object.keys(formErrors).length > 0
              }
              disabledReason={mrBlocked ? t(mrBlocked) : undefined}
              onClick={submit}
            >
              {t('tech.mr.send')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('projects.pick')} htmlFor="mr-project" required>
              <Select
                id="mr-project"
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value);
                  setQty({});
                  setExtra([]);
                }}
              >
                <option value="">{t('common.choose')}</option>
                {active.map((x) => (
                  <option key={x.id} value={x.id} disabled={Boolean(teamBlocker(x))}>
                    {x.code} · {f.l(x.title)}
                    {teamBlocker(x) ? ` · ${t('projects.teamGate.title')}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('tech.mr.neededBy')} htmlFor="mr-needed" required>
              <Input id="mr-needed" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
            </Field>
            <Field label={t('stk.mr.priority')} htmlFor="mr-priority">
              <Select
                id="mr-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as RequestPriority)}
              >
                {(['normal', 'high', 'urgent'] as const).map((v) => (
                  <option key={v} value={v}>
                    {t(`stk.mr.priorities.${v}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={over ? t('stk.mr.overBoqNote') : t('stk.mr.note')}
              htmlFor="mr-note"
              required={over}
              hint={over ? t('stk.mr.overBoqHint') : undefined}
            >
              <Input id="mr-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {over && (
              <Field label={t('stk.mr.overReason')} htmlFor="mr-over">
                <Select
                  id="mr-over"
                  value={overReason}
                  onChange={(e) => setOverReason(e.target.value as OverBoqReason | '')}
                >
                  <option value="">{t('common.choose')}</option>
                  {overBoqReasons.map((v) => (
                    <option key={v} value={v}>
                      {t(`stk.mr.overReasons.${v}`)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
          {p && <MaterialKits lines={chosen} onAdd={addKit} />}
          <SrfFormFields forms={requestForms} value={answers} onChange={setAnswers} errors={formErrors} />
          {extra.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
              {extra.map((l) => (
                <li key={l.model} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate">
                    {f.l(l.name)} <span className="font-mono text-xs text-fg-subtle">{l.model}</span>
                  </span>
                  <span className="text-xs text-fg-subtle">{t('stk.kit.notInBoq')}</span>
                  <span className="tabular-nums">{f.number(l.qty)}</span>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setExtra((rows) => rows.filter((r) => r.model !== l.model))}
                  >
                    {t('stk.kit.remove')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {p && (
            <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[13px]">
              {p.boqItems.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={f.l(i.name)}
                    className="size-3.5 accent-[var(--color-accent)]"
                    checked={(qty[i.id] ?? 0) > 0}
                    onChange={(e) =>
                      setQty((s) => ({
                        ...s,
                        [i.id]: e.target.checked ? Math.max(1, left?.get(i.model.toLowerCase()) ?? i.qty) : 0
                      }))
                    }
                  />

                  <span className="min-w-0 flex-1 truncate">
                    {f.l(i.name)} <span className="font-mono text-xs text-fg-subtle">{i.model}</span>
                  </span>
                  <span className="text-xs text-fg-subtle">
                    {t('tech.mr.boqQty', { n: f.number(i.qty) })} ·{' '}
                    {t('stk.mr.left', { n: f.number(Math.max(0, left?.get(i.model.toLowerCase()) ?? 0)) })}
                  </span>
                  <QuantityInput
                    bare
                    min={0}
                    step={1}
                    aria-label={t('boq.col.qty')}
                    value={String(qty[i.id] ?? 0)}
                    onChange={(value) => {
                      const parsed = materialRequestQuantitySchema.safeParse(value);
                      if (parsed.success) setQty((s) => ({ ...s, [i.id]: parsed.data }));
                    }}
                    className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Dialog>
    </div>
  );
}

export function TechnicalDashboard() {
  const { fieldTeam } = useTeams();
  const { t } = useTranslation();
  const f = useFormat();
  const projects = useProjects();
  const tasks = useTasks();
  const lists = useChecklists();
  const rows = projects.data ?? [];
  const active = rows.filter((p) => p.status === 'execution' || p.status === 'testing');
  const taskRows = tasks.data ?? [];
  const overdue = taskRows.filter((x) => isTaskOverdue(x, currentTime()));
  const busy = fieldTeam.filter((id) => taskRows.some((x) => x.assigneeId === id && x.status === 'inProgress')).length;
  const items = (lists.data ?? [])
    .filter((c) => c.kind === 'qc')
    .flatMap((c) => c.items)
    .filter((i) => i.state !== 'pending');
  const pass = items.length ? (items.filter((i) => i.state === 'pass').length / items.length) * 100 : 0;
  const bySystem = Object.values(systemById)
    .map((s) => {
      const all = (lists.data ?? []).filter((c) => c.kind === 'testing' && c.system === s.id).flatMap((c) => c.items);
      return {
        s,
        value: all.length ? (all.filter((i) => i.state === 'pass').length / all.length) * 100 : 0,
        n: all.length
      };
    })
    .filter((x) => x.n > 0);
  const loading = projects.isLoading || tasks.isLoading || lists.isLoading;

  return (
    <div className={page}>
      <PageHeader title={t('opsDash.techTitle')} description={t('opsDash.techSub')} />
      <StatTiles
        isLoading={loading}
        tiles={[
          { label: t('opsDash.activeInstalls'), value: f.number(active.length), to: '/projects?status=active' },
          {
            label: t('opsDash.utilization'),
            value: f.percent((busy / fieldTeam.length) * 100),
            sub: t('opsDash.utilizationSub', { busy: f.number(busy), total: f.number(fieldTeam.length) })
          },
          { label: t('opsDash.overdue'), value: f.number(overdue.length), to: '/technical/tasks?overdue=true' },
          { label: t('opsDash.qcRate'), value: f.percent(pass, 1) }
        ]}
      />

      {projects.isError || lists.isError ? (
        <Card>
          <ErrorState
            onRetry={() => {
              void projects.refetch();
              void lists.refetch();
            }}
          />
        </Card>
      ) : loading ? (
        <Skeleton className="h-80 rounded-xl" />
      ) : (
        <Card>
          <CardHeader title={t('opsDash.testingBySystem')} />
          {bySystem.length === 0 ? (
            <EmptyState icon={ShieldCheckIcon} title={t('tech.test.emptyTitle')} className="py-8" />
          ) : (
            <ul className="grid gap-x-8 gap-y-3 px-5 pb-5 md:grid-cols-2">
              {bySystem.map(({ s, value }) => (
                <li key={s.id} className="text-[13px]">
                  <div className="mb-1 flex justify-between">
                    <span className="text-fg-muted">{f.l(s.label)}</span>
                    <span className="tabular-nums">{f.percent(value)}</span>
                  </div>
                  <ProgressBar value={value} label={f.l(s.label)} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
