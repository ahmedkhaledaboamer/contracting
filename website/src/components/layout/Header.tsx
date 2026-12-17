'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { otherLocale, type Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';
import { buttonClass, ForwardArrow } from '@/components/ui/Button';
import { LanguageSwitch } from './LanguageSwitch';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

export interface HeaderLabels {
  home: string;
  getQuote: string;
  menu: string;
  close: string;
  otherLanguage: string;
  switchLanguage: string;
  toLight: string;
  toDark: string;
}

const subscribeScroll = (onChange: () => void) => {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
};

/** The section in the middle of the screen, for the menu's highlight. */
function useActiveSection(ids: string) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' }
    );
    ids.split(',').forEach((id) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

export function Header({
  lang,
  nav,
  labels
}: {
  lang: Locale;
  nav: { id: string; label: string }[];
  labels: HeaderLabels;
}) {
  const scrolled = useSyncExternalStore(subscribeScroll, () => window.scrollY > 16, () => false);
  const [open, setOpen] = useState(false);
  // 'top' (the hero) has no menu item: observing it clears the highlight when the visitor is back at the top.
  const active = useActiveSection(['top', ...nav.map((n) => n.id)].join(','));

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', close);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', close);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <header className={cn('fixed inset-x-0 top-0 z-50 transition-[padding] duration-500', scrolled ? 'py-2' : 'py-4')}>
      <div className="container-x">
        <div
          className={cn(
            'flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 transition-all duration-500 sm:px-4',
            scrolled
              ? 'glass border-line bg-bg/75 shadow-[0_10px_40px_-18px_rgb(0_0_0/0.45)]'
              : 'border-transparent bg-transparent'
          )}
        >
          <a href={`/${lang}`} aria-label={labels.home} className="shrink-0 rounded-xl">
            <Logo eager />
          </a>

          <nav aria-label={labels.menu} className="hidden xl:block">
            <ul className="flex items-center gap-0.5">
              {nav.map((item) => {
                const current = active === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      aria-current={current ? 'location' : undefined}
                      className={cn(
                        'relative isolate block rounded-full px-3.5 py-2 text-sm font-medium transition-colors',
                        current ? 'text-fg' : 'text-fg-muted hover:text-fg'
                      )}
                    >
                      {current && (
                        <motion.span
                          layoutId="nav-pill"
                          className="absolute inset-0 -z-10 rounded-full bg-surface-strong ring-1 ring-line"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        />
                      )}
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex items-center gap-1">
            <LanguageSwitch
              target={otherLocale(lang)}
              label={labels.otherLanguage}
              ariaLabel={labels.switchLanguage}
              compact
            />
            {/* On phones the theme switch lives in the menu, to leave room for the menu button. */}
            <div className="max-sm:hidden">
              <ThemeToggle toLight={labels.toLight} toDark={labels.toDark} />
            </div>
            {/* max-sm:hidden, not hidden + sm:inline-flex: the button's own inline-flex would win over hidden. */}
            <a href="#contact" className={buttonClass('primary', 'ms-1 max-sm:hidden', 'sm')}>
              {labels.getQuote}
              <ForwardArrow />
            </a>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={labels.menu}
              aria-expanded={open}
              aria-controls="mobile-menu"
              className="grid size-10 place-items-center rounded-full text-fg transition hover:bg-surface-strong xl:hidden"
            >
              <Menu className="size-5" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            role="dialog"
            data-lenis-prevent
            aria-modal="true"
            aria-label={labels.menu}
            className="fixed inset-0 z-50 bg-bg/[0.97] xl:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="container-x flex items-center justify-between py-5">
              <Logo />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={labels.close}
                autoFocus
                className="grid size-11 place-items-center rounded-full bg-surface-strong text-fg"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav aria-label={labels.menu} className="container-x mt-6">
              <ul className="space-y-1">
                {nav.map((item, i) => (
                  <motion.li
                    key={item.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 + i * 0.04 }}
                  >
                    <a
                      href={`#${item.id}`}
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between border-b border-line py-4 font-display text-2xl font-medium"
                    >
                      {item.label}
                      <ForwardArrow className="size-5 text-fg-subtle" />
                    </a>
                  </motion.li>
                ))}
              </ul>
              <a
                href="#contact"
                onClick={() => setOpen(false)}
                className={buttonClass('primary', 'mt-8 w-full', 'xl')}
              >
                {labels.getQuote}
              </a>
              <div className="mt-6 flex items-center justify-center gap-3">
                <LanguageSwitch
                  target={otherLocale(lang)}
                  label={labels.otherLanguage}
                  ariaLabel={labels.switchLanguage}
                  className="h-11 border border-line px-5"
                />
                <ThemeToggle toLight={labels.toLight} toDark={labels.toDark} />
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
