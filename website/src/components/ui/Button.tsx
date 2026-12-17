import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg' | 'xl';

const variants: Record<Variant, string> = {
  primary:
    'text-white bg-linear-to-r from-[#7e22ce] via-[#6d28d9] to-[#2563eb] shadow-[0_12px_40px_-12px_rgb(147_51_234/0.75)] hover:shadow-[0_16px_50px_-10px_rgb(147_51_234/0.9)] hover:brightness-110',
  secondary: 'glass text-fg hover:bg-surface-strong hover:border-line-strong',
  ghost: 'text-fg-muted hover:text-fg'
};

// Padding and type size come from here, not from className: cn only joins classes, so a px-5 passed in
// would not reliably beat a built-in px-6 (the stylesheet's order decides, not the class attribute's).
const sizes: Record<Size, string> = {
  sm: 'px-5 py-2.5 text-sm',
  md: 'px-6 py-3 text-sm',
  lg: 'px-7 py-3.5 text-[15px]',
  xl: 'px-6 py-4 text-base'
};

export const buttonClass = (variant: Variant = 'primary', className?: string, size: Size = 'md') =>
  cn(
    'group inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all duration-300 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60',
    sizes[size],
    variants[variant],
    className
  );

/** The arrow that points forward in either reading direction. */
export const ForwardArrow = ({ className }: { className?: string }) => (
  <ArrowRight
    aria-hidden
    className={cn(
      'size-4 transition-transform duration-300 group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1',
      className
    )}
  />
);

/** A link styled as a button; `arrow` adds the forward arrow. */
export function ButtonLink({
  variant = 'primary',
  size,
  arrow,
  className,
  children,
  ...rest
}: { variant?: Variant; size?: Size; arrow?: boolean; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={buttonClass(variant, className, size)} {...rest}>
      {children}
      {arrow && <ForwardArrow />}
    </a>
  );
}
