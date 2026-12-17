import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Building2Icon, GitBranchIcon, ListOrderedIcon, Rows3Icon, WorkflowIcon } from 'lucide-react';
import type { DeptId } from '../../../types/domain';

import { workflowSteps } from '../../../config/workflowSteps';
import { departmentById } from '../../../config/departments';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { buildChain, currentStep, progressOf, routeForStep, visibleCases } from '../../../utils/workflow';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Card } from '../../../components/ui/Card';
import { SegmentedControl } from '../../../components/ui/SegmentedControl';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { ErrorState } from '../../../components/ui/ErrorState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { LinkedChain } from '../../../components/ui/LinkedChain';
import { cn } from '../../../lib/cn';
import { useWorkflowCases } from '../api';
import { WorkflowCaseList } from '../components/WorkflowCaseList';
import { WorkflowStepper } from '../components/WorkflowStepper';
import { WorkflowSwimlane } from '../components/WorkflowSwimlane';
import { StepDetailPanel } from '../components/StepDetailPanel';
import { useOnChange } from '../../../hooks/useOnChange';
import { useClientById } from '../../../hooks/useLookups';

type View = 'stepper' | 'swimlane';

export function WorkflowPage() {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { case?: string };
  const { data, isLoading, isError, refetch } = useWorkflowCases();
  const [query, setQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState<DeptId | null>(null);
  const [view, setView] = useState<View>('stepper');
  const [selectedStep, setSelectedStep] = useState<number | null>(null);

  const { role, user, can, canSeeCost } = usePermission();
  const cases = useMemo(() => visibleCases(data ?? [], role, user.id), [data, role, user.id]);
  const selected = cases.find((c) => c.id === search.case) ?? cases[0];

  useOnChange(selected?.id, () => setSelectedStep(null));

  const load = useMemo(() => {
    const counts = new Map<DeptId, number>();
    cases.forEach((c) => {
      const cur = currentStep(c);
      if (cur.status === 'done') return;
      const d = workflowSteps[cur.index].dept;
      counts.set(d, (counts.get(d) ?? 0) + 1);
    });
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [cases]);

  const filtered = cases.filter((c) => {
    const q = query.trim().toLowerCase();
    const client = clientById(c.clientId);
    if (deptFilter && workflowSteps[currentStep(c).index].dept !== deptFilter) return false;
    return (
      !q || [c.code, c.title.en, c.title.ar, client?.name.en, client?.name.ar].some((v) => v?.toLowerCase().includes(q))
    );
  });

  const stepIndex = selected ? (selectedStep ?? currentStep(selected).index) : 0;
  const blocked = cases.filter((c) => c.steps.some((s) => s.status === 'blocked')).length;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('workflow.title')}
        description={t('workflow.subtitle')}
        actions={
          !isLoading && (
            <div className="flex items-center gap-4 text-[13px]">
              <span>
                <span className="font-semibold tabular-nums">{f.number(cases.length)}</span>{' '}
                <span className="text-fg-subtle">{t('workflow.activeCases')}</span>
              </span>
              <span>
                <span className="font-semibold tabular-nums text-danger">{f.number(blocked)}</span>{' '}
                <span className="text-fg-subtle">{t('workflow.blocked')}</span>
              </span>
            </div>
          )
        }
      />

      {!isLoading && load.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-fg-subtle">{t('workflow.workSitting')}</span>
          {load.map(([dept, count]) => {
            const d = departmentById[dept];
            const on = deptFilter === dept;
            return (
              <button
                key={dept}
                type="button"
                aria-pressed={on}
                onClick={() => setDeptFilter(on ? null : dept)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  on
                    ? 'border-accent/40 bg-primary-soft text-accent'
                    : 'border-line bg-surface text-fg-muted hover:bg-surface-2'
                )}
              >
                <span className={cn('size-1.5 rounded-full', d.dot)} />
                {f.l(d.label)}
                <span className="tabular-nums text-fg-subtle">{f.number(count)}</span>
              </button>
            );
          })}
        </div>
      )}

      {isError ? (
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      ) : isLoading ? (
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <Skeleton className="h-[560px] rounded-xl" />
          <div className="space-y-4">
            <Skeleton className="h-[220px] rounded-xl" />
            <Skeleton className="h-[260px] rounded-xl" />
          </div>
        </div>
      ) : !selected ? (
        <Card>
          <EmptyState icon={WorkflowIcon} title={t('workflow.empty')} />
        </Card>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[320px_1fr]">
          <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-170px)]">
            <WorkflowCaseList
              cases={filtered}
              selectedId={selected.id}
              onSelect={(id) => navigate({ to: '/workflow', search: { case: id }, replace: true })}
              query={query}
              onQuery={setQuery}
            />
          </div>

          <div className="min-w-0 space-y-4">
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-fg-subtle">{selected.code}</span>
                    <StatusBadge status={selected.health} />
                  </div>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight">{f.l(selected.title)}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-muted">
                    <Link
                      to="/clients/$clientId"
                      params={{ clientId: selected.clientId }}
                      className="inline-flex items-center gap-1 hover:text-accent"
                    >
                      <Building2Icon className="size-3.5" />
                      {f.l(clientById(selected.clientId)?.name)}
                    </Link>
                    {(canSeeCost || can('sales')) && <span className="tabular-nums">{f.money(selected.value)}</span>}
                    <span>{t('workflow.started', { date: f.date(selected.startedAt) })}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-end">
                    <p className="text-lg font-semibold tabular-nums">{f.percent(progressOf(selected))}</p>
                    <p className="text-[11px] text-fg-subtle">{t('workflow.complete')}</p>
                  </div>
                  <SegmentedControl<View>
                    ariaLabel={t('workflow.view')}
                    value={view}
                    onChange={setView}
                    options={[
                      {
                        value: 'stepper',
                        label: (
                          <>
                            <ListOrderedIcon />
                            {t('workflow.stepper')}
                          </>
                        )
                      },
                      {
                        value: 'swimlane',
                        label: (
                          <>
                            <Rows3Icon />
                            {t('workflow.swimlane')}
                          </>
                        )
                      }
                    ]}
                  />
                </div>
              </div>
              <div className="px-3 py-5">
                {view === 'stepper' ? (
                  <WorkflowStepper wf={selected} selected={stepIndex} onSelect={setSelectedStep} />
                ) : (
                  <div className="px-2">
                    <WorkflowSwimlane wf={selected} selected={stepIndex} onSelect={setSelectedStep} />
                  </div>
                )}
              </div>
            </Card>

            <StepDetailPanel key={`${selected.id}-${stepIndex}`} wf={selected} index={stepIndex} />

            <Card className="px-5 py-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-subtle">
                <GitBranchIcon className="size-3.5" />
                {t('workflow.linkedRecords')}
              </p>
              <LinkedChain
                links={buildChain(selected, f.l).map((c) => ({
                  ...c,
                  onClick: () => navigate({ to: routeForStep(c.index, selected.clientId) })
                }))}
              />
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
