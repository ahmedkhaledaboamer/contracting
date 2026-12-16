import { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { LucideIcon } from 'lucide-react';
interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="relative mb-4">
        <div className="absolute inset-0 -m-3 rounded-2xl border border-dashed border-line" aria-hidden />
        <div className="relative flex size-12 items-center justify-center rounded-xl border border-line bg-surface shadow-card">
          <Icon className="size-5 text-fg-subtle" />
        </div>
      </div>
      <h3 className="mt-2 text-sm font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
