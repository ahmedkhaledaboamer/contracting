import { useCallback, useMemo } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { HistoryIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { SystemId } from '../../../types/domain';
import { cityById } from '../../../config/cities';
import { systems, systemById } from '../../../config/systems';
import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useDepartmentStaff, useEmployeeById } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { currentTime } from '../../../lib/dates';
import { page } from '../../../lib/layout';
import {
  parsePresalesReportsSearch,
  reportPeriods,
  type PresalesReportStatus,
  type PresalesReportTab,
  type ReportPeriod
} from '../../../lib/drilldownSearch';
import { inPeriod, periodsFor } from '../../../utils/periods';
import { Badge } from '../../../components/ui/Badge';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { Tabs } from '../../../components/ui/Tabs';
import { cn } from '../../../lib/cn';
import { useBoqs, useSurveys } from '../../handoff/api';
import {
  DEFAULT_SURVEY_TARGET_DAYS,
  boqRevisions,
  revisionSummary,
  surveyTurnaround,
  turnaroundByEngineer,
  turnaroundSummary,
  type BoqRevisionRow,
  type EngineerTurnaround,
  type SurveyTurnaroundRow
} from '../reports';

const surveyStatuses: PresalesReportStatus[] = ['requested', 'scheduled', 'completed'];
const boqStatuses: PresalesReportStatus[] = ['draft', 'submitted', 'approved', 'rejected', 'quoted'];
const targets = [1, 2, 3, 5, 7, 10, 14];

