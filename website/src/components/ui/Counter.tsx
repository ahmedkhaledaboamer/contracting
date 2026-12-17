'use client';

import { useEffect, useRef } from 'react';
import { animate, useInView } from 'motion/react';
import { numberFormat, type Locale } from '@/i18n/config';

/** A number that counts up from zero the first time it scrolls into view. */
export function Counter({
  value,
  decimals = 0,
  locale,
  className
}: {
  value: number;
  decimals?: number;
  locale: Locale;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const format = numberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  useEffect(() => {
    if (!inView) return;
    const fmt = numberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    const controls = animate(0, value, {
      duration: 2,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = fmt.format(v);
      }
    });
    return () => controls.stop();
  }, [inView, value, decimals, locale]);

  return (
    // Number formats can differ slightly between the server's and the browser's Intl data.
    <span ref={ref} className={className} suppressHydrationWarning>
      {format.format(value)}
    </span>
  );
}
