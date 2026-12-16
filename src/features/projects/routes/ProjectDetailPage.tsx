import { baselineApproved, scheduleOpen } from '../baselineStatus';
import { useState } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeftIcon, Building2Icon, GitBranchIcon, UsersIcon } from 'lucide-react';
import { projectStatuses, type ProjectStatus } from '../../../types/operations';

import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { projectProgress } from '../../../utils/projects';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { VariationsTab } from '../components/VariationsTab';
import { ErrorState } from '../../../components/ui/ErrorState';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { Select } from '../../../components/ui/Input';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Tabs } from '../../../components/ui/Tabs';
import { useProject } from '../../operations/api';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { parseProjectDetailSearch, type ProjectDetailTab } from '../../../lib/drilldownSearch';
import { OperationsChain } from '../../operations/components/OperationsChain';
import {
  DocumentsTab,
  FinancialsTab,
  HealthBadges,
  IssuesTab,
  MaterialsTab,
  OverviewTab,
  ScheduleTab,
  SiteReportsTab,
  TeamTab,
  TimelineTab
} from '../components/ProjectTabs';
import { optimistic, useCommand } from '../../../lib/api/useCommand';
import { projectKeys } from '../../../lib/api/queryKeys';
import { projectsRepository } from '../../../features/projects/repository';
import type { Project } from '../../../types/operations';
import { useClientById, useDepartmentStaff, useEmployeeById, useMaterialRequestList } from '../../../hooks/useLookups';
import { teamBlocker } from '../team';
import { skipsStep } from '../readiness';
import { errorText } from '../../../lib/api/errorText';
import { FormDialog } from '../../../components/ui/FormDialog';
import { changeReasonSchema, projectDetailsSchema, statusNeedsReason } from '../schemas';
import { PencilIcon } from 'lucide-react';

