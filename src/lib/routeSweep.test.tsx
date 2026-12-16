import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, waitFor } from '@testing-library/react';
import { createRoot, type Root } from 'react-dom/client';
import { getResponse } from 'msw';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
  type AnyRouter,
  type ErrorComponentProps
} from '@tanstack/react-router';
import { Provider } from 'react-redux';
import './i18n';
import { store } from '../store';
import { queryClient } from './queryClient';
import { routeTree } from './router';
import { setupApi } from './api/setup';
import { handlers } from '../mocks/handlers';
import { authRepository } from '../features/auth/repository';
import { establishSession } from '../features/auth/session';
import { clients } from '../data/clients';
import { projects } from '../data/projects';
import { employees } from '../data/employees';
import { boqs } from '../data/chain';
import { settingsSections } from '../features/settings/sections';

/*
 * Opens every page of the app as the CEO (who sees every department) against the in-browser mock API, and fails
 * when a page lands on its error boundary. Customer and sign-in pages are opened too, without a staff session.
 * Each group mounts the app once and moves from page to page, as a person would, which keeps the sweep fast.
 */

/** Sends the app's requests to the mock API handlers, as the service worker does in the browser. */
async function mockFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  const request = new Request(url, { ...init, signal: undefined });
  return (await getResponse(handlers, request)) ?? new Response(null, { status: 404 });
}

let crash: unknown;
function Crash({ error }: ErrorComponentProps) {
  crash ??= error;
  return <div data-testid="route-crash" />;
}

/** One mounted app for a group of pages. */
function mountApp() {
  let router: AnyRouter | undefined;
  let root: Root | undefined;
  let host: HTMLElement | undefined;

  const settle = async () => {
    await waitFor(() => expect(router?.state.status).toBe('idle'), { timeout: 20_000 });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0), { timeout: 20_000 });
    // One more turn so the data that just arrived is rendered.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  };

  const open = async (path: string) => {
    crash = undefined;
    if (!router) {
      router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: [path] }),
        defaultErrorComponent: Crash,
        defaultPendingMs: 0
      });
      host = document.body.appendChild(document.createElement('div'));
      root = createRoot(host);
      const app = router;
      await act(async () =>
        root?.render(
          <Provider store={store}>
            <QueryClientProvider client={queryClient}>
              <RouterProvider router={app} />
            </QueryClientProvider>
          </Provider>
        )
      );
    } else {
      const app = router;
      await act(() => app.navigate({ href: path }));
    }
    await settle();
    const stack = crash instanceof Error ? crash.stack : String(crash);
    expect(crash, `${path} crashed: ${stack}`).toBeUndefined();
    expect(host?.querySelector('[data-testid=route-crash]')).toBeNull();
  };

  const unmount = () => {
    act(() => root?.unmount());
    host?.remove();
    router = undefined;
  };
  return { open, unmount };
}

/** A value for each path parameter, from the demo data. */
const params: Record<string, string> = {
  $clientId: clients[0].id,
  $projectId: projects[0].id,
  $employeeId: employees[0].id,
  $code: boqs[0]?.code ?? 'BOQ-1',
  $token: 'reset-token'
};

const staffPaths = (() => {
  const router = createRouter({ routeTree });
  const paths = Object.keys(router.routesByPath)
    .filter((p) => !['/login', '/forgot-password', '/forbidden'].includes(p))
    .filter((p) => !/^\/(sign|pay|handover|invoice|verify|reset-password)\//.test(p))
    .filter((p) => p !== '/insights/settings/$section')
    .map((p) => p.replace(/\$\w+/g, (name) => params[name] ?? name));
  return [...paths, ...settingsSections.map((s) => `/insights/settings/${s.id}`)];
})();

const groups = ['/sales', '/marketing', '/presales', '/projects', '/technical', '/procurement', '/store', '/finance'];
const groupOf = (path: string) =>
  groups.find((g) => path.startsWith(`${g}/`)) ??
  (/^\/(service|hr)\//.test(path) ? '/service + /hr' : /^\/insights\//.test(path) ? '/insights' : 'workspace');

beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(mockFetch));
  // jsdom has no layout: scrolling a step or a row into view does nothing here.
  if (typeof Element.prototype.scrollIntoView !== 'function')
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => undefined });
  queryClient.setDefaultOptions({ queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: false } });
  setupApi();
});
afterAll(() => vi.unstubAllGlobals());

describe('public pages', { timeout: 30_000 }, () => {
  // Each customer page is its own visit: a fresh app for each.
  it.each([
    '/login',
    '/forgot-password',
    '/reset-password/reset-token',
    '/sign/demo-sign',
    '/pay/demo-pay',
    '/handover/demo-handover',
    '/invoice/unknown-token',
    '/verify/invoice/INV-0001?t=unknown'
  ])('%s opens without a crash', async (path) => {
    const app = mountApp();
    try {
      await app.open(path);
    } finally {
      app.unmount();
    }
  });
});

// A report page computes over the whole demo data; under a loaded full-suite run one can pass 30 s.
describe('staff pages as the CEO', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    establishSession(await authRepository.demoSwitch({ role: 'ceo' }));
  });

  for (const group of [...groups, '/service + /hr', '/insights', 'workspace']) {
    describe(group, () => {
      const app = mountApp();
      afterAll(app.unmount);
      it.each(staffPaths.filter((p) => groupOf(p) === group))('%s opens without a crash', app.open);
    });
  }
});
