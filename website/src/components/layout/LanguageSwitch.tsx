'use client';

import { Languages } from 'lucide-react';
import { localeCookie, type Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';

/** Opens the same section in the other language and remembers the choice for the next visit. */
export function LanguageSwitch({
  target,
  label,
  ariaLabel,
  className,
  compact
}: {
  target: Locale;
  label: string;
  ariaLabel: string;
  className?: string;
  /** Only the icon on phones (the menu has the labelled one). */
  compact?: boolean;
}) {
  return (
    <a
      href={`/${target}`}
      hrefLang={target}
      lang={target}
      aria-label={ariaLabel}
      // A full page load (not a client-side route change): the new page sets its own lang, dir and saved theme.
      onClick={(e) => {
        document.cookie = `${localeCookie}=${target}; path=/; max-age=31536000; samesite=lax`;
        // Keep the visitor in the same section.
        e.currentTarget.href = `/${target}${window.location.hash}`;
      }}
      className={cn(
        'inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-fg-muted transition hover:bg-surface-strong hover:text-fg',
        className
      )}
    >
      <Languages className="size-4" aria-hidden />
      <span className={compact ? 'max-sm:hidden' : undefined}>{label}</span>
    </a>
  );
}
