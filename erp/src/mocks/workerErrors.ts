/** The exact rejection MSW leaves uncaught when refreshing its worker fails. */
const WORKER_REFRESH_FAILED =
  /^Failed to update a ServiceWorker for scope \('[^']+'\) with script \('[^']+\/mockServiceWorker\.js'\): Not found$/;

export function isWorkerRefreshError(reason: unknown): boolean {
  return reason instanceof TypeError && WORKER_REFRESH_FAILED.test(reason.message);
}

/**
 * MSW refreshes an existing worker with `registration.update()` and does not catch it, so a failed refresh
 * surfaces as an unhandled rejection. The worker already running keeps serving, so only that error is ignored.
 * Every other unhandled rejection still reaches the console and the test runners.
 */
export function ignoreWorkerRefreshErrors(target: Window = window): void {
  target.addEventListener('unhandledrejection', (event) => {
    if (isWorkerRefreshError(event.reason)) event.preventDefault();
  });
}
