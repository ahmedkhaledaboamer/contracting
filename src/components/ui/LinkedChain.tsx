import { Fragment } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import type { DeptId, StepStatus } from '../../types/domain';
import { departmentById } from '../../config/departments';
import { cn } from '../../lib/cn';

export interface ChainLink {
  label: string;
  code?: string;
  status: StepStatus;
  dept: DeptId;
  onClick?: () => void;
}

function RecordChip({ label, code, status, dept, onClick }: ChainLink) {
  const d = departmentById[dept];
  const pending = status === 'pending';
  const content = (
    <>
      <span className={cn('size-1.5 shrink-0 rounded-full', pending ? 'bg-fg-subtle/40' : d.dot)} aria-hidden />
      <span className={cn('font-medium', pending ? 'text-fg-subtle' : 'text-fg')}>{label}</span>
      {code && <span className="font-mono text-[10.5px] text-fg-subtle">{code}</span>}
    </>
  );

  const cls = cn(
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-xs transition-colors',
    pending ? 'border-dashed border-line bg-transparent' : 'border-line bg-surface shadow-card',
    status === 'active' && 'border-accent/40 ring-2 ring-accent/15',
    status === 'blocked' && 'border-danger/40 ring-2 ring-danger/15',
    onClick && !pending && 'hover:border-line-strong hover:bg-surface-2'
  );
  if (onClick && !pending) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {content}
      </button>
    );
  }
  return <span className={cls}>{content}</span>;
}

export function LinkedChain({ links, className }: { links: ChainLink[]; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {links.map((link, i) => (
        <Fragment key={`${link.label}-${i}`}>
          <RecordChip {...link} />
          {i < links.length - 1 && (
            <ChevronRightIcon className="size-3 shrink-0 text-fg-subtle rtl:rotate-180" aria-hidden />
          )}
        </Fragment>
      ))}
    </div>
  );
}