export function PresalesReportsPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, role, user, canSeeCost } = usePermission();
  const inScope = useDataScope();
  const engineers = useDepartmentStaff('presales');
  const employeeById = useEmployeeById();
  const surveysQ = useSurveys();
  const boqsQ = useBoqs();
  const { search, update, remove, clear } = useDrilldownSearch(parsePresalesReportsSearch);
  const tab: PresalesReportTab = search.tab ?? 'turnaround';
  const period: ReportPeriod = search.period ?? 'all';
  const target = search.target ?? DEFAULT_SURVEY_TARGET_DAYS;
  /** A pre-sales engineer sees his own surveys and BOQs; managers and the CEO/GM see everyone's. */
  const ownOnly = role === 'presalesEngineer';
  const isLoading = surveysQ.isLoading || boqsQ.isLoading;
  const isError = surveysQ.isError || boqsQ.isError;
  const refetch = () => {
    void surveysQ.refetch();
    void boqsQ.refetch();
  };

  const inRange = useMemo(() => {
    const range = period === 'all' ? undefined : periodsFor(period, currentTime()).current;
    return (iso?: string) => !range || (iso !== undefined && inPeriod(iso, range));
  }, [period]);
  const days = useCallback(
    (n?: number) => (n === undefined ? '—' : t('psRep.days', { n: f.number(n, { maximumFractionDigits: 1 }) })),
    [t, f]
  );

  const allSurveyRows = useMemo(() => {
    const own = (surveysQ.data ?? []).filter((s) => inScope(s) && (!ownOnly || s.engineerId === user.id));
    return surveyTurnaround(own, boqsQ.data ?? [], target, new Date(currentTime())).filter(
      (r) =>
        inRange(r.requestedAt) &&
        (!search.engineer || r.engineerId === search.engineer) &&
        (!search.system || r.systems.includes(search.system as SystemId))
    );
  }, [surveysQ.data, boqsQ.data, inScope, ownOnly, user.id, target, inRange, search.engineer, search.system]);
  const surveyRows = useMemo(
    () =>
      allSurveyRows.filter(
        (r) =>
          (!search.status || !surveyStatuses.includes(search.status) || r.status === search.status) &&
          (!search.over || r.overTarget)
      ),
    [allSurveyRows, search.status, search.over]
  );
  const surveyTotals = turnaroundSummary(surveyRows);
  const engineerRows = useMemo(() => turnaroundByEngineer(surveyRows), [surveyRows]);

  const boqRows = useMemo(() => {
    const own = (boqsQ.data ?? []).filter((b) => inScope(b) && (!ownOnly || b.surveyBy === user.id));
    return boqRevisions(own).filter(
      (r) =>
        inRange(r.surveyDate) &&
        (!search.engineer || r.engineerId === search.engineer) &&
        (!search.status || !boqStatuses.includes(search.status) || r.status === search.status) &&
        (!search.system || r.systems.includes(search.system as SystemId))
    );
  }, [boqsQ.data, inScope, ownOnly, user.id, inRange, search.engineer, search.status, search.system]);
  const boqTotals = revisionSummary(boqRows);

  const sk = useColumnKit<SurveyTurnaroundRow>();
  const surveyColumns = useMemo<ColumnDef<SurveyTurnaroundRow>[]>(
    () => [
      {
        id: 'code',
        accessorFn: (r) => r.code,
        header: t('psRep.col.survey'),
        meta: { label: t('psRep.col.survey') },
        cell: ({ row }) => (
          <Link
            to="/presales/surveys"
            search={{ survey: row.original.code }}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs text-accent hover:underline"
          >
            {row.original.code}
          </Link>
        )
      },
      sk.client(t('psRep.col.client'), (r) => r.clientId),
      sk.clientPhone((r) => r.clientId),
      sk.label(
        'city',
        t('psRep.col.city'),
        (r) => r.cityId,
        (r) => f.l(cityById[r.cityId]?.name)
      ),
      sk.employee('engineer', t('psRep.col.engineer'), (r) => r.engineerId),
      sk.status('status', t('psRep.col.status'), (r) => r.status),
      sk.date('requested', t('psRep.col.requested'), (r) => r.requestedAt),
      sk.date('scheduled', t('psRep.col.scheduled'), (r) => r.scheduledAt),
      sk.date('completed', t('psRep.col.completed'), (r) => r.completedAt),
      {
        id: 'turnaround',
        accessorFn: (r) => r.elapsed,
        header: t('psRep.col.requestToComplete'),
        meta: { label: t('psRep.col.requestToComplete'), align: 'end' },
        cell: ({ row }) => {
          const r = row.original;
          return (
            <span className="inline-flex items-center gap-1.5">
              {r.overTarget ? (
                <Badge tone="danger" dot>
                  {days(r.elapsed)}
                </Badge>
              ) : (
                <span className="tabular-nums text-fg-muted">{days(r.elapsed)}</span>
              )}
              {r.status !== 'completed' && <span className="text-[11px] text-fg-subtle">{t('psRep.waiting')}</span>}
            </span>
          );
        }
      },
      {
        id: 'toBoq',
        accessorFn: (r) => r.completeToBoq ?? -1,
        header: t('psRep.col.completeToBoq'),
        meta: { label: t('psRep.col.completeToBoq'), align: 'end', exportValue: (r) => r.completeToBoq ?? '' },
        cell: ({ row }) => <span className="tabular-nums text-fg-muted">{days(row.original.completeToBoq)}</span>
      },
      {
        id: 'boq',
        accessorFn: (r) => r.boqCode ?? '',
        header: t('psRep.col.boq'),
        meta: { label: t('psRep.col.boq') },
        cell: ({ row }) =>
          row.original.boqCode ? (
            <Link
              to="/presales/boq/$code"
              params={{ code: row.original.boqCode }}
              onClick={(e) => e.stopPropagation()}
              className="font-mono text-xs text-accent hover:underline"
            >
              {row.original.boqCode}
            </Link>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      }
    ],
    [sk, t, f, days]
  );

  const ek = useColumnKit<EngineerTurnaround>();
  const engineerColumns = useMemo<ColumnDef<EngineerTurnaround>[]>(
    () => [
      ek.employee('engineer', t('psRep.col.engineer'), (r) => r.engineerId),
      ek.number('surveys', t('psRep.col.surveys'), (r) => r.surveys),
      ek.number('completed', t('psRep.col.completedCount'), (r) => r.completed),
      ek.number('open', t('psRep.col.open'), (r) => r.open),
      {
        id: 'avg',
        accessorFn: (r) => r.avgRequestToComplete ?? -1,
        header: t('psRep.col.avgTurnaround'),
        meta: {
          label: t('psRep.col.avgTurnaround'),
          align: 'end',
          exportValue: (r) => (r.avgRequestToComplete === undefined ? '' : Math.round(r.avgRequestToComplete * 10) / 10)
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'tabular-nums',
              (row.original.avgRequestToComplete ?? 0) > target ? 'font-medium text-danger' : 'text-fg-muted'
            )}
          >
            {days(row.original.avgRequestToComplete)}
          </span>
        )
      },
      {
        id: 'avgBoq',
        accessorFn: (r) => r.avgCompleteToBoq ?? -1,
        header: t('psRep.col.avgToBoq'),
        meta: {
          label: t('psRep.col.avgToBoq'),
          align: 'end',
          exportValue: (r) => (r.avgCompleteToBoq === undefined ? '' : Math.round(r.avgCompleteToBoq * 10) / 10)
        },
        cell: ({ row }) => <span className="tabular-nums text-fg-muted">{days(row.original.avgCompleteToBoq)}</span>
      },
      ek.number('over', t('psRep.col.overTarget'), (r) => r.overTarget)
    ],
    [ek, t, days, target]
  );

  const bk = useColumnKit<BoqRevisionRow>();
  const boqColumns = useMemo<ColumnDef<BoqRevisionRow>[]>(
    () => [
      {
        id: 'code',
        accessorFn: (r) => r.code,
        header: t('psRep.col.boq'),
        meta: { label: t('psRep.col.boq') },
        cell: ({ row }) => (
          <Link
            to="/presales/boq/$code"
            params={{ code: row.original.code }}
            onClick={(e) => e.stopPropagation()}
            className="font-mono text-xs text-accent hover:underline"
          >
            {row.original.code}
          </Link>
        )
      },
      bk.client(t('psRep.col.client'), (r) => r.clientId),
      bk.clientPhone((r) => r.clientId),
      bk.employee('engineer', t('psRep.col.engineer'), (r) => r.engineerId),
      bk.status('status', t('psRep.col.status'), (r) => r.status),
      bk.systems(t('psRep.col.systems'), (r) => r.systems),
      {
        id: 'version',
        accessorFn: (r) => r.version,
        header: t('psRep.col.version'),
        meta: { label: t('psRep.col.version'), exportValue: (r) => `v${r.version} (${r.versions})` },
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            v{f.number(row.original.version)}
            <span className="text-fg-subtle"> · {t('psRep.versions', { n: f.number(row.original.versions) })}</span>
          </span>
        )
      },
      ...(canSeeCost
        ? [
            bk.money('firstCost', t('psRep.col.firstCost'), (r) => r.firstCost),
            bk.money('currentCost', t('psRep.col.currentCost'), (r) => r.currentCost),
            {
              id: 'change',
              accessorFn: (r) => r.change,
              header: t('psRep.col.change'),
              meta: {
                label: t('psRep.col.change'),
                align: 'end',
                exportValue: (r) => Math.round(r.change)
              },
              cell: ({ row }) => {
                const r = row.original;
                if (Math.abs(r.change) < 0.5) return <span className="text-fg-subtle">—</span>;
                return (
                  <span className={cn('tabular-nums font-medium', r.change > 0 ? 'text-danger' : 'text-success')}>
                    {r.change > 0 ? '+' : '−'}
                    {f.money(Math.abs(r.change), { compact: true })}
                  </span>
                );
              }
            } satisfies ColumnDef<BoqRevisionRow>,
            {
              id: 'changePct',
              accessorFn: (r) => r.changePct ?? 0,
              header: t('psRep.col.changePct'),
              meta: {
                label: t('psRep.col.changePct'),
                align: 'end',
                exportValue: (r) => (r.changePct === undefined ? '' : Math.round(r.changePct * 10) / 10)
              },
              cell: ({ row }) => {
                const pct = row.original.changePct;
                if (pct === undefined || Math.abs(pct) < 0.05) return <span className="text-fg-subtle">—</span>;
                return (
                  <span className={cn('tabular-nums', pct > 0 ? 'text-danger' : 'text-success')}>
                    {pct > 0 ? '+' : '−'}
                    {f.percent(Math.abs(pct), 1)}
                  </span>
                );
              }
            } satisfies ColumnDef<BoqRevisionRow>
          ]
        : []),
      bk.number('rejections', t('psRep.col.rejections'), (r) => r.rejections.length),
      {
        id: 'reasons',
        accessorFn: (r) => r.rejections.map((x) => x.reason || t('psRep.noReason')).join('; '),
        header: t('psRep.col.reasons'),
        enableSorting: false,
        meta: { label: t('psRep.col.reasons') },
        cell: ({ row }) =>
          row.original.rejections.length ? (
            <ul className="max-w-[280px] space-y-0.5 text-xs text-fg-muted">
              {row.original.rejections.map((x) => (
                <li key={`${x.version}-${x.at}`} className="truncate" title={x.reason || t('psRep.noReason')}>
                  <span className="text-fg-subtle">v{f.number(x.version)} · </span>
                  {x.reason || t('psRep.noReason')}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-fg-subtle">—</span>
          )
      },
      bk.employee('approver', t('psRep.col.approver'), (r) => r.approvedBy ?? ''),
      bk.date('submitted', t('psRep.col.submitted'), (r) => r.firstSubmittedAt),
      {
        id: 'toApproval',
        accessorFn: (r) => r.daysToApproval ?? -1,
        header: t('psRep.col.toApproval'),
        meta: { label: t('psRep.col.toApproval'), align: 'end', exportValue: (r) => r.daysToApproval ?? '' },
        cell: ({ row }) => <span className="tabular-nums text-fg-muted">{days(row.original.daysToApproval)}</span>
      },
      bk.actions((r) =>
        r.versions > 1 ? (
          <Link
            to="/presales/boq/$code"
            params={{ code: r.code }}
            search={{ history: 1 }}
            aria-label={t('psRep.history', { code: r.code })}
            title={t('psRep.history', { code: r.code })}
            className="inline-flex size-7 items-center justify-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
          >
            <HistoryIcon className="size-4" />
          </Link>
        ) : null
      )
    ],
    [bk, t, f, days, canSeeCost]
  );

  const statusOptions = tab === 'turnaround' ? surveyStatuses : boqStatuses;
  const statusValue = search.status && statusOptions.includes(search.status) ? search.status : '';
  const chips: FilterChip[] = [
    ...(search.period ? [{ key: 'period', label: t('drill.period'), value: t(`drill.periods.${search.period}`) }] : []),
    ...(search.engineer
      ? [
          {
            key: 'engineer',
            label: t('psRep.col.engineer'),
            value: f.l(employeeById(search.engineer)?.name) || search.engineer
          }
        ]
      : []),
    ...(statusValue ? [{ key: 'status', label: t('psRep.col.status'), value: t(`status.${statusValue}`) }] : []),
    ...(search.system
      ? [
          {
            key: 'system',
            label: t('psRep.system'),
            value: f.l(systemById[search.system as SystemId]?.label) || search.system
          }
        ]
      : []),
    ...(search.over && tab === 'turnaround'
      ? [{ key: 'over', label: t('psRep.overTarget'), value: t('psRep.yes') }]
      : [])
  ];

  return (
    <div className={page}>
      <PageHeader title={t('psRep.title')} description={ownOnly ? t('psRep.subtitleOwn') : t('psRep.subtitle')} />
      <Tabs<PresalesReportTab>
        value={tab}
        onChange={(id) => update({ tab: id === 'turnaround' ? undefined : id, status: undefined, over: undefined })}
        tabs={[
          { id: 'turnaround', label: t('psRep.tab.turnaround'), count: isLoading ? undefined : surveyRows.length },
          { id: 'revisions', label: t('psRep.tab.revisions'), count: isLoading ? undefined : boqRows.length }
        ]}
      />
      <div className="flex flex-wrap items-end gap-3">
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
        {!ownOnly && (
          <label className="text-xs text-fg-subtle">
            {t('psRep.col.engineer')}
            <Select
              className="mt-1 h-8 w-44 text-xs"
              value={search.engineer ?? ''}
              onChange={(e) => update({ engineer: e.target.value || undefined })}
            >
              <option value="">{t('drill.all')}</option>
              {engineers.map((e) => (
                <option key={e.id} value={e.id}>
                  {f.l(e.name)}
                </option>
              ))}
            </Select>
          </label>
        )}
        <label className="text-xs text-fg-subtle">
          {t('psRep.col.status')}
          <Select
            className="mt-1 h-8 w-36 text-xs"
            value={statusValue}
            onChange={(e) => update({ status: (e.target.value || undefined) as PresalesReportStatus | undefined })}
          >
            <option value="">{t('drill.all')}</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-xs text-fg-subtle">
          {t('psRep.system')}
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
        {tab === 'turnaround' && (
          <>
            <label className="text-xs text-fg-subtle">
              {t('psRep.target')}
              <Select
                className="mt-1 h-8 w-28 text-xs"
                value={String(target)}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  update({ target: n === DEFAULT_SURVEY_TARGET_DAYS ? undefined : n });
                }}
              >
                {targets.map((n) => (
                  <option key={n} value={n}>
                    {t('psRep.days', { n: f.number(n) })}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex h-8 items-center gap-2 text-xs text-fg-muted">
              <input
                type="checkbox"
                className="size-3.5 accent-[var(--color-highlight)]"
                checked={Boolean(search.over)}
                onChange={(e) => update({ over: e.target.checked ? 1 : undefined })}
              />
              {t('psRep.overOnly')}
            </label>
          </>
        )}
      </div>
      <FilterChips chips={chips} onRemove={(key) => remove(key as keyof typeof search)} onClear={clear} />

      {tab === 'turnaround' ? (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              {
                label: t('psRep.tiles.surveys'),
                value: f.number(surveyTotals.surveys),
                sub: t('psRep.tiles.completedSub', { n: f.number(surveyTotals.completed) })
              },
              { label: t('psRep.tiles.avgTurnaround'), value: days(surveyTotals.avgRequestToComplete) },
              { label: t('psRep.tiles.avgToBoq'), value: days(surveyTotals.avgCompleteToBoq) },
              {
                label: t('psRep.tiles.overTarget'),
                value: f.number(surveyTotals.overTarget),
                sub: t('psRep.tiles.targetSub', { n: f.number(target) })
              }
            ]}
          />
          <p className="text-xs text-fg-subtle">{t('psRep.targetNote', { n: f.number(target) })}</p>
          <DataTable<SurveyTurnaroundRow>
            data={surveyRows}
            columns={surveyColumns}
            getRowId={(r) => r.id}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pinned={['code']}
            exportName="survey-turnaround"
            exportTitle={t('psRep.tab.turnaround')}
            canExport={can('presales', 'export')}
            searchPlaceholder={t('psRep.searchSurveys')}
            initialSorting={[{ id: 'turnaround', desc: true }]}
            onRowClick={(r) => void navigate({ to: '/presales/surveys', search: { survey: r.code } })}
          />
          {!ownOnly && (
            <Card>
              <CardHeader title={t('psRep.byEngineer')} subtitle={t('psRep.byEngineerSub')} />
              <DataTable<EngineerTurnaround>
                flush
                data={engineerRows}
                columns={engineerColumns}
                getRowId={(r) => r.engineerId}
                isLoading={isLoading}
                isError={isError}
                onRetry={refetch}
                exportName="survey-turnaround-by-engineer"
                exportTitle={t('psRep.byEngineer')}
                canExport={can('presales', 'export')}
                onRowClick={(r) => update({ engineer: r.engineerId })}
              />
            </Card>
          )}
        </>
      ) : (
        <>
          <StatTiles
            isLoading={isLoading}
            tiles={[
              { label: t('psRep.tiles.boqs'), value: f.number(boqTotals.boqs) },
              {
                label: t('psRep.tiles.revised'),
                value: f.number(boqTotals.revised),
                sub: t('psRep.tiles.rejectedSub', { n: f.number(boqTotals.rejected) })
              },
              ...(canSeeCost
                ? [
                    {
                      label: t('psRep.tiles.avgChange'),
                      value:
                        boqTotals.avgChangePct === undefined
                          ? '—'
                          : `${boqTotals.avgChangePct > 0 ? '+' : ''}${f.percent(boqTotals.avgChangePct, 1)}`,
                      sub: t('psRep.tiles.avgChangeSub')
                    }
                  ]
                : []),
              { label: t('psRep.tiles.avgApproval'), value: days(boqTotals.avgDaysToApproval) }
            ]}
          />
          <p className="text-xs text-fg-subtle">{t('psRep.revisionNote')}</p>
          <DataTable<BoqRevisionRow>
            data={boqRows}
            columns={boqColumns}
            getRowId={(r) => r.code}
            isLoading={isLoading}
            isError={isError}
            onRetry={refetch}
            pinned={['code']}
            exportName="boq-revisions"
            exportTitle={t('psRep.tab.revisions')}
            canExport={can('presales', 'export')}
            searchPlaceholder={t('psRep.searchBoqs')}
            onRowClick={(r) => void navigate({ to: '/presales/boq/$code', params: { code: r.code } })}
          />
        </>
      )}
    </div>
  );
}
