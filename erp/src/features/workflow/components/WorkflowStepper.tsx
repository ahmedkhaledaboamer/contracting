import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon, TriangleAlertIcon } from 'lucide-react';
import type { WorkflowCase } from '../../../types/domain';
import { workflowSteps } from '../../../config/workflowSteps';
import { departmentById } from '../../../config/departments';

import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { useEmployeeById } from '../../../hooks/useLookups';

interface WorkflowStepperProps {
  wf: WorkflowCase;
  selected: number;
  onSelect: (index: number) => void;
}

/** Horizontal 15-step stepper: owner department, responsible person, date and status per step. */
export function WorkflowStepper({ wf, selected, onSelect }: WorkflowStepperProps) {
  const employeeById = useEmployeeById();
  const { t } = useTranslation();
  const f = useFormat();
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current
      ?.querySelector<HTMLElement>(`[data-step="${selected}"]`)
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [selected, wf.id]);

  return (
    <div ref={scroller} className="overflow-x-auto pb-2">
      <ol className="flex min-w-max px-2 pt-1">
        {wf.steps.map((step, i) => {
          const def = workflowSteps[i];
          const dept = departmentById[def.dept];
          const owner = employeeById(step.ownerId);
          const isSel = selected === i;
          const prevDone = i > 0 && wf.steps[i - 1].status === 'done';
          return (
            <li key={def.key} className="w-[124px] shrink-0">
              <button
                type="button"
                data-step={i}
                onClick={() => onSelect(i)}
                aria-current={isSel ? 'step' : undefined}
                className="group flex w-full flex-col items-center text-center outline-none"
              >
                <div className="flex w-full items-center">
                  <span
                    className={cn(
                      'h-0.5 flex-1 rounded-full',
                      i === 0 ? 'opacity-0' : prevDone ? 'bg-success' : 'bg-line'
                    )}
                  />
                  <span
                    className={cn(
                      'relative flex size-9 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold tabular-nums transition-all duration-200 group-focus-visible:ring-4 group-focus-visible:ring-accent/30',
                      step.status === 'done' && 'border-success bg-success text-white dark:text-zinc-950',
                      step.status === 'active' && 'border-accent bg-primary-soft text-accent',
                      step.status === 'blocked' && 'border-danger bg-danger-soft text-danger',
                      step.status === 'pending' && 'border-line bg-surface text-fg-subtle',
                      isSel && 'scale-110 ring-4 ring-accent/20'
                    )}
                  >
                    {step.status === 'done' ? (
                      <CheckIcon className="size-4" />
                    ) : step.status === 'blocked' ? (
                      <TriangleAlertIcon className="size-4" />
                    ) : (
                      f.number(i + 1)
                    )}
                    {step.status === 'active' && (
                      <span className="absolute inset-0 animate-ping rounded-full border-2 border-accent opacity-30" />
                    )}
                  </span>
                  <span
                    className={cn(
                      'h-0.5 flex-1 rounded-full',
                      i === wf.steps.length - 1 ? 'opacity-0' : step.status === 'done' ? 'bg-success' : 'bg-line'
                    )}
                  />
                </div>
                <p
                  className={cn(
                    'mt-2 line-clamp-2 min-h-8 px-1 text-xs font-medium leading-4',
                    isSel ? 'text-fg' : step.status === 'pending' ? 'text-fg-subtle' : 'text-fg-muted'
                  )}
                >
                  {f.l(def.label)}
                </p>
                <span
                  className={cn(
                    'mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                    dept.soft,
                    dept.text
                  )}
                >
                  <span className={cn('size-1 rounded-full', dept.dot)} />
                  {f.l(dept.label).split(' ')[0]}
                </span>
                <span className="mt-1 max-w-full truncate px-1 text-[11px] text-fg-subtle">
                  {owner ? f.l(owner.name).split(' ')[0] : t('workflow.unassignedShort')}
                  {step.date ? ` · ${f.date(step.date, 'short')}` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
