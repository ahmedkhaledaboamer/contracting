import { type ReactNode } from 'react';
import { cn } from '../../lib/cn';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'violet';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-fg-muted ring-line',
  primary: 'bg-primary-soft text-accent ring-accent/20',
  success: 'bg-success-soft text-success ring-success/20',
  warning: 'bg-warning-soft text-warning ring-warning/25',
  danger: 'bg-danger-soft text-danger ring-danger/20',
  info: 'bg-info-soft text-info ring-info/20',
  violet: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300'
};

const dots: Record<Tone, string> = {
  neutral: 'bg-fg-subtle',
  primary: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  violet: 'bg-violet-500'
};

interface BadgeProps {
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', dot = false, children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11.5px] font-medium leading-4 ring-1 ring-inset',
        tones[tone],
        className
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', dots[tone])} aria-hidden />}
      {children}
    </span>
  );
}
