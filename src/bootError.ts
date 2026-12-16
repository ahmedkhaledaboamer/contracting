import { APP_NAME } from './config/brand';

/**
 * Start-up failure screen, drawn without React because React may be what failed to load.
 * It reads the saved language and theme so it matches the rest of the app.
 */

const TEXT = {
  en: {
    title: `${APP_NAME} could not start`,
    body: 'Part of the app did not load. This is usually a connection problem or a new version being published.',
    action: 'Reload'
  },
  ar: {
    title: `تعذّر تشغيل ${APP_NAME}`,
    body: 'لم يكتمل تحميل جزء من التطبيق. يحدث هذا غالبًا بسبب مشكلة في الاتصال أو نشر إصدار جديد.',
    action: 'إعادة التحميل'
  }
} as const;

type Lang = keyof typeof TEXT;

interface SavedPreferences {
  language?: string;
  theme?: string;
}

function savedPreferences(): SavedPreferences {
  try {
    return JSON.parse(localStorage.getItem('hh.ui') ?? '{}') as SavedPreferences;
  } catch {
    return {};
  }
}

/** Matches the app: dark unless the user chose light, or chose system on a light device. */
function isDark(theme: string | undefined): boolean {
  if (theme === 'light') return false;
  if (theme === 'system') {
    return typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return true;
}

export function renderBootError(root: HTMLElement, error?: unknown): void {
  const preferences = savedPreferences();
  const lang: Lang = preferences.language === 'ar' ? 'ar' : 'en';
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  const html = document.documentElement;
  html.lang = lang;
  html.dir = lang === 'ar' ? 'rtl' : 'ltr';
  html.classList.toggle('dark', isDark(preferences.theme));

  root.replaceChildren();
  const panel = document.createElement('section');
  panel.setAttribute('role', 'alert');
  panel.className = 'boot-error';
  panel.style.cssText =
    'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;' +
    'padding:24px;text-align:center;font-family:var(--font-sans);background:var(--color-canvas);color:var(--color-fg)';

  const add = (tag: string, text: string, style: string, attrs: Record<string, string> = {}) => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.style.cssText = style;
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    panel.append(el);
    return el;
  };

  add('h1', TEXT[lang].title, 'margin:0;font-size:18px;font-weight:600');
  add('p', TEXT[lang].body, 'margin:0;max-width:420px;font-size:14px;color:var(--color-fg-muted)');
  add('p', TEXT[other].body, 'margin:0;max-width:420px;font-size:13px;color:var(--color-fg-subtle)', {
    lang: other,
    dir: other === 'ar' ? 'rtl' : 'ltr'
  });
  const button = add(
    'button',
    `${TEXT[lang].action} · ${TEXT[other].action}`,
    'margin-top:8px;padding:8px 16px;border:0;border-radius:8px;font-size:14px;font-weight:500;cursor:pointer;' +
      'background:var(--color-primary);color:var(--color-primary-fg)',
    { type: 'button' }
  );
  button.addEventListener('click', () => window.location.reload());

  root.append(panel);
  if (error !== undefined) console.error('Start-up failed', error);
}

const RELOAD_KEY = 'hh.preloadReloadAt';
const RELOAD_WINDOW_MS = 60_000;

/** Reloads once to recover; a second failure within a minute shows the start-up error instead. */
export function recoverOrReport(root: HTMLElement, error: unknown, now: () => number = Date.now): void {
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (now() - last < RELOAD_WINDOW_MS) {
    renderBootError(root, error);
    return;
  }
  sessionStorage.setItem(RELOAD_KEY, String(now()));
  window.location.reload();
}

/** A chunk that fails to load, usually after a new version was published, triggers the same recovery. */
export function handlePreloadErrors(root: HTMLElement, now: () => number = Date.now): void {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    recoverOrReport(root, (event as Event & { payload?: unknown }).payload, now);
  });
}

export class BootTimeoutError extends Error {
  constructor(stage: string) {
    super(`Start-up did not finish (stopped at ${stage})`);
    this.name = 'BootTimeoutError';
  }
}

/** Rejects if start-up takes longer than `ms`, so a step that never settles cannot leave a blank page. */
export function withBootTimeout<T>(work: Promise<T>, ms: number, stage: () => string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BootTimeoutError(stage())), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
