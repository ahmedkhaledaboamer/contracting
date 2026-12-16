import { useMemo, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import {
  Building2Icon,
  CalendarIcon,
  FolderKanbanIcon,
  KanbanIcon,
  LayoutGridIcon,
  PlusIcon,
  TableIcon
} from 'lucide-react';
import { projectStatuses, type Project, type ProjectStatus } from '../../../types/operations';

import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { projectProgress } from '../../../utils/projects';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { KanbanBoard } from '../../../components/ui/KanbanBoard';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatTiles } from '../../../components/ui/StatTiles';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useProjects, useUnregistered } from '../../operations/api';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { projectKeys } from '../../../lib/api/queryKeys';
import { projectsRepository } from '../../../features/projects/repository';
import { errorText } from '../../../lib/api/errorText';
import { FormDialog } from '../../../components/ui/FormDialog';
import { changeReasonSchema, statusNeedsReason } from '../schemas';
import { useClientById, useEmployeeById } from '../../../hooks/useLookups';
import { useProjectDrilldown } from '../../../hooks/useProjectDrilldown';
import { teamBlocker } from '../team';

type View = 'table' | 'cards' | 'kanban';

function ProjectCard({ p }: { p: Project }) {
  const employeeById = useEmployeeById();
  const clientById = useClientById();
  const f = useFormat();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const progress = projectProgress(p);
  const pm = employeeById(p.pmId);
  return (
    // The whole card opens the project; the title link is the keyboard and new-tab route to the same page.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <article
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a, button')) return;
        void navigate({ to: '/projects/$projectId', params: { projectId: p.id } });
      }}
      className="cursor-pointer rounded-lg border border-line bg-surface p-3 shadow-card transition-colors hover:border-line-strong"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-fg-subtle">{p.code}</span>
        <StatusBadge status={p.health} />
      </div>
      <Link
        to="/projects/$projectId"
        params={{ projectId: p.id }}
        onPointerDown={(e) => e.stopPropagation()}
        className="mt-1.5 block text-[13px] font-medium leading-snug hover:text-accent"
      >
        {f.l(p.title)}
      </Link>
      {teamBlocker(p) && <p className="mt-1 text-[11px] font-medium text-warning">{t('projects.teamGate.title')}</p>}
      <p className="mt-1 flex items-center gap-1.5 text-xs text-fg-muted">
        <Building2Icon className="size-3 shrink-0" />
        <span className="truncate">{f.l(clientById(p.clientId)?.name)}</span>
      </p>
      <div className="mt-2.5 flex items-center gap-2">
        <ProgressBar
          value={progress}
          tone={p.health === 'delayed' ? 'danger' : p.health === 'atRisk' ? 'warning' : 'success'}
          label={t('common.progress')}
        />
        <span className="text-xs tabular-nums text-fg-subtle">{f.percent(progress)}</span>
      </div>
      <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-[11px] text-fg-subtle">
        <span className="inline-flex items-center gap-1">
          <CalendarIcon className="size-3" />
          {f.date(p.endDate)}
        </span>
        <Avatar name={f.l(pm?.name)} seed={pm?.id} size="xs" />
      </div>
    </article>
  );
}

