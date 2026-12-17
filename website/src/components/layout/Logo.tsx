import Image from 'next/image';
import { cn } from '@/lib/cn';

/**
 * The infinity mark with the wordmark set in type, crisp on dark and light backgrounds alike. `eager` for the header,
 * where it is on screen at once (it is not the page's main image, so it is not preloaded).
 */
export function Logo({ className, eager }: { className?: string; eager?: boolean }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <Image
        src="/brand/logo-mark.webp"
        alt=""
        // The size it is shown at (36 px high at most), so the browser fetches a small file, not the 512 px original.
        width={92}
        height={36}
        loading={eager ? 'eager' : 'lazy'}
        className="h-7 w-auto sm:h-9"
      />
      <span dir="ltr" className="flex flex-col leading-none">
        <span className="font-display text-[13px] font-semibold tracking-[0.24em] text-fg sm:text-[15px] sm:tracking-[0.3em]">
          APEXAORA
        </span>
        <span className="mt-1.5 text-[7.5px] font-semibold tracking-[0.46em] text-gold sm:text-[8.5px] sm:tracking-[0.52em]">
          CONTRACTING
        </span>
      </span>
    </span>
  );
}
