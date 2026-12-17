import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon, CircleCheckBigIcon, InboxIcon, TriangleAlertIcon } from 'lucide-react';

import { workflowSteps } from '../../../config/workflowSteps';

import { navGroups } from '../../../config/navigation';
import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { currentStep, visibleCases } from '../../../utils/workflow';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { DeptBadge } from '../../../components/ui/DeptTag';
import { useWorkflowCases } from '../../workflow/api';
import { MyTasksCard } from '../components/MyTasksCard';
import { MyLeaveCard } from '../../hr/components/MyLeaveCard';
import { currentTime } from '../../../lib/dates';
import { useClientById, useEmployeeById } from '../../../hooks/useLookups';

/** Role home for non-executive users: tasks handed over to their department. */
export function MyWorkPage() {
  const clientById = useClientById();
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const { user, role, roleDef, can, canNav } = usePermission();
  const { data, isLoading, isError, refetch } = useWorkflowCases();

  const inbox = useMemo(
    () =>
      visibleCases(data ?? [], role, user.id).filter((c) => {
        const cur = currentStep(c);
        if (cur.status === 'done') return false;
        const dept = workflowSteps[cur.index].dept;
        return can(dept, workflowSteps[cur.index].key === 'approval' ? 'approve' : 'edit');
      }),
    [data, can, role, user.id]
  );

  const modules = navGroups.flatMap((g) => g.items).filter((i) => i.dept !== null && canNav(i.id));
  const doneMonth = (data ?? [])
    .flatMap((c) => c.steps)
    .filter(
      (s) =>
        s.status === 'done' &&
        s.ownerId === user.id &&
        s.date &&
        new Date(s.date).getTime() > currentTime() - 30 * 86_400_000
    ).length;
  const blocked = inbox.filter((c) => currentStep(c).status === 'blocked').length;

  return (
    <div className="mx-auto max-w-[1200px] space-y-6 p-4 sm:p-6 lg:p-8">
      <PageHeader
        eyebrow={
          <Badge tone="primary">
            {f.l(roleDef.label)} · {f.l(roleDef.scope)}
          </Badge>
        }
        title={t('myWork.title', { name: f.l(user.name).split(' ')[0] })}
        description={t('myWork.subtitle')}
      />

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { icon: InboxIcon, label: t('myWork.waiting'), value: inbox.length, cls: 'bg-primary-soft text-accent' },
          { icon: TriangleAlertIcon, label: t('myWork.blocked'), value: blocked, cls: 'bg-danger-soft text-danger' },
          {
            icon: CircleCheckBigIcon,
            label: t('myWork.doneMonth'),
            value: doneMonth,
            cls: 'bg-success-soft text-success'
          }
        ].map((s) => {
          const Icon = s.icon;
          return (
            <Card
              key={s.label}
              className="flex flex-col items-start gap-2 p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4"
            >
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl sm:size-10 ${s.cls}`}>
                <Icon className="size-5" />
              </span>
              <div>
                <p className="text-xs text-fg-subtle">{s.label}</p>
                {isLoading ? (
                  <Skeleton className="mt-1 h-6 w-10" />
                ) : (
                  <p className="text-xl font-semibold tabular-nums">{f.number(s.value)}</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader title={t('myWork.inbox')} subtitle={t('myWork.inboxSub')} />
        <div className="space-y-3 px-5 pb-5">
          {isError ? (
            <ErrorState onRetry={() => void refetch()} />
          ) : isLoading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)
          ) : inbox.length === 0 ? (
            <EmptyState icon={CircleCheckBigIcon} title={t('myWork.emptyTitle')} description={t('myWork.emptyBody')} />
          ) : (
            inbox.map((c) => {
              const cur = currentStep(c);
              const def = workflowSteps[cur.index];
              const prev = cur.index > 0 ? c.steps[cur.index - 1] : null;
              const prevDef = cur.index > 0 ? workflowSteps[cur.index - 1] : null;
              return (
                <div key={c.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <DeptBadge dept={def.dept} />
                        <StatusBadge
                          status={cur.status === 'blocked' ? 'blocked' : 'inProgress'}
                          tone={cur.status === 'blocked' ? undefined : 'primary'}
                        />
                      </div>
                      <p className="mt-1.5 text-sm font-semibold">
                        {f.number(cur.index + 1)}. {f.l(def.label)}
                      </p>
                      <p className="text-[13px] text-fg-muted">
                        {f.l(clientById(c.clientId)?.name)} · {f.l(c.title)}
                      </p>
                    </div>
                    <Link
                      to="/workflow"
                      search={{ case: c.id }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium shadow-card hover:bg-surface-2"
                    >
                      {t('myWork.open')}
                      <ArrowRightIcon className="size-3.5 rtl:rotate-180" />
                    </Link>
                  </div>
                  {prev && prevDef && (
                    <HandoverBanner
                      className="mt-3"
                      fromDept={prevDef.dept}
                      fromStep={f.l(prevDef.label)}
                      code={prev.recordCode}
                      by={f.l(employeeById(prev.ownerId)?.name)}
                      date={prev.date}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </Card>

      <MyTasksCard />
      <MyLeaveCard />

      <div>
        <h2 className="mb-3 text-sm font-semibold">{t('myWork.modules')}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {modules.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.id}
                to={m.to}
                className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-card transition-all hover:border-line-strong hover:shadow-pop"
              >
                <span className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-fg-muted group-hover:text-fg">
                  <Icon className="size-4" />
                </span>
                <span className="truncate text-[13px] font-medium">{f.l(m.label)}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
