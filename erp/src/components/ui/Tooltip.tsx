import { type ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom';
  className?: string;
}

export function Tooltip({ content, children, side = 'top', className }: TooltipProps) {
  return (
    <span className={cn('group/tt relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          // Hidden with display:none (not just transparent) so a tooltip near a table's edge never widens the
          // scroll area: a transparent one still counted, leaving empty space to scroll into after the last column.
          'pointer-events-none absolute start-1/2 z-[70] hidden w-max max-w-[260px] -translate-x-1/2 rounded-md bg-zinc-900 px-2 py-1 text-xs font-medium text-white shadow-pop group-focus-within/tt:block group-hover/tt:block rtl:translate-x-1/2 dark:bg-zinc-100 dark:text-zinc-900',
          side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
        )}
      >
        {content}
      </span>
    </span>
  );
}
