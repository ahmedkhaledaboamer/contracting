'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';

export const themeKey = 'apx-theme';

const subscribe = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
};
const isDark = () => document.documentElement.classList.contains('dark');

/** Switches between the light (default) and dark themes and remembers the choice. */
export function ThemeToggle({ toLight, toDark }: { toLight: string; toDark: string }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.classList.toggle('dark', !dark);
        try {
          localStorage.setItem(themeKey, dark ? 'light' : 'dark');
        } catch {
          // Storage blocked: the choice lasts for this page only.
        }
      }}
      aria-label={dark ? toLight : toDark}
      title={dark ? toLight : toDark}
      className="grid size-10 place-items-center rounded-full text-fg-muted transition hover:bg-surface-strong hover:text-fg"
    >
      {dark ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
    </button>
  );
}
