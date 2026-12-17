import { useTranslation } from 'react-i18next';
import { SearchIcon, SearchXIcon } from 'lucide-react';
import type { WorkflowCase } from '../../../types/domain';

import { workflowSteps } from '../../../config/workflowSteps';
import { departmentById } from '../../../config/departments';
import { useFormat } from '../../../lib/format';
import { currentStep, progressOf } from '../../../utils/workflow';
import { Input } from '../../../components/ui/Input';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { cn } from '../../../lib/cn';
import { useClientById } from '../../../hooks/useLookups';

interface WorkflowCaseListProps {
  cases: WorkflowCase[];
  selectedId?: string;
  onSelect: (id: string) => void;
  query: string;
  onQuery: (q: string) => void;
}

export function WorkflowCaseList({ cases, selectedId, onSelect, query, onQuery }: WorkflowCaseListProps) {
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="border-b border-line p-3">
        <Input
          icon={<SearchIcon />}
          className="h-8"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t('workflow.searchCases')}
          aria-label={t('workflow.searchCases')}
        />
      </div>
      <ul className="flex-1 overflow-y-auto p-1.5" role="listbox" aria-label={t('workflow.cases')}>
        {cases.length === 0 && <EmptyState icon={SearchXIcon} title={t('table.noResults')} className="py-10" />}
        {cases.map((wf) => {
          const cur = currentStep(wf);
          const def = workflowSteps[cur.index];
          const dept = departmentById[def.dept];
          const active = wf.id === selectedId;
          return (
            <li key={wf.id}>
              <button
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => onSelect(wf.id)}
                className={cn(
                  'w-full rounded-lg px-3 py-2.5 text-start transition-colors',
                  active ? 'bg-primary-soft ring-1 ring-inset ring-accent/20' : 'hover:bg-surface-2/70'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] text-fg-subtle">{wf.code}</span>
                  <StatusBadge status={wf.health} />
                </div>
                <p className="mt-1 truncate text-[13px] font-medium text-fg">{f.l(clientById(wf.clientId)?.name)}</p>
                <p className="truncate text-xs text-fg-subtle">{f.l(wf.title)}</p>
                <div className="mt-2 flex items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-[10.5px] font-medium',
                      dept.soft,
                      dept.text
                    )}
                  >
                    {f.number(cur.index + 1)}. {f.l(def.label)}
                  </span>
                </div>
                <ProgressBar
                  className="mt-2"
                  value={progressOf(wf)}
                  tone={wf.health === 'delayed' ? 'danger' : wf.health === 'atRisk' ? 'warning' : 'primary'}
                  label={t('common.progress')}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
