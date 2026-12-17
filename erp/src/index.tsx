import './index.css';
import ReactDOM from 'react-dom/client';
import { handlePreloadErrors, recoverOrReport, withBootTimeout } from './bootError';

declare global {
  interface Window {
    /** Last start-up step reached. Only set in development and e2e builds, for diagnosing a stuck start. */
    __hhBoot?: string;
  }
}

// A built app starts in about 2 s, so 15 s means it is stuck. The dev server serves every module unbundled and the
// mock seeds them all, which takes ~12 s on a cold start: there the limit is wider so a slow start is not reported as stuck.
const BOOT_TIMEOUT_MS = import.meta.env.DEV ? 45_000 : 15_000;
const rootEl = document.getElementById('root');
let stage = 'starting';

function reach(next: string) {
  stage = next;
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') window.__hhBoot = next;
}

async function boot(root: HTMLElement) {
  document.documentElement.removeAttribute('data-app-ready');
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    reach('mocks');
    const { startMockServer } = await import('./mocks/browser');
    await startMockServer();
  }
  reach('app');
  const [{ App }, { setupApi }, { restoreSession }, { i18nReady }] = await Promise.all([
    import('./App'),
    import('./lib/api/setup'),
    import('./features/auth/session'),
    import('./lib/i18n')
  ]);
  // Only the user's language is downloaded before the first render.
  await i18nReady;
  setupApi();
  await restoreSession();
  reach('render');
  ReactDOM.createRoot(root).render(<App />);
  reach('ready');
}

async function start(root: HTMLElement) {
  handlePreloadErrors(root);
  try {
    await withBootTimeout(boot(root), BOOT_TIMEOUT_MS, () => stage);
  } catch (error) {
    recoverOrReport(root, error);
  }
}

if (rootEl) void start(rootEl);
