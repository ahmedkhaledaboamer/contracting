import { useCallback, useMemo } from 'react';
import { useListLabel } from '../../../hooks/useFixedLists';
import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../lib/table';
import type { SystemId } from '../../../types/domain';
import type { Project } from '../../../types/operations';
import { systems, systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import { cn } from '../../../lib/cn';
import {
  failedTestFilters,
  parseTechnicalReportsSearch,
  reportPeriods,
  type FailedTestFilter,
  type ReportPeriod,
  type TechnicalReportTab
} from '../../../lib/drilldownSearch';
import { inPeriod, periodsFor } from '../../../utils/periods';
import { Badge, type Tone } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { useChecklists, useProjects, useTasks } from '../../operations/api';
import {
  countFailedBy,
  failedTests,
  progressBySystem,
  technicalProgress,
  type FailedTestCount,
  type FailedTestRow,
  type FailedTestStatus,
  type ProgressRow,
  type SystemProgressRow
} from '../reports';
import { average } from '../../presales/reports';

const statusTone: Record<FailedTestStatus, Tone> = { open: 'danger', retest: 'warning', passed: 'success' };

/** Opens the project behind a report row. */
function ProjectLink({ id, code }: { id: string; code: string }) {
  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: id }}
      onClick={(e) => e.stopPropagation()}
      className="font-mono text-xs text-accent hover:underline"
    >
      {code}
    </Link>
  );
}

