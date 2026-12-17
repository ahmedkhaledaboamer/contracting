import { cn } from '../../../lib/cn';
import { Tooltip } from '../../../components/ui/Tooltip';

/** An on/off switch. With `disabledReason` it is locked and says why on hover. */
export function ActiveSwitch({
  checked,
  onChange,
  label,
  disabledReason
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabledReason?: string;
}) {
  const button = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={Boolean(disabledReason)}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlight disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-surface-2 ring-1 ring-inset ring-line-strong'
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px] rtl:-translate-x-[18px]' : 'translate-x-0.5 rtl:-translate-x-0.5'
        )}
      />
    </button>
  );
  return disabledReason ? <Tooltip content={disabledReason}>{button}</Tooltip> : button;
}
