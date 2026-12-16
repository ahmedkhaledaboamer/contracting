import React from 'react';
import { CheckIcon, TriangleAlertIcon } from 'lucide-react';
import type { DeptId, WorkflowCase } from '../../../types/domain';
import { workflowSteps } from '../../../config/workflowSteps';
import { departmentById } from '../../../config/departments';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';

interface WorkflowSwimlaneProps {
  wf: WorkflowCase;
  selected: number;
  onSelect: (index: number) => void;
}

const lanes: DeptId[] = Array.from(new Set(workflowSteps.map((s) => s.dept)));

/** Department swimlanes: each row is a department, each column a step — shows the hand-off path. */
export function WorkflowSwimlane({ wf, selected, onSelect }: WorkflowSwimlaneProps) {
  const f = useFormat();
  return (
    <div className="overflow-x-auto pb-2">
      <div
        className="grid min-w-[940px]"
        style={{ gridTemplateColumns: `150px repeat(${workflowSteps.length}, minmax(52px, 1fr))` }}
      >
        <div />
        {workflowSteps.map((s, i) => (
          <div key={s.key} className="pb-2 text-center text-[11px] font-medium text-fg-subtle tabular-nums">
            {f.number(i + 1)}
          </div>
        ))}
        {lanes.map((lane) => {
          const dept = departmentById[lane];
          return (
            <React.Fragment key={lane}>
              <div className="flex items-center gap-2 border-t border-line py-2.5 pe-2">
                <span className={cn('size-2 rounded-full', dept.dot)} />
                <span className="truncate text-xs font-medium text-fg-muted">{f.l(dept.label)}</span>
              </div>
              {wf.steps.map((step, i) => {
                const def = workflowSteps[i];
                const here = def.dept === lane;
                return (
                  <div key={def.key} className="relative flex items-center justify-center border-t border-line py-2.5">
                    <span
                      className={cn(
                        'absolute inset-x-0 top-1/2 h-px',
                        step.status === 'done' ? 'bg-success/30' : 'bg-line/60'
                      )}
                      aria-hidden
                    />
                    {here && (
                      <button
                        type="button"
                        onClick={() => onSelect(i)}
                        title={f.l(def.label)}
                        aria-label={f.l(def.label)}
                        className={cn(
                          'relative z-10 flex size-7 items-center justify-center rounded-full border-2 text-[11px] font-semibold tabular-nums transition-transform hover:scale-110',
                          step.status === 'done' && 'border-success bg-success text-white dark:text-zinc-950',
                          step.status === 'active' && 'border-accent bg-primary-soft text-accent',
                          step.status === 'blocked' && 'border-danger bg-danger-soft text-danger',
                          step.status === 'pending' && 'border-line bg-surface text-fg-subtle',
                          selected === i && 'ring-4 ring-accent/25'
                        )}
                      >
                        {step.status === 'done' ? (
                          <CheckIcon className="size-3.5" />
                        ) : step.status === 'blocked' ? (
                          <TriangleAlertIcon className="size-3.5" />
                        ) : (
                          f.number(i + 1)
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
