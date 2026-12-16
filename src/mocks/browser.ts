import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { ignoreWorkerRefreshErrors } from './workerErrors';

export async function startMockServer(): Promise<void> {
  ignoreWorkerRefreshErrors();
  await setupWorker(...handlers).start({
    onUnhandledFrame: 'bypass',
    quiet: true,
    // INT-01: the app's worker (push) running the mock's worker too; one scope holds one service worker.
    serviceWorker: { url: `${import.meta.env.BASE_URL}sw.js?mock=1` }
  });
}
