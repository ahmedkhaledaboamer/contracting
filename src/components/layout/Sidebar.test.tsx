import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Provider } from 'react-redux';
import '../../lib/i18n';
import { store } from '../../store';
import { sessionAuthenticated } from '../../store/authSlice';
import { collapseAllNavGroups } from '../../store/uiSlice';
import { employeeById } from '../../data/employees';
import { Sidebar } from './Sidebar';

vi.mock('../../hooks/useLookups', async (original) => ({
  ...(await original<typeof import('../../hooks/useLookups')>()),
  useEmployeeById: () => (id: string | undefined) => (id ? employeeById[id] : undefined)
}));
vi.mock('../../features/workspace/hooks/usePendingApprovals', () => ({ usePendingApprovals: () => 0 }));
vi.mock('../../features/operations/api', async (original) => ({
  ...(await original<typeof import('../../features/operations/api')>()),
  useInventory: () => ({ data: [] })
}));

function renderAt(path: string) {
  const rootRoute = createRootRoute({ component: Sidebar, notFoundComponent: () => null });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: [path] }) });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
}

/** Section header buttons: the ones that control a collapsible item list. */
const sectionHeaders = () => screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-controls'));
const header = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^(Expand|Collapse) ${name} section$`) });
const panelOf = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-controls') ?? '');

// The full sidebar renders every department; under a loaded full-suite run it can pass the default 5 s.
describe('Sidebar sections', { timeout: 30_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    act(() => {
      store.dispatch(sessionAuthenticated({ user: employeeById['emp-1'], role: 'ceo', permissions: ['*'] }));
      store.dispatch(collapseAllNavGroups());
    });
  });

  it('starts with every department section closed', async () => {
    renderAt('/');
    await screen.findByRole('navigation');
    const headers = sectionHeaders();
    expect(headers.length).toBeGreaterThan(5);
    headers.forEach((h) => expect(h).toHaveAttribute('aria-expanded', 'false'));
    headers.forEach((h) => expect(panelOf(h)).toHaveAttribute('inert'));
  });

  it('keeps workspace links visible outside any section', async () => {
    renderAt('/');
    await screen.findByRole('navigation');
    const home = screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/');
    expect(home).toBeInTheDocument();
    expect(home?.closest('[role=group]')).toBeNull();
  });

  it('opens the section that holds the current page', async () => {
    renderAt('/sales/leads');
    expect(await screen.findByRole('button', { name: 'Collapse Sales section' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(header('Marketing')).toHaveAttribute('aria-expanded', 'false');
  });

  it('toggles a section on click and updates aria-expanded and its label', async () => {
    const user = userEvent.setup();
    renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Expand Marketing section' }));
    const open = screen.getByRole('button', { name: 'Collapse Marketing section' });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(panelOf(open)).not.toHaveAttribute('inert');
    expect(panelOf(open)).toHaveAttribute('role', 'group');

    await user.click(open);
    expect(screen.getByRole('button', { name: 'Expand Marketing section' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps open sections after a remount and saves them', async () => {
    const user = userEvent.setup();
    const first = renderAt('/');
    await user.click(await screen.findByRole('button', { name: 'Expand Accounts & Finance section' }));
    expect(JSON.parse(localStorage.getItem('hh.ui') ?? '{}').navOpen).toMatchObject({ finance: true });
    first.unmount();

    renderAt('/');
    expect(await screen.findByRole('button', { name: 'Collapse Accounts & Finance section' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('hides a section when the role can see none of its items', async () => {
    act(() => {
      store.dispatch(
        sessionAuthenticated({ user: employeeById['emp-15'], role: 'hrManager', permissions: ['hr:view'] })
      );
    });
    renderAt('/');
    await screen.findByRole('navigation');
    expect(screen.queryByRole('button', { name: /Sales section$/ })).not.toBeInTheDocument();
    expect(header('HR & Admin')).toBeInTheDocument();
  });
});

describe('saved sidebar state', () => {
  it('loads open sections and ignores missing or invalid values', async () => {
    localStorage.setItem('hh.ui', JSON.stringify({ theme: 'dark', navOpen: { hr: true, sales: 'yes' } }));
    vi.resetModules();
    const fresh = await import('../../store');
    expect(fresh.store.getState().ui.navOpen).toEqual({ hr: true });

    localStorage.setItem('hh.ui', JSON.stringify({ theme: 'dark' }));
    vi.resetModules();
    const older = await import('../../store');
    expect(older.store.getState().ui.navOpen).toEqual({});
  });
});
