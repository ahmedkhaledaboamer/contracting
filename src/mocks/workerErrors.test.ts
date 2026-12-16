import { describe, expect, it } from 'vitest';
import { ignoreWorkerRefreshErrors, isWorkerRefreshError } from './workerErrors';

const refresh = (script: string, ending = 'Not found') =>
  `Failed to update a ServiceWorker for scope ('http://localhost:5199/') with script ('${script}'): ${ending}`;

describe('isWorkerRefreshError', () => {
  it('matches the error MSW leaves uncaught', () => {
    expect(isWorkerRefreshError(new TypeError(refresh('http://localhost:5199/mockServiceWorker.js')))).toBe(true);
  });

  it.each([
    ['another worker script', new TypeError(refresh('http://localhost:5199/sw.js'))],
    ['a different failure', new TypeError(refresh('http://localhost:5199/mockServiceWorker.js', 'Network error'))],
    ['extra text', new TypeError(`${refresh('http://localhost:5199/mockServiceWorker.js')} (retry)`)],
    ['a plain Error', new Error(refresh('http://localhost:5199/mockServiceWorker.js'))],
    ['a string', refresh('http://localhost:5199/mockServiceWorker.js')],
    ['an unrelated error', new TypeError('Cannot read properties of undefined')]
  ])('leaves %s alone', (_, reason) => {
    expect(isWorkerRefreshError(reason)).toBe(false);
  });
});

describe('ignoreWorkerRefreshErrors', () => {
  const reject = (reason: unknown) => {
    const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent;
    Object.defineProperty(event, 'reason', { value: reason });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('silences only the MSW refresh error', () => {
    ignoreWorkerRefreshErrors(window);
    expect(reject(new TypeError(refresh('http://localhost:5199/mockServiceWorker.js')))).toBe(true);
    expect(reject(new TypeError('Cannot read properties of undefined'))).toBe(false);
    expect(reject(new Error('Request failed'))).toBe(false);
  });
});
