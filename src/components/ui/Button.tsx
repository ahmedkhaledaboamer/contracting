import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircleIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Tooltip } from './Tooltip';

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'soft';
type Size = 'xs' | 'sm' | 'md' | 'icon' | 'iconSm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** When set, the button is disabled and the reason is shown in a tooltip. */
  disabledReason?: string;
  icon?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-fg shadow-sm hover:bg-primary-hover',
  secondary: 'border border-line bg-surface text-fg shadow-card hover:border-line-strong hover:bg-surface-2',
  ghost: 'text-fg-muted hover:bg-surface-2 hover:text-fg',
  outline: 'border border-line text-fg hover:bg-surface-2',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700',
  soft: 'bg-primary-soft text-accent hover:bg-primary/20'
};

const sizes: Record<Size, string> = {
  xs: 'h-7 gap-1.5 rounded-md px-2 text-xs',
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-[13px]',
  md: 'h-9 gap-2 rounded-lg px-3.5 text-sm',
  icon: 'h-9 w-9 rounded-lg',
  iconSm: 'h-8 w-8 rounded-lg'
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading,
    disabledReason,
    icon,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading || disabledReason);
  const button = (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    >
      {loading ? <LoaderCircleIcon className="animate-spin" /> : icon}
      {children}
    </button>
  );

  if (disabledReason) return <Tooltip content={disabledReason}>{button}</Tooltip>;
  return button;
});
