import { cn } from '../../lib/cn';

const tones = {
  primary: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger'
} as const;

interface ProgressBarProps {
  value: number;
  tone?: keyof typeof tones;
  size?: 'sm' | 'md';
  className?: string;
  label?: string;
}

export function ProgressBar({ value, tone = 'primary', size = 'sm', className, label }: ProgressBarProps) {
  const v = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('w-full overflow-hidden rounded-full bg-surface-2', size === 'sm' ? 'h-1.5' : 'h-2', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-500', tones[tone])}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}
