import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  CalendarClockIcon,
  ClipboardCheckIcon,
  FileBadgeIcon,
  HistoryIcon,
  MessagesSquareIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  SendIcon,
  WalletIcon
} from 'lucide-react';
import type { CoordinationLog, Project, ProgressArea } from '../../../types/operations';

import { systemById } from '../../../config/systems';

import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { budgetFigures, financials, mandatoryTestBlockers, projectProgress } from '../../../utils/projects';
import { HistoryDialog } from '../components/HistoryDialog';
import { errorText } from '../../../lib/api/errorText';
import { DelayReportCard } from '../components/DelayReportCard';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { SentLinkDialog } from '../../sales/components/SentLinkDialog';
import { linkReadyText } from '../../sales/linkReadyText';
import type { PublicLinkSummary } from '../../../types/portal';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { Dialog } from '../../../components/ui/Dialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { PercentInput } from '../../../components/ui/NumberInput';
import { SimpleBarChart } from '../../../components/ui/SimpleBarChart';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { cn } from '../../../lib/cn';
import { useChecklists, useCostPostings, useProjects, useSnags } from '../../operations/api';
import { ScheduleTab } from '../components/ProjectTabs';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import { useCommand } from '../../../lib/api/useCommand';
import { projectsRepository } from '../../../features/projects/repository';
import { useClientById, useEmployeeById, useTeams } from '../../../hooks/useLookups';
import { coordinationLogSchema, estimateSchema, projectProgressSchema } from '../schemas';
import { teamBlocker } from '../team';
import { APP_NAME, hasBrandLogo, printLogoHtml } from '../../../config/brand';
import { BrandLogo } from '../../../components/layout/BrandMark';
import { PredictiveAlerts } from '../../ai/components/PredictiveAlerts';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { MissingRecord } from '../components/RecordBits';
import { useOpenRecord } from '../useOpenRecord';

function useActive() {
  const q = useProjects();
  const rows = useMemo(() => (q.data ?? []).filter((p) => p.status !== 'completed'), [q.data]);
  return { ...q, rows };
}

function ProjectSelect({ rows, value, onChange }: { rows: Project[]; value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <Select
      aria-label={t('projects.pick')}
      value={value}
      className="h-8 w-72 max-w-full text-[13px]"
      onChange={(e) => onChange(e.target.value)}
    >
      {rows.map((p) => (
        <option key={p.id} value={p.id}>
          {p.code} · {f.l(p.title)}
        </option>
      ))}
    </Select>
  );
}

