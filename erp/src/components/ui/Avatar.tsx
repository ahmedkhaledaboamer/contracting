import { cn } from '../../lib/cn';
import { initials } from '../../utils/initials';

const palette = [
  'bg-indigo-500',
  'bg-sky-600',
  'bg-emerald-600',
  'bg-amber-600',
  'bg-rose-500',
  'bg-violet-500',
  'bg-teal-600',
  'bg-orange-500',
  'bg-fuchsia-500',
  'bg-cyan-600'
];

const sizes = {
  xs: 'size-5 text-[9px]',
  sm: 'size-6 text-[10px]',
  md: 'size-8 text-xs',
  lg: 'size-10 text-sm',
  xl: 'size-14 text-lg'
} as const;

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

interface AvatarProps {
  name: string;
  seed?: string;
  size?: keyof typeof sizes;
  square?: boolean;
  className?: string;
}

export function Avatar({ name, seed, size = 'md', square, className }: AvatarProps) {
  return (
    <span
      title={name}
      aria-label={name}
      role="img"
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center font-semibold uppercase text-white ring-2 ring-surface',
        square ? 'rounded-lg' : 'rounded-full',
        palette[hash(seed ?? name) % palette.length],
        sizes[size],
        className
      )}
    >
      {initials(name)}
    </span>
  );
}
