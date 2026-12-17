import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  ArrowRightIcon,
  CalendarIcon,
  CircleDashedIcon,
  ExternalLinkIcon,
  SparklesIcon,
  TriangleAlertIcon
} from 'lucide-react';
import type { WorkflowCase } from '../../../types/domain';
import { workflowSteps } from '../../../config/workflowSteps';
import { departmentById } from '../../../config/departments';

import { usePermission } from '../../../hooks/usePermission';
import { useFormat } from '../../../lib/format';
import { routeForStep } from '../../../utils/workflow';
import { Card } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Avatar } from '../../../components/ui/Avatar';
import { DeptBadge, DeptIcon } from '../../../components/ui/DeptTag';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { useAdvanceStep } from '../api';
import { errorText } from '../../../lib/api/errorText';
import { OperationsStepFacts } from './OperationsStepFacts';
import { useEmployeeById } from '../../../hooks/useLookups';

export function StepDetailPanel({ wf, index }: { wf: WorkflowCase; index: number }) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can, user, ownDataOnly } = usePermission();
  const advance = useAdvanceStep();
  const step = wf.steps[index];
  const def = workflowSteps[index];
  const next = workflowSteps[index + 1];
  const prev = index > 0 ? wf.steps[index - 1] : null;
  const prevDef = index > 0 ? workflowSteps[index - 1] : null;
  const owner = employeeById(step.ownerId);
  const isCurrent = step.status === 'active' || step.status === 'blocked';
  const allowed = can(def.dept, 'approve') && (!ownDataOnly || step.ownerId === user.id);

  const complete = () => {
    advance.mutate(
      { caseId: wf.id },
      {
        onSuccess: () => {
          if (next) {
            toast.success(t('workflow.handedOff', { dept: f.l(departmentById[next.dept].label) }), {
              description: f.l(def.handoff)
            });
          } else {
            toast.success(t('workflow.caseComplete'));
          }
        },
        // A step that waits for another role's review (Accounts, Technical Manager, the customer) says so.
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };

  return (
    <Card className="overflow-hidden">
      <div className="grid gap-0 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <DeptIcon dept={def.dept} size="lg" />
              <div>
                <p className="text-xs text-fg-subtle">
                  {t('workflow.stepOf', { n: f.number(index + 1), total: f.number(workflowSteps.length) })}
                </p>
                <h3 className="text-base font-semibold">{f.l(def.label)}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <DeptBadge dept={def.dept} />
                  <StatusBadge
                    status={step.status === 'active' ? 'inProgress' : step.status}
                    tone={step.status === 'active' ? 'primary' : undefined}
                  />
                </div>
              </div>
            </div>
            {step.recordCode && (
              <Button
                size="sm"
                icon={<ExternalLinkIcon className="rtl:-scale-x-100" />}
                onClick={() => navigate({ to: routeForStep(index, wf.clientId) })}
              >
                {t('workflow.openRecord')}
              </Button>
            )}
          </div>

          {prev && prevDef && step.status !== 'pending' && (
            <HandoverBanner
              fromDept={prevDef.dept}
              fromStep={f.l(prevDef.label)}
              code={prev.recordCode}
              by={f.l(employeeById(prev.ownerId)?.name)}
              date={prev.date}
              onView={() => navigate({ to: routeForStep(index - 1, wf.clientId) })}
            />
          )}

          {step.note && (
            <p className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-[13px] text-danger">
              <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
              {f.l(step.note)}
            </p>
          )}

          <OperationsStepFacts wf={wf} index={index} />

          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-fg-subtle">{t('workflow.responsible')}</dt>
              <dd className="mt-1 flex items-center gap-2 text-[13px] font-medium">
                {owner ? (
                  <>
                    <Avatar name={f.l(owner.name)} seed={owner.id} size="sm" />
                    {f.l(owner.name)}
                  </>
                ) : (
                  <span className="font-normal text-fg-subtle">{t('workflow.unassigned')}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('workflow.record')}</dt>
              <dd className="mt-1 text-[13px] font-medium">
                {f.l(def.record)}
                {step.recordCode ? (
                  <span className="ms-1.5 font-mono text-xs text-fg-subtle">{step.recordCode}</span>
                ) : (
                  <span className="ms-1.5 text-xs text-fg-subtle">— {t('workflow.notCreated')}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('workflow.date')}</dt>
              <dd className="mt-1 flex items-center gap-1.5 text-[13px] font-medium">
                <CalendarIcon className="size-3.5 text-fg-subtle" />
                {step.date ? f.date(step.date) : t('workflow.notStarted')}
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col gap-3 border-t border-line bg-surface-2/40 p-5 lg:border-s lg:border-t-0">
          <p className="flex items-center gap-1.5 text-xs font-medium text-fg-subtle">
            <SparklesIcon className="size-3.5 text-accent" />
            {t('workflow.onComplete')}
          </p>
          <p className="text-[13px] text-fg">{f.l(def.handoff)}</p>
          {next && (
            <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
              <ArrowRightIcon className="size-3.5 text-fg-subtle rtl:rotate-180" />
              <span className="text-fg-muted">{t('workflow.nextOwner')}</span>
              <DeptBadge dept={next.dept} className="ms-auto" />
            </div>
          )}
          <div className="mt-auto pt-2">
            {isCurrent && def.key === 'approval' ? (
              // The only step the tracker completes itself: the GM's approval of a quotation waiting for them.
              <Button
                variant="primary"
                className="w-full"
                loading={advance.isPending}
                onClick={complete}
                disabledReason={
                  !allowed ? t('workflow.noPermission', { dept: f.l(departmentById[def.dept].label) }) : undefined
                }
              >
                {t('workflow.approveHandOver')}
              </Button>
            ) : isCurrent ? (
              // Every other step is done on its own page; the case follows the records.
              <div className="space-y-2">
                <p className="text-xs text-fg-subtle">{t('workflow.doneOnPage')}</p>
                <Button
                  variant="primary"
                  className="w-full"
                  icon={<ExternalLinkIcon className="rtl:-scale-x-100" />}
                  onClick={() => navigate({ to: routeForStep(index, wf.clientId) })}
                >
                  {t('workflow.goToStep')}
                </Button>
              </div>
            ) : step.status === 'done' ? (
              <p className="text-center text-xs text-success">
                {t('workflow.completedOn', { date: step.date ? f.date(step.date) : '' })}
              </p>
            ) : (
              <p className="flex items-center justify-center gap-1.5 text-center text-xs text-fg-subtle">
                <CircleDashedIcon className="size-3.5" />
                {t('workflow.waitingPrevious')}
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