export function ProjectsPage() {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canSeeCost } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<Project>();
  const { data, isLoading, isError, refetch } = useProjects();
  const waiting = useUnregistered();
  /** PRJ-03: stopping or resuming asks why first. */
  const [holding, setHolding] = useState<{ id: string; status: ProjectStatus } | null>(null);
  const statusDone = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setHolding(null);
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const setStatus = useCommand(
    projectsRepository.setStatus,
    ({ id, status, reason }: { id: string; status: ProjectStatus; reason?: string }) => ({ id, status, reason }),
    {
      optimistic: [
        optimistic<Project[], { id: string; status: ProjectStatus }>(projectKeys.list(), (rows, { id, status }) =>
          rows.map((x) => (x.id === id ? { ...x, status } : x))
        )
      ]
    }
  );
  const [view, setView] = useState<View>('table');
  const { match: drillMatch, chips: drillChips } = useProjectDrilldown();
  const rows = useMemo(() => (data ?? []).filter((p) => inScope(p) && drillMatch(p)), [data, inScope, drillMatch]);
  const canEdit = can('projects', 'edit');
  const open = rows.filter((p) => p.status !== 'completed');
  const count = (h: string) => f.number(open.filter((p) => p.health === h).length);
  const value = open.reduce((s, p) => s + p.value, 0);

  const columns = useMemo<ColumnDef<Project>[]>(
    () => [
      k.code(t('projects.col.code'), (r) => r.code),
      k.text('title', t('projects.col.title'), (r) => f.l(r.title), true),
      k.client(t('projects.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.employee('pm', t('projects.col.pm'), (r) => r.pmId),
      k.status('status', t('projects.col.status'), (r) => r.status),
      k.status('health', t('projects.col.health'), (r) => r.health),
      k.progress('progress', t('common.progress'), (r) => projectProgress(r)),
      ...(canSeeCost ? [k.money('value', t('projects.col.value'), (r) => r.value)] : []),
      k.date('end', t('projects.col.end'), (r) => r.endDate)
    ],

    [k, f, t, canSeeCost]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('projects.title')}
        description={t('projects.subtitle')}
        actions={
          <>
            <SegmentedControl<View>
              ariaLabel={t('projects.view')}
              value={view}
              onChange={setView}
              options={[
                {
                  value: 'table',
                  label: (
                    <>
                      <TableIcon />
                      {t('projects.table')}
                    </>
                  )
                },
                {
                  value: 'cards',
                  label: (
                    <>
                      <LayoutGridIcon />
                      {t('projects.cards')}
                    </>
                  )
                },
                {
                  value: 'kanban',
                  label: (
                    <>
                      <KanbanIcon />
                      {t('projects.kanban')}
                    </>
                  )
                }
              ]}
            />

            <Button
              variant="primary"
              size="sm"
              icon={<PlusIcon />}
              onClick={() => navigate({ to: '/projects/new' })}
              disabledReason={can('projects', 'create') ? undefined : t('common.noPermission')}
            >
              {t('projects.register')}
            </Button>
          </>
        }
      />
      {drillChips}

      {(waiting.data ?? []).map((h) => (
        <HandoverBanner
          key={h.id}
          fromDept="sales"
          fromStep={t('projects.fromQuotation', { code: h.quotationCode })}
          code={h.code}
          by={f.l(employeeById(h.ownerId)?.name)}
          date={h.createdAt}
          onView={() => navigate({ to: '/projects/new', search: { handoff: h.id } })}
        />
      ))}
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('projects.open'),
            value: f.number(open.length),
            sub: canSeeCost ? f.money(value, { compact: true }) : undefined
          },
          { label: t('status.onTrack'), value: count('onTrack') },
          { label: t('status.atRisk'), value: count('atRisk') },
          { label: t('status.delayed'), value: count('delayed') }
        ]}
      />

      {view === 'table' ? (
        <DataTable<Project>
          data={rows}
          columns={columns}
          getRowId={(r) => r.id}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
          pinned={['code']}
          importEntity={['projects', 'installments']}
          exportName="projects"
          exportTitle={t('projects.title')}
          canExport={can('projects', 'export')}
          searchPlaceholder={t('projects.search')}
          onRowClick={(r) => navigate({ to: '/projects/$projectId', params: { projectId: r.id } })}
          filters={[
            {
              columnId: 'status',
              label: t('projects.col.status'),
              options: projectStatuses.map((s) => ({ value: s, label: t(`status.${s}`) }))
            },
            {
              columnId: 'health',
              label: t('projects.col.health'),
              options: ['onTrack', 'atRisk', 'delayed'].map((s) => ({ value: s, label: t(`status.${s}`) }))
            }
          ]}
          initialFilters={
            new URLSearchParams(window.location.search).get('health')
              ? [{ id: 'health', value: new URLSearchParams(window.location.search).get('health') }]
              : []
          }
          emptyState={
            <EmptyState
              icon={FolderKanbanIcon}
              title={t('projects.emptyTitle')}
              description={t('projects.emptyBody')}
            />
          }
        />
      ) : isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-lg" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={FolderKanbanIcon} title={t('projects.emptyTitle')} description={t('projects.emptyBody')} />
        </Card>
      ) : view === 'cards' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {rows.map((p) => (
            <ProjectCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <KanbanBoard<Project, ProjectStatus>
          columns={projectStatuses.map((s) => ({ id: s, label: t(`status.${s}`) }))}
          items={rows}
          getId={(p) => p.id}
          getColumn={(p) => p.status}
          canMove={canEdit}
          renderCard={(p) => <ProjectCard p={p} />}
          onMove={(p, status) =>
            statusNeedsReason(p.status, status)
              ? setHolding({ id: p.id, status })
              : setStatus.mutate({ id: p.id, status }, statusDone)
          }
        />
      )}
      <FormDialog
        key={holding ? `${holding.id}-${holding.status}` : 'none'}
        schema={changeReasonSchema}
        serverError={setStatus.error}
        open={holding !== null}
        onClose={() => setHolding(null)}
        title={t('projects.schedule.holdTitle')}
        submitLabel={t('common.save')}
        busy={setStatus.isPending}
        fields={[
          { name: 'reason', label: t('projects.schedule.holdReason'), type: 'textarea', required: true, full: true }
        ]}
        onSubmit={(v) => holding && setStatus.mutate({ ...holding, reason: v.reason }, statusDone)}
      />
    </div>
  );
}
