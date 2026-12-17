import { useId } from 'react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';

interface TabDef<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  tabs: TabDef<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: TabsProps<T>) {
  const uid = useId();
  return (
    <div role="tablist" className={cn('flex gap-1 overflow-x-auto border-b border-line', className)}>
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative flex shrink-0 items-center gap-1.5 px-3 pb-2.5 pt-1.5 text-[13px] font-medium transition-colors',
              active ? 'text-fg' : 'text-fg-subtle hover:text-fg-muted'
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[11px] tabular-nums',
                  active ? 'bg-primary-soft text-accent' : 'bg-surface-2 text-fg-subtle'
                )}
              >
                {tab.count}
              </span>
            )}
            {active && (
              <motion.span
                layoutId={`tab-${uid}`}
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-highlight"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