/** Edits the title, planned dates and Project Manager; value and BOQ change only through a variation. */
function ProjectDetailsDialog({ p, open, onClose }: { p: Project; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const managers = useDepartmentStaff('projects');
  const employeeById = useEmployeeById();
  const save = useCommand(projectsRepository.updateDetails);
  const planning = () => scheduleOpen(p);
  return (
    <FormDialog
      key={open ? p.id : 'closed'}
      schema={projectDetailsSchema}
      serverError={save.error}
      open={open}
      onClose={onClose}
      title={t('opsForms.project.edit')}
      description={t('opsForms.project.hint')}
      submitLabel={t('common.save')}
      busy={save.isPending}
      initial={{
        title: f.l(p.title),
        startDate: p.startDate.slice(0, 10),
        endDate: p.endDate.slice(0, 10),
        pmId: p.pmId
      }}
      fields={[
        { name: 'title', label: t('projects.col.title'), required: true, full: true },
        // Once work started the dates move by a schedule change (Schedule tab).
        { name: 'startDate', label: t('projects.start'), type: 'date', required: true, showWhen: planning },
        { name: 'endDate', label: t('projects.col.end'), type: 'date', required: true, showWhen: planning },
        {
          name: 'pmId',
          label: t('projects.col.pm'),
          type: 'select',
          required: true,
          full: true,
          options: [
            ...(managers.some((e) => e.id === p.pmId)
              ? []
              : [{ value: p.pmId, label: f.l(employeeById(p.pmId)?.name) || p.pmId }]),
            ...managers.map((e) => ({ value: e.id, label: f.l(e.name) }))
          ]
        }
      ]}
      onSubmit={(v) =>
        save.mutate(
          { id: p.id, ...v },
          {
            onSuccess: () => {
              toast.success(t('common.updated'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

type TabId = ProjectDetailTab;

export function ProjectDetailPage() {
  const materialRequests = useMaterialRequestList();
  const employeeById = useEmployeeById();
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, canSeeCost, canNav } = usePermission();
  const { projectId } = useParams({ strict: false }) as { projectId?: string };
  const { data: p, isLoading, isError, refetch } = useProject(projectId);
  // A link may open a tab directly, for example the team from an approval notification.
  const { search } = useDrilldownSearch(parseProjectDetailSearch);
  const [tab, setTab] = useState<TabId>(search.tab ?? 'overview');
  const [editingDetails, setEditingDetails] = useState(false);
  const setStatus = useCommand(
    projectsRepository.setStatus,
    ({ status, reason }: { status: ProjectStatus; reason?: string }) => ({ id: projectId ?? '', status, reason }),
    {
      optimistic: [
        optimistic<Project, { status: ProjectStatus }>(projectKeys.detail(projectId ?? ''), (row, { status }) => ({
          ...row,
          status
        }))
      ]
    }
  );
  /** PRJ-03: stopping or resuming asks why first. */
  const [holding, setHolding] = useState<ProjectStatus | null>(null);
  const statusDone = {
    onSuccess: () => {
      toast.success(t('common.updated'));
      setHolding(null);
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const page = 'mx-auto max-w-[1400px] space-y-5 p-4 sm:p-6 lg:p-8';
  const back = (
    <Link to="/projects" className="inline-flex items-center gap-1.5 text-[13px] text-fg-subtle hover:text-fg">
      <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
      {t('projects.back')}
    </Link>
  );

  if (isError)
    return (
      <div className={page}>
        {back}
        <Card>
          <ErrorState onRetry={() => void refetch()} message={t('projects.notFound')} />
        </Card>
      </div>
    );
  if (isLoading || !p)
    return (
      <div className={page}>
        <Skeleton className="h-44 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );

  const progress = projectProgress(p);
  const mr = materialRequests.find((m) => m.projectId === p.id);
  const owner = employeeById(p.ownerId);
  const teamBlocked = teamBlocker(p);
  /** Execution statuses wait for the Technical Manager to approve the team. */
  // PRJ-03: never back to planning once work started; a project on hold resumes at the step it stopped at.
  const stepsOver = (s: ProjectStatus) =>
    skipsStep(p.status, s) ||
    (s === 'planning' &&
      p.status !== 'planning' &&
      !(p.status === 'onHold' && p.hold?.from === 'planning') &&
      Boolean(p.scheduleBaseline)) ||
    (p.status === 'onHold' && s !== 'onHold' && Boolean(p.hold?.from) && s !== p.hold?.from);
  const needsTeam = (s: ProjectStatus) => s === 'execution' || s === 'testing' || s === 'handover';

  return (
    <div className={page}>
      {back}
      <Card className="p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-fg-subtle">{p.code}</span>
              <HealthBadges p={p} />
              {p.status !== 'completed' && (
                <Button
                  size="xs"
                  variant="ghost"
                  icon={<PencilIcon />}
                  disabledReason={can('projects', 'edit') ? undefined : t('common.noPermission')}
                  onClick={() => setEditingDetails(true)}
                >
                  {t('opsForms.project.edit')}
                </Button>
              )}
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">{f.l(p.title)}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-muted">
              <span className="inline-flex items-center gap-1">
                <Building2Icon className="size-3.5" />
                {f.l(clientById(p.clientId)?.name)}
              </span>
              {canSeeCost && <span className="tabular-nums">{f.money(p.value)}</span>}
              <span>
                {f.date(p.startDate)} – {f.date(p.endDate)}
              </span>
            </p>
          </div>
          <div className="w-full space-y-2 lg:w-72">
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-fg-subtle">{t('common.progress')}</span>
              <span className="font-semibold tabular-nums">{f.percent(progress)}</span>
            </div>
            <ProgressBar
              size="md"
              value={progress}
              tone={p.health === 'delayed' ? 'danger' : p.health === 'atRisk' ? 'warning' : 'success'}
              label={t('common.progress')}
            />
            {can('projects', 'edit') && p.status !== 'completed' && (
              <Select
                aria-label={t('projects.col.status')}
                value={p.status}
                className="h-8 text-[13px]"
                onChange={(e) => {
                  const status = e.target.value as ProjectStatus;
                  if (statusNeedsReason(p.status, status)) setHolding(status);
                  else setStatus.mutate({ status }, statusDone);
                }}
              >
                {projectStatuses
                  .filter((s) => s !== 'completed')
                  .map((s) => (
                    <option
                      key={s}
                      value={s}
                      disabled={
                        (Boolean(teamBlocked) && needsTeam(s)) || (needsTeam(s) && !baselineApproved(p)) || stepsOver(s)
                      }
                      title={
                        teamBlocked && needsTeam(s)
                          ? t(teamBlocked)
                          : needsTeam(s) && !baselineApproved(p)
                            ? t('projects.blocked.baselinePending')
                            : stepsOver(s)
                              ? t('projects.blocked.skipStep')
                              : undefined
                      }
                    >
                      {t(`status.${s}`)}
                    </option>
                  ))}
              </Select>
            )}
          </div>
        </div>
      </Card>

      {teamBlocked && (
        <Card className="border-warning/40 bg-warning/5 px-5 py-4" role="status">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-warning">
                <UsersIcon className="size-4" aria-hidden />
                {t('projects.teamGate.title')}
              </p>
              <p className="mt-1 text-[13px] text-fg-muted">{t('projects.teamGate.body')}</p>
            </div>
            <Button size="sm" icon={<UsersIcon />} onClick={() => setTab('team')}>
              {t('projects.teamGate.open')}
            </Button>
          </div>
        </Card>
      )}

      <HandoverBanner
        fromDept="sales"
        fromStep={t('projects.fromQuotation', { code: p.quotationCode })}
        code={p.contractCode}
        by={f.l(owner?.name)}
        date={p.startDate}
        onView={canNav('quotations') ? () => navigate({ to: '/sales/quotations' }) : undefined}
      />

      {mr && (
        <Card className="px-5 py-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-subtle">
            <GitBranchIcon className="size-3.5" />
            {t('workflow.linkedRecords')}
          </p>
          <OperationsChain mrId={mr.id} />
        </Card>
      )}

      <Tabs<TabId>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: t('projects.tabs.overview') },
          { id: 'schedule', label: t('projects.tabs.schedule') },
          { id: 'team', label: t('projects.tabs.team') },
          { id: 'materials', label: t('projects.tabs.materials') },
          ...(canSeeCost ? [{ id: 'financials' as const, label: t('projects.tabs.financials') }] : []),
          { id: 'variations', label: t('projects.tabs.variations'), count: p.variations.length },
          { id: 'documents', label: t('projects.tabs.documents'), count: p.documents.length },
          { id: 'reports', label: t('projects.tabs.reports') },
          { id: 'issues', label: t('projects.tabs.issues'), count: p.issues.length },
          { id: 'timeline', label: t('projects.tabs.timeline') }
        ]}
      />

      <div role="tabpanel">
        {tab === 'overview' && <OverviewTab p={p} />}
        {tab === 'schedule' && <ScheduleTab p={p} />}
        {tab === 'team' && <TeamTab p={p} />}
        {tab === 'materials' && <MaterialsTab p={p} />}
        {tab === 'financials' && <FinancialsTab p={p} />}
        {tab === 'variations' && <VariationsTab p={p} />}
        {tab === 'documents' && <DocumentsTab p={p} />}
        {tab === 'reports' && <SiteReportsTab p={p} />}
        {tab === 'issues' && <IssuesTab p={p} />}
        {tab === 'timeline' && <TimelineTab p={p} />}
      </div>
      <ProjectDetailsDialog p={p} open={editingDetails} onClose={() => setEditingDetails(false)} />
      <FormDialog
        key={holding ?? 'none'}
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
        onSubmit={(v) => holding && setStatus.mutate({ status: holding, reason: v.reason }, statusDone)}
      />
    </div>
  );
}