function Guard({
  isLoading,
  isError,
  retry,
  empty,
  children
}: {
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
  empty: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (isError)
    return (
      <Card>
        <ErrorState onRetry={retry} />
      </Card>
    );
  if (isLoading) return <Skeleton className="h-[420px] rounded-xl" />;
  if (empty)
    return (
      <Card>
        <EmptyState icon={CalendarClockIcon} title={t('projects.emptyTitle')} description={t('projects.emptyBody')} />
      </Card>
    );
  return <>{children}</>;
}

export function SchedulePage() {
  const { t } = useTranslation();
  const { rows, isLoading, isError, refetch } = useActive();
  const [id, setId] = useState('');
  const p = rows.find((x) => x.id === id) ?? rows[0];
  return (
    <div className={page}>
      <PageHeader
        title={t('projects.scheduleTitle')}
        description={t('projects.scheduleSub')}
        actions={p && <ProjectSelect rows={rows} value={p.id} onChange={setId} />}
      />
      <Guard isLoading={isLoading} isError={isError} retry={() => void refetch()} empty={!p}>
        {p && <ScheduleTab p={p} />}
      </Guard>
    </div>
  );
}

const heat = (v: number) =>
  v === 0
    ? 'bg-surface-2 text-fg-subtle'
    : v <= 60
      ? 'bg-success/15 text-success'
      : v <= 100
        ? 'bg-warning/20 text-warning'
        : 'bg-danger/20 text-danger';

export function ResourcesPage() {
  const employeeById = useEmployeeById();
  const { teamByRole, fieldTeam } = useTeams();
  const { t } = useTranslation();
  const f = useFormat();
  const { rows, isLoading, isError, refetch } = useActive();
  const people = [...teamByRole.projectEngineer, ...teamByRole.siteSupervisor, ...fieldTeam];
  const weeks = Array.from({ length: 8 }, (_, i) => new Date(currentTime() + i * 7 * 86_400_000));

  const load = (id: string, week: Date) => {
    const on = rows.filter(
      (p) =>
        (p.technicianIds.includes(id) || p.engineerId === id || p.supervisorId === id) &&
        new Date(p.startDate) <= week &&
        new Date(p.endDate) >= week
    );
    return on.length * 15;
  };
  const avg = weeks.length ? Math.round(people.reduce((s, id) => s + load(id, weeks[0]), 0) / people.length) : 0;
  const over = people.filter((id) => load(id, weeks[0]) > 100).length;

  return (
    <div className={page}>
      <PageHeader title={t('projects.resourcesTitle')} description={t('projects.resourcesSub')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('projects.heat.people'), value: f.number(people.length) },
          { label: t('projects.heat.avg'), value: f.percent(avg) },
          { label: t('projects.heat.over'), value: f.number(over) },
          { label: t('projects.heat.free'), value: f.number(people.filter((id) => load(id, weeks[0]) === 0).length) }
        ]}
      />

      <Guard isLoading={isLoading} isError={isError} retry={() => void refetch()} empty={rows.length === 0}>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-1 p-3 text-[13px]">
            <thead>
              <tr>
                <th scope="col" className="w-56 text-start text-xs font-medium text-fg-subtle">
                  {t('projects.heat.member')}
                </th>
                {weeks.map((w) => (
                  <th key={w.toISOString()} scope="col" className="text-center text-xs font-medium text-fg-subtle">
                    {f.date(w.toISOString(), 'short')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((id) => {
                const e = employeeById(id);
                return (
                  <tr key={id}>
                    <th scope="row" className="pe-3 text-start font-normal">
                      <span className="flex items-center gap-2">
                        <Avatar name={f.l(e?.name)} seed={id} size="xs" />
                        <span className="truncate">{f.l(e?.name)}</span>
                      </span>
                    </th>
                    {weeks.map((w) => {
                      const v = load(id, w);
                      return (
                        <td
                          key={w.toISOString()}
                          className={cn('h-8 rounded-md text-center text-xs font-medium tabular-nums', heat(v))}
                        >
                          {v ? f.percent(v) : '–'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-4 border-t border-line px-4 py-2.5 text-xs text-fg-muted">
            {[
              [0, 'free'],
              [50, 'normal'],
              [90, 'high'],
              [130, 'overbooked']
            ].map(([v, k]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={cn('size-3 rounded', heat(v as number))} />
                {t(`projects.heat.${k}`)}
              </span>
            ))}
          </div>
        </Card>
      </Guard>
    </div>
  );
}

type BudgetRow = Project & {
  baseline: number;
  approvedChanges: number;
  current: number;
  actual: number;
};

/**
 * Budget per project: the baseline frozen at registration, approved variations on top of it (current budget), the
 * cost to date and the variance against both. The working estimate is revised here with a reason.
 */
export function BudgetPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const k = useColumnKit<BudgetRow>();
  const { rows, isLoading, isError, refetch } = useActive();
  const postings = useCostPostings();
  const [history, setHistory] = useState<Project | null>(null);
  const [revising, setRevising] = useState<Project | null>(null);
  const revise = useCommand(projectsRepository.reviseEstimate);
  const canEdit = can('projects', 'edit');
  const data = useMemo<BudgetRow[]>(
    () =>
      rows.map((p) => {
        const fin = financials(p, postings.data ?? []);
        const { baseline, approvedChanges, current } = budgetFigures(p);
        return { ...p, baseline, approvedChanges, current, actual: fin.cost };
      }),
    [rows, postings.data]
  );
  const total = (fn: (r: BudgetRow) => number) => data.reduce((s, r) => s + fn(r), 0);
  const money = (v: number) => f.money(v, { compact: true });

  const columns = useMemo<ColumnDef<BudgetRow>[]>(
    () => [
      k.code(t('projects.col.code'), (r) => r.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.title), true),
      k.money('baseline', t('budget.baseline'), (r) => r.baseline),
      k.money('changes', t('budget.approvedChanges'), (r) => r.approvedChanges),
      k.money('current', t('budget.current'), (r) => r.current),
      k.money('actual', t('projects.budget.actual'), (r) => r.actual),
      k.money('varianceBaseline', t('budget.varianceBaseline'), (r) => r.baseline - r.actual),
      k.money('varianceCurrent', t('budget.varianceCurrent'), (r) => r.current - r.actual),
      k.progress('used', t('projects.budget.used'), (r) => (r.current ? (r.actual / r.current) * 100 : 0)),
      k.actions((r) => (
        <span className="flex gap-1.5">
          <Button
            size="xs"
            variant="secondary"
            icon={<HistoryIcon />}
            onClick={(e) => {
              e.stopPropagation();
              setHistory(r);
            }}
          >
            {t('history.open')}
          </Button>
          <Button
            size="xs"
            variant="secondary"
            icon={<PencilIcon />}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={(e) => {
              e.stopPropagation();
              setRevising(r);
            }}
          >
            {t('budget.revise')}
          </Button>
        </span>
      ))
    ],

    [k, f, t, canEdit]
  );

  return (
    <div className={page}>
      <PageHeader title={t('projects.budgetTitle')} description={t('projects.budgetSub')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('budget.baseline'), value: money(total((r) => r.baseline)) },
          {
            label: t('budget.current'),
            value: money(total((r) => r.current)),
            sub: t('budget.changesSub', { amount: money(total((r) => r.approvedChanges)) })
          },
          { label: t('projects.budget.actual'), value: money(total((r) => r.actual)) },
          { label: t('projects.budget.over'), value: f.number(data.filter((r) => r.actual > r.current).length) }
        ]}
      />

      <DataTable<BudgetRow>
        data={data}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading || postings.isLoading}
        isError={isError || postings.isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        exportName="project-budgets"
        exportTitle={t('projects.budgetTitle')}
        canExport={can('projects', 'export')}
        searchPlaceholder={t('projects.search')}
        onRowClick={(r) => navigate({ to: '/projects/$projectId', params: { projectId: r.id } })}
        emptyState={<EmptyState icon={WalletIcon} title={t('projects.emptyTitle')} />}
      />
      {history && (
        <HistoryDialog
          open
          projectId={history.id}
          title={`${history.code} · ${f.l(history.title)}`}
          onClose={() => setHistory(null)}
        />
      )}
      <FormDialog
        key={revising?.id ?? 'none'}
        schema={estimateSchema}
        serverError={revise.error}
        open={revising !== null}
        onClose={() => setRevising(null)}
        title={t('budget.revise')}
        description={t('budget.reviseHint')}
        submitLabel={t('common.save')}
        busy={revise.isPending}
        initial={
          revising
            ? {
                material: String(revising.budget.material),
                labor: String(revising.budget.labor),
                subcontract: String(revising.budget.subcontract),
                other: String(revising.budget.other),
                reason: ''
              }
            : undefined
        }
        fields={[
          { name: 'material', label: t('fin.material'), type: 'amount', required: true },
          { name: 'labor', label: t('fin.labor'), type: 'amount', required: true },
          { name: 'subcontract', label: t('budget.subcontract'), type: 'amount', required: true },
          { name: 'other', label: t('fin.other'), type: 'amount', required: true },
          { name: 'reason', label: t('budget.reason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) =>
          revising &&
          revise.mutate(
            { id: revising.id, ...v },
            {
              onSuccess: () => {
                toast.success(t('budget.revised', { code: revising.code }));
                setRevising(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}

export function ProgressPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, user } = usePermission();
  const k = useColumnKit<ProgressArea>();
  const employeeById = useEmployeeById();
  const { rows, isLoading, isError, refetch } = useActive();
  const [id, setId] = useState('');
  const save = useCommand(
    projectsRepository.setAreaProgress,
    ({ projectId, areaId, percent }: { projectId: string; areaId: string; percent: number }) => ({
      id: projectId,
      areaId,
      percent
    })
  );
  const reviewProgress = useCommand(projectsRepository.reviewProgress);
  // `?open=<area or progress submission id>` opens that area's progress and its reports (from an approval notification).
  const [openId, setOpen] = useRecordParam();
  const p =
    rows.find((x) => x.id === id) ??
    (openId ? rows.find((x) => x.progressSubmissions.some((s) => s.id === openId)) : undefined) ??
    rows[0];
  const openedArea =
    p && openId
      ? p.areas.find((a) => a.id === openId || p.progressSubmissions.some((s) => s.id === openId && s.areaId === a.id))
      : undefined;
  const areaReports = openedArea && p ? p.progressSubmissions.filter((s) => s.areaId === openedArea.id) : [];
  const teamBlocked = p ? teamBlocker(p) : undefined;
  const canEdit = (can('projects', 'edit') || can('technical', 'edit')) && !teamBlocked;

  const columns = useMemo<ColumnDef<ProgressArea>[]>(
    () => [
      k.label(
        'system',
        t('materials.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system].label)
      ),
      k.text('floor', t('projects.floor'), (r) => f.l(r.floor)),
      k.text('zone', t('projects.zone'), (r) => f.l(r.zone)),
      k.progress('percent', t('common.progress'), (r) => r.percent),
      k.actions((r) => (
        <PercentInput
          bare
          min={0}
          max={100}
          step={1}
          disabled={!canEdit}
          title={teamBlocked ? t(teamBlocked) : undefined}
          aria-label={t('common.progress')}
          value={String(r.percent)}
          key={`${r.id}-${r.percent}`}
          onChange={() => undefined}
          onBlur={(e) => {
            const parsed = projectProgressSchema.safeParse(e.currentTarget.value);
            if (p && parsed.success && parsed.data !== r.percent)
              save.mutate(
                { projectId: p.id, areaId: r.id, percent: parsed.data },
                {
                  onSuccess: () => toast.success(t('projects.progress.submitted')),
                  onError: (error) => toast.error(errorText(t, error))
                }
              );
          }}
          className="h-7 w-16 rounded-md border border-line bg-surface px-2 text-end text-xs tabular-nums outline-none focus:border-accent disabled:opacity-60"
        />
      ))
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit, teamBlocked, p?.id]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('projects.progressTitle')}
        description={t('projects.progressSub')}
        actions={p && <ProjectSelect rows={rows} value={p.id} onChange={setId} />}
      />
      <DelayReportCard />
      <Guard isLoading={isLoading} isError={isError} retry={() => void refetch()} empty={!p}>
        {p && (
          <>
            <Card className="flex items-center gap-3 px-5 py-4">
              <ProgressBar size="md" value={projectProgress(p)} label={t('common.progress')} />
              <span className="text-lg font-semibold tabular-nums">{f.percent(projectProgress(p))}</span>
            </Card>
            {teamBlocked && (
              <p className="rounded-lg border border-warning/40 bg-warning/5 px-4 py-3 text-[13px]" role="status">
                <span className="font-medium">{t('projects.teamGate.title')}</span> · {t(teamBlocked)}
              </p>
            )}
            {p.progressSubmissions.some((item) => item.status === 'pending') && (
              <Card className="divide-y divide-line">
                <CardHeader title={t('projects.progressPending')} />
                {p.progressSubmissions
                  .filter((item) => item.status === 'pending')
                  .map((item) => {
                    const area = p.areas.find((a) => a.id === item.areaId);
                    const boqItem = p.boqItems.find((b) => b.id === item.boqItemId);
                    const busy = reviewProgress.pendingInputs.some((input) => input.submissionId === item.id);
                    const decide = (approve: boolean) =>
                      reviewProgress.mutate(
                        { id: p.id, submissionId: item.id, approve },
                        {
                          onSuccess: () =>
                            toast.success(t(approve ? 'projects.progress.approved' : 'projects.progress.rejected')),
                          onError: (e) => toast.error(errorText(t, e))
                        }
                      );
                    const notPm = user.id === p.pmId ? undefined : t('projects.progress.onlyPm');
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium">
                            {area
                              ? `${f.l(systemById[area.system].label)} · ${f.l(area.floor)} · ${f.l(area.zone)}`
                              : ''}
                            <span className="ms-2 tabular-nums">
                              {f.percent(area?.percent ?? 0)} → {f.percent(item.reportedPercent)}
                            </span>
                          </p>
                          <p className="text-xs text-fg-subtle">
                            {t('projects.progress.reportedBy', { name: f.l(employeeById(item.reportedBy)?.name) })}
                            {' · '}
                            {f.date(item.reportedAt)}
                            {boqItem && item.executedQty
                              ? ` · ${t('projects.progress.executed', { qty: f.number(item.executedQty), item: f.l(boqItem.name) })}`
                              : ''}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="xs"
                            variant="primary"
                            loading={busy}
                            disabledReason={notPm}
                            onClick={() => decide(true)}
                          >
                            {t('approvals.approve')}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={busy}
                            disabledReason={notPm}
                            onClick={() => decide(false)}
                          >
                            {t('approvals.reject')}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
              </Card>
            )}
            <DataTable<ProgressArea>
              data={p.areas}
              columns={columns}
              getRowId={(r) => r.id}
              exportName={`${p.code}-progress`}
              exportTitle={t('projects.progressTitle')}
              onRowClick={(r) => setOpen(r.id)}
              filters={[
                {
                  columnId: 'system',
                  label: t('materials.col.system'),
                  options: p.systems.map((s) => ({ value: s, label: f.l(systemById[s].label) }))
                }
              ]}
            />
            <RecordDetails
              open={openedArea !== undefined}
              onClose={() => setOpen(null)}
              title={
                openedArea
                  ? `${f.l(systemById[openedArea.system].label)} · ${f.l(openedArea.floor)} · ${f.l(openedArea.zone)}`
                  : ''
              }
              subtitle={openedArea ? f.percent(openedArea.percent) : undefined}
              fields={
                openedArea
                  ? [
                      { label: t('projects.col.code'), value: `${p.code} · ${f.l(p.title)}`, full: true },
                      { label: t('materials.col.system'), value: f.l(systemById[openedArea.system].label) },
                      { label: t('common.progress'), value: f.percent(openedArea.percent) },
                      { label: t('projects.floor'), value: f.l(openedArea.floor) },
                      { label: t('projects.zone'), value: f.l(openedArea.zone) }
                    ]
                  : []
              }
              links={[{ label: p.code, to: `/projects/${p.id}` }]}
            >
              <div>
                <h3 className="mb-2 text-xs font-medium text-fg-subtle">{t('recProj.progressReports')}</h3>
                {areaReports.length === 0 ? (
                  <p className="text-[13px] text-fg-subtle">{t('recProj.noProgressReports')}</p>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line text-[13px]">
                    {areaReports.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="min-w-0">
                          <span className="font-medium tabular-nums">{f.percent(item.reportedPercent)}</span>
                          <span className="ms-2 text-xs text-fg-subtle">
                            {t('projects.progress.reportedBy', { name: f.l(employeeById(item.reportedBy)?.name) })} ·{' '}
                            {f.date(item.reportedAt)}
                            {item.comment ? ` · ${item.comment}` : ''}
                          </span>
                        </span>
                        <StatusBadge status={item.status} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </RecordDetails>
          </>
        )}
      </Guard>
    </div>
  );
}

type LogRow = CoordinationLog & { project: Project };

export function CoordinationPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<LogRow>();
  const employeeById = useEmployeeById();
  const { data, isLoading, isError, refetch } = useProjects();
  const add = useCommand(
    projectsRepository.addLog,
    ({ projectId, entry }: { projectId: string; entry: Omit<CoordinationLog, 'id' | 'by'> }) => ({
      id: projectId,
      entry
    })
  );
  const [adding, setAdding] = useState(false);
  const rows = useMemo<LogRow[]>(() => (data ?? []).flatMap((p) => p.logs.map((l) => ({ ...l, project: p }))), [data]);
  const kinds = ['client', 'consultant'];
  const log = useOpenRecord(rows);
  const viewed = log.record;

  const columns = useMemo<ColumnDef<LogRow>[]>(
    () => [
      k.date('date', t('projects.log.date'), (r) => r.date),
      k.code(t('projects.col.code'), (r) => r.project.code),
      k.label(
        'kind',
        t('projects.log.kind'),
        (r) => r.kind,
        (r) => t(`projects.log.${r.kind}`)
      ),
      k.text('subject', t('projects.log.subject'), (r) => f.l(r.subject), true),
      k.text('contact', t('projects.log.contact'), (r) => f.l(r.contact)),
      k.text('outcome', t('projects.log.outcome'), (r) => f.l(r.outcome)),
      k.employee('by', t('projects.log.by'), (r) => r.by)
    ],

    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('projects.coordinationTitle')}
        description={t('projects.coordinationSub')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('projects', 'edit') ? undefined : t('common.noPermission')}
          >
            {t('projects.log.new')}
          </Button>
        }
      />

      <DataTable<LogRow>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="coordination-log"
        exportTitle={t('projects.coordinationTitle')}
        canExport={can('projects', 'export')}
        searchPlaceholder={t('projects.log.search')}
        initialSorting={[{ id: 'date', desc: true }]}
        onRowClick={log.open}
        filters={[
          {
            columnId: 'kind',
            label: t('projects.log.kind'),
            options: kinds.map((v) => ({ value: v, label: t(`projects.log.${v}`) }))
          }
        ]}
        emptyState={
          <EmptyState
            icon={MessagesSquareIcon}
            title={t('projects.log.emptyTitle')}
            description={t('projects.log.emptyBody')}
          />
        }
      />
      <RecordDetails
        open={viewed !== null}
        onClose={log.close}
        title={viewed ? f.l(viewed.subject) : ''}
        subtitle={viewed ? `${t(`projects.log.${viewed.kind}`)} · ${f.date(viewed.date)}` : undefined}
        fields={
          viewed
            ? [
                {
                  label: t('projects.col.code'),
                  value: `${viewed.project.code} · ${f.l(viewed.project.title)}`,
                  full: true
                },
                { label: t('projects.log.kind'), value: t(`projects.log.${viewed.kind}`) },
                { label: t('projects.log.date'), value: f.date(viewed.date) },
                { label: t('projects.log.contact'), value: f.l(viewed.contact) },
                { label: t('projects.log.by'), value: f.l(employeeById(viewed.by)?.name) },
                { label: t('projects.log.subject'), value: f.l(viewed.subject), full: true },
                { label: t('projects.log.outcome'), value: f.l(viewed.outcome), full: true }
              ]
            : []
        }
        links={viewed ? [{ label: viewed.project.code, to: `/projects/${viewed.project.id}` }] : []}
      />
      <MissingRecord open={log.openId !== null && !isLoading && !viewed} onClose={log.close} />

      <FormDialog
        schema={coordinationLogSchema}
        serverError={add.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('projects.log.new')}
        submitLabel={t('common.add')}
        busy={add.isPending}
        fields={[
          {
            name: 'projectId',
            label: t('projects.pick'),
            type: 'select',
            required: true,
            full: true,
            options: (data ?? []).map((p) => ({ value: p.id, label: `${p.code} · ${f.l(p.title)}` }))
          },
          {
            name: 'kind',
            label: t('projects.log.kind'),
            type: 'select',
            required: true,
            options: kinds.map((v) => ({ value: v, label: t(`projects.log.${v}`) }))
          },
          { name: 'contact', label: t('projects.log.contact'), required: true },
          { name: 'subject', label: t('projects.log.subject'), required: true, full: true },
          { name: 'outcome', label: t('projects.log.outcome'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) =>
          add.mutate(
            {
              projectId: v.projectId,
              entry: {
                kind: v.kind as CoordinationLog['kind'],
                subject: { en: v.subject, ar: v.subject },
                contact: { en: v.contact, ar: v.contact },
                outcome: { en: v.outcome, ar: v.outcome },
                date: new Date().toISOString()
              }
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

export function HandoverPage() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<Project>();
  const { data, isLoading, isError, refetch } = useProjects();
  const tests = useChecklists();
  const snagList = useSnags();
  // Staff only send the certificate link: the customer signs it themselves, which completes the project.
  // The certificate of the project in `?open=<project id or code>` (row click, or a handover notification).
  const [selectedId, setSelectedId] = useRecordParam();
  const sendLink = useCommand(projectsRepository.sendHandoverLink, (id: string) => ({ id }));
  const [sentLink, setSentLink] = useState<PublicLinkSummary | null>(null);
  const rows = useMemo(() => (data ?? []).filter((p) => p.status === 'handover' || p.status === 'completed'), [data]);
  const canSend = can('projects', 'edit');
  const open = useCallback((p: Project) => setSelectedId(p.id), [setSelectedId]);

  const columns = useMemo<ColumnDef<Project>[]>(
    () => [
      k.code(t('projects.col.code'), (r) => r.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.title), true),
      k.client(t('projects.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.status('status', t('projects.col.status'), (r) => r.status),
      k.text('certificate', t('projects.ho.certificateStatus'), (r) =>
        r.handover?.signedAt ? t('projects.ho.signedStatus') : t('projects.ho.awaitingSignature')
      ),
      k.date('warranty', t('projects.ho.warrantyStart'), (r) => r.handover?.warrantyStart),
      k.actions((r) => (
        <Button size="xs" icon={<FileBadgeIcon />} onClick={() => open(r)}>
          {t('projects.ho.certificate')}
        </Button>
      ))
    ],

    [k, f, t, open]
  );

  const p = rows.find((x) => x.id === selectedId || x.code === selectedId) ?? null;
  const signed = Boolean(p?.handover?.signedAt);
  const items = p
    ? (tests.data ?? []).filter((c) => c.projectId === p.id && c.kind === 'testing').flatMap((c) => c.items)
    : [];
  const passed = items.filter((i) => i.state === 'pass').length;
  const blockers = p ? mandatoryTestBlockers(tests.data ?? [], p.id) : [];
  const openSnags = p ? (snagList.data ?? []).filter((s) => s.projectId === p.id && s.status !== 'resolved').length : 0;
  const body = p
    ? [
        [t('projects.ho.project'), `${p.code} · ${f.l(p.title)}`],
        [t('projects.col.client'), f.l(clientById(p.clientId)?.name)],
        [t('projects.ho.contract'), p.contractCode],
        [t('projects.ho.warrantyStart'), p.handover?.warrantyStart ? f.date(p.handover.warrantyStart) : '—'],
        [t('projects.ho.warrantyMonths'), f.number(p.handover?.warrantyMonths ?? 12)],
        [t('projects.ho.signedBy'), p.handover?.signedBy ?? t('projects.ho.awaitingSignature')],
        [t('projects.ho.signedAt'), p.handover?.signedAt ? f.date(p.handover.signedAt) : '—'],
        // The portal Terms / Privacy Policy versions accepted with the signature (as on the contract signing page).
        [
          t('projects.ho.consent'),
          !p.handover?.signedAt
            ? '—'
            : p.handover.consent?.length
              ? p.handover.consent
                  .map((c) =>
                    t('projects.ho.consentItem', {
                      doc: t(c.kind === 'portalTerms' ? 'portal.legal.terms' : 'portal.legal.privacy'),
                      n: f.number(c.version),
                      date: f.date(c.acceptedAt)
                    })
                  )
                  .join(' · ')
              : t('projects.ho.consentNone')
        ],
        ...(p.handover?.consent?.some((c) => c.ip || c.userAgent)
          ? [
              [
                t('projects.ho.consentOrigin'),
                [p.handover.consent[0].ip, p.handover.consent[0].userAgent].filter(Boolean).join(' · ')
              ]
            ]
          : [])
      ]
    : [];

  const print = () => {
    if (!p) return;
    printHtml(
      p.handover?.certificateCode ?? p.code,
      f.isRtl,
      `${printLogoHtml()}<h1>${escapeHtml(t('projects.ho.certificate'))}</h1><table>${body.map(([a, b]) => `<tr><th>${escapeHtml(a)}</th><td>${escapeHtml(b)}</td></tr>`).join('')}</table><p>${escapeHtml(t('projects.ho.statement'))}</p>`
    );
  };

  return (
    <div className={page}>
      <PageHeader title={t('projects.handoverTitle')} description={t('projects.handoverSub')} />
      <DataTable<Project>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="handover"
        exportTitle={t('projects.handoverTitle')}
        canExport={can('projects', 'export')}
        searchPlaceholder={t('projects.search')}
        onRowClick={open}
        filters={[
          {
            columnId: 'status',
            label: t('projects.col.status'),
            options: ['handover', 'completed'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={
          <EmptyState
            icon={ClipboardCheckIcon}
            title={t('projects.ho.emptyTitle')}
            description={t('projects.ho.emptyBody')}
          />
        }
      />

      <Dialog
        open={p !== null}
        onClose={() => setSelectedId(null)}
        size="lg"
        title={p ? `${t('projects.ho.certificate')} · ${p.code}` : t('projects.ho.certificate')}
        description={p?.handover?.certificateCode}
        footer={
          <>
            <Button size="sm" icon={<PrinterIcon />} onClick={print}>
              {t('opsForms.printPdf')}
            </Button>
            {p && p.status === 'handover' && !signed && (
              <Button
                size="sm"
                variant="primary"
                icon={<SendIcon />}
                loading={sendLink.isPending}
                disabledReason={
                  !canSend
                    ? t('common.noPermission')
                    : blockers.length > 0
                      ? t('projects.blocked.mandatoryTests')
                      : undefined
                }
                onClick={() =>
                  sendLink.mutate(p.id, {
                    onSuccess: (link) => {
                      toast.success(linkReadyText(t, link));
                      setSentLink(link);
                    },
                    onError: (error) => toast.error(errorText(t, error))
                  })
                }
              >
                {t('links.sendHandover')}
              </Button>
            )}
          </>
        }
      >
        {p && (
          <div className="space-y-4 text-[13px]">
            <p
              role="status"
              className={cn(
                'rounded-lg border px-3 py-2.5',
                signed ? 'border-success/30 bg-success-soft' : 'border-line bg-surface-2/40'
              )}
            >
              {signed
                ? t('projects.ho.signedByCustomer', {
                    name: p.handover?.signedBy ?? '',
                    date: f.date(p.handover?.signedAt ?? '')
                  })
                : t('projects.ho.awaitingSignatureHint')}
            </p>
            {p.status !== 'completed' && blockers.length > 0 && (
              <div role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5">
                <p className="font-medium text-danger">
                  {t('projects.blocked.title', { n: f.number(blockers.length) })}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {blockers.map((b) => (
                    <li key={b.itemId} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className="text-fg-muted">{f.l(systemById[b.system].label)} · </span>
                        {f.l(b.label)}
                      </span>
                      <StatusBadge status={b.state === 'fail' ? 'failed' : 'pending'} />
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-fg-muted">{t('projects.blocked.hint')}</p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-line p-3">
                <p className="text-xs text-fg-subtle">{t('projects.ho.testing')}</p>
                <p className="font-medium tabular-nums">
                  {f.number(passed)} / {f.number(items.length)}
                </p>
              </div>
              <div className="rounded-lg border border-line p-3">
                <p className="text-xs text-fg-subtle">{t('projects.ho.openSnags')}</p>
                <p className={cn('font-medium tabular-nums', openSnags > 0 && 'text-warning')}>{f.number(openSnags)}</p>
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2/40 p-4">
              {hasBrandLogo && (
                <div className="mb-3 flex h-12 justify-center">
                  <BrandLogo className="h-full" />
                </div>
              )}
              <p className="mb-3 text-center text-sm font-semibold">
                {APP_NAME} · {t('projects.ho.certificate')}
              </p>
              <dl className="grid gap-2 sm:grid-cols-2">
                {body.map(([a, b]) => (
                  <div key={a}>
                    <dt className="text-xs text-fg-subtle">{a}</dt>
                    <dd className="font-medium">{b}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-fg-muted">{t('projects.ho.statement')}</p>
            </div>
          </div>
        )}
      </Dialog>
      <MissingRecord open={selectedId !== null && !isLoading && p === null} onClose={() => setSelectedId(null)} />
      <SentLinkDialog link={sentLink} onClose={() => setSentLink(null)} />
    </div>
  );
}

export function ProjectsDashboard() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { data, isLoading, isError, refetch } = useProjects();
  const postings = useCostPostings();
  const rows = data ?? [];
  const live = rows.filter((p) => p.status !== 'completed');
  const delayed = live.filter((p) => p.health === 'delayed');
  const money = (v: number) => f.money(v, { compact: true });
  const week = currentTime() + 7 * 86_400_000;
  const due = live.flatMap((p) =>
    p.milestones
      .filter(
        (m) => !m.done && new Date(m.date).getTime() <= week && new Date(m.date).getTime() >= currentTime() - 86_400_000
      )
      .map((m) => ({ m, p }))
  );
  const planned = live.reduce((s, p) => s + financials(p, postings.data ?? []).budget, 0);
  const actual = live.reduce((s, p) => s + financials(p, postings.data ?? []).cost, 0);
  const trend = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    return {
      name: f.date(d.toISOString(), 'month'),
      value: rows.filter(
        (p) => p.handover?.signedAt?.slice(0, 7) === key || (p.status === 'completed' && p.endDate.slice(0, 7) === key)
      ).length
    };
  });

  return (
    <div className={page}>
      <PageHeader title={t('opsDash.pmTitle')} description={t('opsDash.pmSub')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('projects.open'), value: f.number(live.length), to: '/projects?status=open' },
          { label: t('status.delayed'), value: f.number(delayed.length), to: '/projects?status=delayed' },
          {
            label: t('opsDash.budgetUsed'),
            value: f.percent(planned ? (actual / planned) * 100 : 0),
            sub: `${money(actual)} / ${money(planned)}`
          },
          { label: t('opsDash.milestonesWeek'), value: f.number(due.length) }
        ]}
      />

      <PredictiveAlerts kinds={['projectDelay', 'budgetOverrun']} />

      <Guard isLoading={isLoading} isError={isError} retry={() => void refetch()} empty={rows.length === 0}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title={t('opsDash.byStatus')} />
            <SimpleBarChart
              data={(['planning', 'execution', 'testing', 'handover', 'completed', 'onHold'] as const).map((s) => ({
                name: t(`status.${s}`),
                value: rows.filter((p) => p.status === s).length
              }))}
              format={(v) => f.number(v)}
              label={t('projects.title')}
            />
          </Card>
          <Card>
            <CardHeader title={t('opsDash.completion')} subtitle={t('opsDash.last6')} />
            <SimpleBarChart
              data={trend.map((x) => ({ ...x, color: 'var(--color-chart-green)' }))}
              format={(v) => f.number(v)}
              label={t('status.completed')}
            />
          </Card>
          <Card>
            <CardHeader title={t('opsDash.delayedList')} />
            <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
              {delayed.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 py-2 text-start hover:text-accent"
                    onClick={() => navigate({ to: '/projects/$projectId', params: { projectId: p.id } })}
                  >
                    <span className="min-w-0 truncate">{f.l(p.title)}</span>
                    <span className="shrink-0 text-xs tabular-nums text-fg-subtle">
                      {f.percent(projectProgress(p))}
                    </span>
                  </button>
                </li>
              ))}
              {delayed.length === 0 && <li className="py-3 text-fg-subtle">{t('opsDash.noneDelayed')}</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title={t('opsDash.milestonesWeek')} />
            <ul className="divide-y divide-line px-5 pb-3 text-[13px]">
              {due.slice(0, 6).map(({ m, p }) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 py-2 text-start hover:text-accent"
                    onClick={() =>
                      navigate({ to: '/projects/$projectId', params: { projectId: p.id }, search: { tab: 'schedule' } })
                    }
                  >
                    <span className="min-w-0 truncate">
                      {f.l(m.name)} <span className="text-fg-subtle">· {p.code}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-fg-subtle">{f.date(m.date, 'short')}</span>
                  </button>
                </li>
              ))}
              {due.length === 0 && <li className="py-3 text-fg-subtle">{t('opsDash.noneDue')}</li>}
            </ul>
          </Card>
        </div>
      </Guard>
    </div>
  );
}
