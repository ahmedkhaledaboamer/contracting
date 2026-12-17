import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Provider } from 'react-redux';
import '../../../lib/i18n';
import { store } from '../../../store';
import { sessionAuthenticated } from '../../../store/authSlice';
import type { RoleId } from '../../../types/domain';
import { employeeById } from '../../../data/employees';
import { maintenanceTeam } from '../../../data/team';
import { useTechnicianSuggestions, useTickets } from '../../backoffice/api';
import { AssignmentPage } from './ServicePages';

vi.mock('../../../hooks/useLookups', async (original) => ({
  ...(await original<typeof import('../../../hooks/useLookups')>()),
  useEmployeeById: () => (id: string | undefined) => (id ? employeeById[id] : undefined),
  useMaintenanceTeam: () => [],
  useTeams: () => ({ teamByRole: {}, fieldTeam: [], maintenanceTeam: [], skills: {} })
}));

vi.mock('../../backoffice/api', async (original) => ({
  ...(await original<typeof import('../../backoffice/api')>()),
  useTickets: vi.fn(),
  useTechnicianSuggestions: vi.fn()
}));

const ticket = {
  id: 't1',
  code: 'TK-1',
  status: 'open',
  priority: 'medium',
  system: 'plumbing',
  subject: { en: 'Water leak under the sink', ar: 'تسرب مياه أسفل المغسلة' },
  openedAt: new Date().toISOString(),
  slaDue: new Date(Date.now() + 3_600_000).toISOString()
};

/** Signs in as the role's demo user. */
const signIn = (role: RoleId, userId: string) =>
  store.dispatch(sessionAuthenticated({ user: employeeById[userId], role, permissions: [] }));

const answer = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: vi.fn() });

/** The page reads `?open=` from the URL, so it renders inside a router. */
async function renderPage() {
  const rootRoute = createRootRoute({ component: AssignmentPage, notFoundComponent: () => null });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/service/assignment'] })
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
  await screen.findByText('Water leak under the sink');
}

describe('AssignmentPage', () => {
  beforeEach(() => {
    vi.mocked(useTickets).mockReturnValue(answer([ticket]) as never);
  });

  it('shows the ticket without crashing while suggestions are still loading', async () => {
    vi.mocked(useTechnicianSuggestions).mockReturnValue(answer(undefined) as never);
    await renderPage();
    expect(screen.getByText('Water leak under the sink')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /assign to/i })).not.toBeInTheDocument();
  });

  it('lets the Maintenance Manager assign the suggested technician and set the priority', async () => {
    signIn('maintenanceManager', 'emp-47');
    const tech = maintenanceTeam[0];
    vi.mocked(useTechnicianSuggestions).mockReturnValue(answer({ plumbing: tech.id }) as never);
    await renderPage();
    expect(screen.getByRole('button', { name: new RegExp(tech.name.en.split(' ')[0]) })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Priority' })).toBeEnabled();
  });

  it('does not let a maintenance engineer assign or set priority', async () => {
    signIn('maintenanceEngineer', 'emp-16');
    const tech = maintenanceTeam[0];
    vi.mocked(useTechnicianSuggestions).mockReturnValue(answer({ plumbing: tech.id }) as never);
    await renderPage();
    expect(screen.getByRole('button', { name: new RegExp(tech.name.en.split(' ')[0]) })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Priority' })).toBeDisabled();
  });
});
