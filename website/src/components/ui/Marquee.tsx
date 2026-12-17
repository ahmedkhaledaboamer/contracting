import { cn } from '@/lib/cn';

/** An endless strip of labels; it moves in the reading direction and pauses on hover. */
export function Marquee({ items, rtl }: { items: string[]; rtl: boolean }) {
  const row = [...items, ...items];
  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]">
      <ul
        className={cn(
          'flex w-max hover:[animation-play-state:paused]',
          rtl ? 'animate-marquee-rtl' : 'animate-marquee'
        )}
      >
        {row.map((item, i) => (
          // Each label carries its own trailing space, so half the strip is exactly one loop.
          <li key={i} aria-hidden={i >= items.length || undefined} className="pe-3">
            <span className="glass flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-medium whitespace-nowrap text-fg-muted">
              <span aria-hidden className="size-1.5 rounded-full bg-gold" />
              {item}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
