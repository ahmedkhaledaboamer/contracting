import { APP_NAME, brandAssets } from '../../config/brand';
import { cn } from '../../lib/cn';

/**
 * The Apexaora logo on a transparent background with no panel behind it: by default the mark beside the words, or,
 * with variant="stacked", the logo as designed (the mark over the words). The image keeps its own aspect ratio and is
 * never mirrored in Arabic: only its position follows the text direction.
 */
export function BrandLogo({ className, variant = 'full' }: { className?: string; variant?: 'full' | 'stacked' }) {
  const src = (variant === 'stacked' && brandAssets.stacked) || brandAssets.logo;
  if (!src) return null;
  return (
    <span className={cn('inline-flex shrink-0 items-center', className)}>
      <img src={src} alt={APP_NAME} className="block h-full w-auto max-w-none object-contain" draggable={false} />
    </span>
  );
}

/** The infinity mark, for the collapsed sidebar and other small spaces. */
export function BrandMark({ className }: { className?: string }) {
  if (!brandAssets.mark) return null;
  return (
    <span className={cn('inline-flex size-8 shrink-0 items-center justify-center', className)}>
      <img src={brandAssets.mark} alt={APP_NAME} className="size-full object-contain" draggable={false} />
    </span>
  );
}
