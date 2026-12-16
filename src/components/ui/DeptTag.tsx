import type { DeptId } from '../../types/domain';
import { departmentById } from '../../config/departments';
import { useFormat } from '../../lib/format';
import { cn } from '../../lib/cn';

export function DeptIcon({
  dept,
  size = 'md',
  className
}: {
  dept: DeptId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const d = departmentById[dept];
  const Icon = d.icon;
  const box = { sm: 'size-6 rounded-md', md: 'size-8 rounded-lg', lg: 'size-10 rounded-xl' }[size];
  const icon = { sm: 'size-3.5', md: 'size-4', lg: 'size-5' }[size];
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center', d.soft, d.text, box, className)}
      aria-hidden
    >
      <Icon className={icon} />
    </span>
  );
}

export function DeptBadge({ dept, className }: { dept: DeptId; className?: string }) {
  const f = useFormat();
  const d = departmentById[dept];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11.5px] font-medium',
        d.soft,
        d.text,
        className
      )}
    >
      <span className={cn('size-1.5 rounded-full', d.dot)} aria-hidden />
      {f.l(d.label)}
    </span>
  );
}