export function TechnicalReportsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const delayCause = useListLabel('delayCauses');
  const navigate = useNavigate();
  const router = useRouter();
  const { can, role, user } = usePermission();
  const inScope = useDataScope();
  const projectsQ = useProjects();
  const tasksQ = useTasks();
  const listsQ = useChecklists();
  const { search, update, remove, clear } = useDrilldownSearch(parseTechnicalReportsSearch);
  const tab: TechnicalReportTab = search.tab ?? 'failed';
  const period: ReportPeriod = search.period ?? 'all';
  /** A technical engineer sees the projects he works on; managers and the CEO/GM see every project. */
  const ownOnly = role === 'technicalEngineer';
  const isLoading = projectsQ.isLoading || tasksQ.isLoading || listsQ.isLoading;
  const isError = projectsQ.isError || tasksQ.isError || listsQ.isError;
  const refetch = () => {
    void projectsQ.refetch();
    void tasksQ.refetch();
    void listsQ.refetch();
  };

  const projects = useMemo(
    () =>
      (projectsQ.data ?? []).filter(
        (p: Project) =>
          inScope(p) &&
          (!ownOnly ||
            p.engineerId === user.id ||
            p.supervisorId === user.id ||
            p.pmId === user.id ||
            p.technicianIds.includes(user.id))
      ),
    [projectsQ.data, inScope, ownOnly, user.id]
  );
  const projectIds = useMemo(() => new Set(projects.map((p) => p.id)), [projects]);
  const codeOf = useCallback((id: string) => projects.find((p) => p.id === id)?.code ?? id, [projects]);
  const days = useCallback(
    (n?: number) => (n === undefined ? '—' : t('techRep.days', { n: f.number(n, { maximumFractionDigits: 1 }) })),
    [t, f]
  );
  const signedDays = useCallback(
    (n?: number) =>
      n === undefined || Math.abs(n) < 0.05
        ? '—'
        : `${n > 0 ? '+' : '−'}${t('techRep.days', { n: f.number(Math.abs(n), { maximumFractionDigits: 1 }) })}`,
    [t, f]
  );

  /* ---------- failed tests ---------- */

  const allFailed = useMemo(() => {
    const range = period === 'all' ? undefined : periodsFor(period, currentTime()).current;
    return failedTests(
      (listsQ.data ?? []).filter((c) => projectIds.has(c.projectId)),
      new Date(currentTime())
    ).filter(
      (r) =>
        (!range || inPeriod(r.failedAt, range)) &&
        (!search.project || r.projectId === search.project) &&
        (!search.system || r.system === search.system)
    );
  }, [listsQ.data, projectIds, period, search.project, search.system]);
  const failed = useMemo(
    () =>
      allFailed.filter((r) =>
        !search.status ? true : search.status === 'blocking' ? r.blocksCompletion : r.status === search.status
      ),
    [allFailed, search.status]
  );
  const byProject = useMemo(() => countFailedBy(failed, 'projectId'), [failed]);
  const bySystem = useMemo(() => countFailedBy(failed, 'system'), [failed]);
  const notPassed = failed.filter((r) => r.status !== 'passed');

  const fk = useColumnKit<FailedTestRow>();
  const failedColumns = useMemo<ColumnDef<FailedTestRow>[]>(
    () => [
      {
        id: 'project',
        accessorFn: (r) => codeOf(r.projectId),
        header: t('techRep.col.project'),
        meta: { label: t('techRep.col.project') },
        cell: ({ row }) => <ProjectLink id={row.original.projectId} code={codeOf(row.original.projectId)} />
      },
      fk.label(
        'system',
        t('techRep.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system]?.label)
      ),
      fk.label(
        'source',
        t('techRep.col.source'),
        (r) => r.source,
        (r) => `${t(`techRep.source.${r.source}`)} · ${r.checklistCode}`
      ),
      {
        id: 'item',
        accessorFn: (r) => (r.label ? f.l(r.label) : r.reason || t('techRep.noReason')),
        header: t('techRep.col.item'),
        meta: { label: t('techRep.col.item') },
        cell: ({ getValue }) => <span className="font-medium text-fg">{getValue<string>()}</span>
      },
      {
        id: 'mandatory',
        accessorFn: (r) => (r.mandatory ? 1 : 0),
        header: t('techRep.col.mandatory'),
        meta: {
          label: t('techRep.col.mandatory'),
          exportValue: (r) => (r.mandatory ? t('techRep.yes') : t('techRep.no'))
        },
        cell: ({ row }) =>
          row.original.mandatory ? (
            <Badge tone="info">{t('techRep.yes')}</Badge>
          ) : (
            <span className="text-fg-subtle">{t('techRep.no')}</span>
          )
      },
      fk.date('failedAt', t('techRep.col.failedAt'), (r) => r.failedAt),
      fk.employee('recordedBy', t('techRep.col.recordedBy'), (r) => r.recordedBy),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        filterFn: 'equalsString',
        header: t('techRep.col.status'),
        meta: { label: t('techRep.col.status'), exportValue: (r) => t(`techRep.status.${r.status}`) },
        cell: ({ row }) => (
          <Badge tone={statusTone[row.original.status]} dot>
            {t(`techRep.status.${row.original.status}`)}
          </Badge>
        )
      },
      {
        id: 'daysOpen',
        accessorFn: (r) => r.daysOpen,
        header: t('techRep.col.daysOpen'),
        meta: { label: t('techRep.col.daysOpen'), align: 'end' },
        cell: ({ row }) => <span className="tabular-nums text-fg-muted">{days(row.original.daysOpen)}</span>
      },
      {
        id: 'blocks',
        accessorFn: (r) => (r.blocksCompletion ? 1 : 0),
        header: t('techRep.col.blocks'),
        meta: {
          label: t('techRep.col.blocks'),
          exportValue: (r) => (r.blocksCompletion ? t('techRep.yes') : t('techRep.no'))
        },
        cell: ({ row }) =>
          row.original.blocksCompletion ? (
            <Badge tone="danger">{t('techRep.blocks')}</Badge>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      }
    ],
    [fk, t, f, codeOf, days]
  );

  const ck = useColumnKit<FailedTestCount>();
  const countColumns = useCallback(
    (by: 'project' | 'system'): ColumnDef<FailedTestCount>[] => [
      by === 'project'
        ? {
            id: 'key',
            accessorFn: (r) => codeOf(r.key),
            header: t('techRep.col.project'),
            meta: { label: t('techRep.col.project') },
            cell: ({ row }) => <ProjectLink id={row.original.key} code={codeOf(row.original.key)} />
          }
        : ck.text('key', t('techRep.col.system'), (r) => f.l(systemById[r.key as SystemId]?.label), true),
      ck.number('total', t('techRep.col.failed'), (r) => r.total),
      ck.number('open', t('techRep.col.notPassed'), (r) => r.open),
      ck.number('blocking', t('techRep.col.blocking'), (r) => r.blocking)
    ],
    [ck, t, f, codeOf]
  );
  const projectCountColumns = useMemo(() => countColumns('project'), [countColumns]);
  const systemCountColumns = useMemo(() => countColumns('system'), [countColumns]);

  /* ---------- technical progress ---------- */

  const live = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.status !== 'completed' &&
          (!search.project || p.id === search.project) &&
          (!search.system || p.systems.includes(search.system as SystemId))
      ),
    [projects, search.project, search.system]
  );
  const progressRows = useMemo(
    () => technicalProgress(live, tasksQ.data ?? [], listsQ.data ?? [], new Date(currentTime())),
    [live, tasksQ.data, listsQ.data]
  );
  const systemRows = useMemo(
    () => progressBySystem(live).filter((r) => !search.system || r.system === search.system),
    [live, search.system]
  );

  const pk = useColumnKit<ProgressRow>();
  const progressColumns = useMemo<ColumnDef<ProgressRow>[]>(
    () => [
      {
        id: 'project',
        accessorFn: (r) => r.code,
        header: t('techRep.col.project'),
        meta: { label: t('techRep.col.project') },
        cell: ({ row }) => <ProjectLink id={row.original.projectId} code={row.original.code} />
      },
      pk.client(t('techRep.col.client'), (r) => r.clientId),
      pk.clientPhone((r) => r.clientId),
      pk.employee('pm', t('techRep.col.pm'), (r) => r.pmId),
      pk.status('status', t('techRep.col.status'), (r) => r.status),
      pk.status('health', t('techRep.col.health'), (r) => r.health),
      pk.progress('approved', t('techRep.col.approved'), (r) => r.approvedPercent),
      {
        id: 'pending',
        accessorFn: (r) => r.pendingPercent,
        header: t('techRep.col.pending'),
        meta: {
          label: t('techRep.col.pending'),
          align: 'end',
          exportValue: (r) => `${r.pendingPercent}% (${r.pendingReports})`
        },
        cell: ({ row }) =>
          row.original.pendingReports ? (
            <span className="text-xs tabular-nums text-warning">
              +{f.percent(row.original.pendingPercent)}
              <span className="text-fg-subtle">
                {' '}
                · {t('techRep.reports', { n: f.number(row.original.pendingReports) })}
              </span>
            </span>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      {
        id: 'executed',
        accessorFn: (r) => r.executedPct ?? 0,
        header: t('techRep.col.executed'),
        meta: {
          label: t('techRep.col.executed'),
          align: 'end',
          exportValue: (r) => `${r.executedQty} / ${r.boqQty}`
        },
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="text-xs tabular-nums text-fg-muted">
              {f.number(r.executedQty)} / {f.number(r.boqQty)}
              {r.executedPct !== undefined && <span className="text-fg-subtle"> · {f.percent(r.executedPct, 1)}</span>}
              {r.pendingQty > 0 && (
                <span className="block text-[11px] text-warning">
                  {t('techRep.pendingQty', { n: f.number(r.pendingQty) })}
                </span>
              )}
            </span>
          );
        }
      },
      {
        id: 'tasks',
        accessorFn: (r) => r.tasksDone,
        header: t('techRep.col.tasks'),
        meta: { label: t('techRep.col.tasks'), align: 'end', exportValue: (r) => `${r.tasksDone} / ${r.tasksTotal}` },
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {f.number(row.original.tasksDone)} / {f.number(row.original.tasksTotal)}
          </span>
        )
      },
      pk.number('open', t('techRep.col.open'), (r) => r.tasksOpen),
      {
        id: 'overdue',
        accessorFn: (r) => r.tasksOverdue,
        header: t('techRep.col.overdue'),
        meta: { label: t('techRep.col.overdue'), align: 'end' },
        cell: ({ getValue }) => (
          <span className={cn('tabular-nums', getValue<number>() > 0 ? 'font-medium text-danger' : 'text-fg-muted')}>
            {f.number(getValue<number>())}
          </span>
        )
      },
      {
        id: 'variance',
        accessorFn: (r) => r.avgFinishVariance ?? 0,
        header: t('techRep.col.variance'),
        meta: {
          label: t('techRep.col.variance'),
          align: 'end',
          exportValue: (r) => (r.avgFinishVariance === undefined ? '' : Math.round(r.avgFinishVariance * 10) / 10)
        },
        cell: ({ row }) => {
          const v = row.original.avgFinishVariance;
          return (
            <span
              className={cn(
                'tabular-nums',
                v !== undefined && v > 0.05
                  ? 'text-danger'
                  : v !== undefined && v < -0.05
                    ? 'text-success'
                    : 'text-fg-muted'
              )}
            >
              {signedDays(v)}
              {row.original.tasksLate > 0 && (
                <span className="block text-[11px] text-fg-subtle">
                  {t('techRep.lateTasks', { n: f.number(row.original.tasksLate) })}
                </span>
              )}
            </span>
          );
        }
      },
      {
        id: 'delays',
        accessorFn: (r) => r.openDelays,
        header: t('techRep.col.delays'),
        meta: {
          label: t('techRep.col.delays'),
          exportValue: (r) =>
            r.openDelays ? `${r.openDelays}: ${r.delayCauses.map((c) => delayCause(c)).join(t('techRep.sep'))}` : 0
        },
        cell: ({ row }) =>
          row.original.openDelays ? (
            <span className="text-xs">
              <span className="font-medium text-danger tabular-nums">{f.number(row.original.openDelays)}</span>
              <span className="text-fg-muted">
                {' '}
                · {row.original.delayCauses.map((c) => delayCause(c)).join(t('techRep.sep'))}
              </span>
            </span>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      {
        id: 'failedMandatory',
        accessorFn: (r) => r.failedMandatory,
        header: t('techRep.col.failedMandatory'),
        meta: { label: t('techRep.col.failedMandatory'), align: 'end' },
        cell: ({ getValue }) => (
          <span className={cn('tabular-nums', getValue<number>() > 0 ? 'font-medium text-danger' : 'text-fg-muted')}>
            {f.number(getValue<number>())}
          </span>
        )
      }
    ],
    [pk, t, f, signedDays, delayCause]
  );

  const sk = useColumnKit<SystemProgressRow>();
  const systemColumns = useMemo<ColumnDef<SystemProgressRow>[]>(
    () => [
      {
        id: 'project',
        accessorFn: (r) => r.code,
        header: t('techRep.col.project'),
        meta: { label: t('techRep.col.project') },
        cell: ({ row }) => <ProjectLink id={row.original.projectId} code={row.original.code} />
      },
      sk.label(
        'system',
        t('techRep.col.system'),
        (r) => r.system,
        (r) => f.l(systemById[r.system]?.label)
      ),
      sk.number('areas', t('techRep.col.areas'), (r) => r.areas),
      sk.progress('approved', t('techRep.col.approved'), (r) => r.approvedPercent),
      sk.number('boqQty', t('techRep.col.boqQty'), (r) => r.boqQty),
      sk.number('executedQty', t('techRep.col.executedQty'), (r) => r.executedQty),
      sk.number('pendingQty', t('techRep.col.pendingQty'), (r) => r.pendingQty),
      sk.percent('executedPct', t('techRep.col.executedPct'), (r) => r.executedPct ?? 0)
    ],
    [sk, t, f]
  );

  const chips: FilterChip[] = [
    ...(search.period && tab === 'failed'
      ? [{ key: 'period', label: t('drill.period'), value: t(`drill.periods.${search.period}`) }]
      : []),
    ...(search.project ? [{ key: 'project', label: t('techRep.col.project'), value: codeOf(search.project) }] : []),
    ...(search.system
      ? [
          {
            key: 'system',
            label: t('techRep.col.system'),
            value: f.l(systemById[search.system as SystemId]?.label) || search.system
          }
        ]
      : []),
    ...(search.status && tab === 'failed'
      ? [{ key: 'status', label: t('techRep.col.status'), value: t(`techRep.filter.${search.status}`) }]
      : [])
  ];
  const canExport = can('technical', 'export') || can('projects', 'export');

  return (
    <div className={page}>
      <PageHeader title={t('techRep.title')} description={ownOnly ? t('techRep.subtitleOwn') : t('techRep.subtitle')} />
      <Tabs<TechnicalReportTab>
        value={tab}
        onChange={(id) => update({ tab: id === 'failed' ? undefined : id })}
        tabs={[
          { id: 'failed', label: t('techRep.tab.failed'), count: isLoading ? undefined : failed.length },
          { id: 'progress', label: t('techRep.tab.progress'), count: isLoading ? undefined : progressRows.length }
        ]}
      />
      <div className="flex flex-wrap items-end gap-3">
        {tab === 'failed' && (
          <label className="text-xs text-fg-subtle">
            {t('drill.period')}
            <Select
              className="mt-1 h-8 w-40 text-xs"
              value={period}
              onChange={(e) =>
                update({ period: e.target.value === 'all' ? undefined : (e.target.value as ReportPeriod) })
              }
            >
              {reportPeriods.map((p) => (
                <option key={p} value={p}>
                  {t(`drill.periods.${p}`)}
                </option>
              ))}
            </Select>
          </label>
        )}
        <label className="text-xs text-fg-subtle">
          {t('techRep.col.project')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.project ?? ''}
            onChange={(e) => update({ project: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('techRep.col.system')}
          <Select
            className="mt-1 h-8 w-44 text-xs"
            value={search.system ?? ''}
            onChange={(e) => update({ system: e.target.value || undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {f.l(s.label)}
              </option>
            ))}
          </Select>
        </label>
        {tab === 'failed' && (
          <label className="text-xs text-fg-subtle">
            {t('techRep.col.status')}
            <Select
              className="mt-1 h-8 w-44 text-xs"
              value={search.status ?? ''}
              onChange={(e) => update({ status: (e.target.value || undefined) as FailedTestFilter | undefined })}
            >
              <option value="">{t('drill.all')}</option>
              {failedTestFilters.map((s) => (
                <option key={s} value={s}>
                  {t(`techRep.filter.${s}`)}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof typeof search)} onClear={clear} />

      {tab === 'failed' ? (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              { label: t('techRep.tiles.failed'), value: f.number(failed.length) },
              {
                label: t('techRep.tiles.stillFailing'),
                value: f.number(failed.filter((r) => r.status === 'open').length),
                sub: t('techRep.tiles.retestSub', { n: f.number(failed.filter((r) => r.status === 'retest').length) })
              },
              {
                label: t('techRep.tiles.blocking'),
                value: f.number(failed.filter((r) => r.blocksCompletion).length),
                sub: t('techRep.tiles.blockingSub')
              },
              {
                label: t('techRep.tiles.avgOpen'),
                value: days(average(notPassed.map((r) => r.daysOpen))),
                sub: t('techRep.tiles.avgOpenSub')
              }
            ]}
          />
          <p className="text-xs text-fg-subtle">{t('techRep.failedNote')}</p>
          <DataTable<FailedTestRow>
            data={failed}
            columns={failedColumns}
            getRowId={(r) => r.id}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pinned={['project']}
            exportName="failed-tests"
            exportTitle={t('techRep.tab.failed')}
            canExport={canExport}
            searchPlaceholder={t('techRep.searchFailed')}
            initialSorting={[{ id: 'daysOpen', desc: true }]}
            // Opens the checklist the result belongs to, with every item and its review.
            onRowClick={(r) => router.history.push(`/technical/testing?open=${encodeURIComponent(r.checklistId)}`)}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title={t('techRep.byProject')} />
              <DataTable<FailedTestCount>
                flush
                data={byProject}
                columns={projectCountColumns}
                getRowId={(r) => r.key}
                isLoading={isLoading}
                isError={isError}
                onRetry={refetch}
                exportName="failed-tests-by-project"
                exportTitle={t('techRep.byProject')}
                canExport={canExport}
                pageSize={10}
                onRowClick={(r) => update({ project: r.key })}
              />
            </Card>
            <Card>
              <CardHeader title={t('techRep.bySystem')} />
              <DataTable<FailedTestCount>
                flush
                data={bySystem}
                columns={systemCountColumns}
                getRowId={(r) => r.key}
                isLoading={isLoading}
                isError={isError}
                onRetry={refetch}
                exportName="failed-tests-by-system"
                exportTitle={t('techRep.bySystem')}
                canExport={canExport}
                pageSize={10}
                onRowClick={(r) => update({ system: r.key })}
              />
            </Card>
          </div>
        </>
      ) : (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              { label: t('techRep.tiles.projects'), value: f.number(progressRows.length) },
              {
                label: t('techRep.tiles.avgProgress'),
                value: f.percent(average(progressRows.map((r) => r.approvedPercent)) ?? 0),
                sub: t('techRep.tiles.pendingSub', {
                  n: f.number(progressRows.reduce((s, r) => s + r.pendingReports, 0))
                })
              },
              {
                label: t('techRep.tiles.overdue'),
                value: f.number(progressRows.reduce((s, r) => s + r.tasksOverdue, 0)),
                sub: t('techRep.tiles.delaysSub', { n: f.number(progressRows.reduce((s, r) => s + r.openDelays, 0)) })
              },
              {
                label: t('techRep.tiles.failedMandatory'),
                value: f.number(progressRows.reduce((s, r) => s + r.failedMandatory, 0))
              }
            ]}
          />
          <p className="text-xs text-fg-subtle">{t('techRep.progressNote')}</p>
          <DataTable<ProgressRow>
            data={progressRows}
            columns={progressColumns}
            getRowId={(r) => r.projectId}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pinned={['project']}
            exportName="technical-progress"
            exportTitle={t('techRep.tab.progress')}
            canExport={canExport}
            searchPlaceholder={t('techRep.searchProgress')}
            onRowClick={(r) => void navigate({ to: '/projects/$projectId', params: { projectId: r.projectId } })}
          />
          <Card>
            <CardHeader title={t('techRep.bySystemProgress')} subtitle={t('techRep.bySystemProgressSub')} />
            <DataTable<SystemProgressRow>
              flush
              data={systemRows}
              columns={systemColumns}
              getRowId={(r) => r.id}
              isLoading={isLoading}
              isError={isError}
              onRetry={refetch}
              exportName="technical-progress-by-system"
              exportTitle={t('techRep.bySystemProgress')}
              canExport={canExport}
              onRowClick={(r) => void navigate({ to: '/projects/$projectId', params: { projectId: r.projectId } })}
            />
          </Card>
        </>
      )}
    </div>
  );
}
