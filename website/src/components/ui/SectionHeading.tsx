import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Reveal } from './Reveal';

/** The eyebrow, title and subtitle that open a section. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  subtitle,
  align = 'center',
  className
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  subtitle?: string;
  align?: 'center' | 'start';
  className?: string;
}) {
  return (
    <Reveal className={cn('max-w-3xl', align === 'center' && 'mx-auto text-center', className)}>
      <p
        className={cn(
          'inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.24em] text-gold rtl:text-sm rtl:tracking-normal',
          align === 'center' && 'justify-center'
        )}
      >
        <span aria-hidden className="h-px w-8 bg-linear-to-r from-transparent to-gold rtl:bg-linear-to-l" />
        {eyebrow}
        {align === 'center' && (
          <span aria-hidden className="h-px w-8 bg-linear-to-l from-transparent to-gold rtl:bg-linear-to-r" />
        )}
      </p>
      <h2
        id={id}
        className="mt-5 font-display text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-5xl rtl:leading-snug rtl:tracking-normal"
      >
        {title}
      </h2>
      {subtitle && <p className="mt-5 text-base leading-relaxed text-pretty text-fg-muted sm:text-lg">{subtitle}</p>}
    </Reveal>
  );
}
