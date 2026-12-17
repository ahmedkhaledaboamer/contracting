import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Provider } from 'react-redux';
import { i18n } from '../../../lib/i18n';
import { store } from '../../../store';
import { employeeById } from '../../../data/employees';
import { useList } from '../../../lib/api/useCommand';
import { useAccountingAudit } from '../../accounting/api';
import { useContracts } from '../../handoff/api';
import { AuditLogTable } from './AuditLogTable';

vi.mock('../../../hooks/useLookups', async (original) => ({
  ...(await original<typeof import('../../../hooks/useLookups')>()),
  useEmployeeById: () => (id: string | undefined) => (id ? employeeById[id] : undefined),
  useClientById: () => () => undefined
}));
vi.mock('../../../lib/api/useCommand', async (original) => ({
  ...(await original<typeof import('../../../lib/api/useCommand')>()),
  useList: vi.fn()
}));
vi.mock('../../handoff/api', async (original) => ({
  ...(await original<typeof import('../../handoff/api')>()),
  useContracts: vi.fn()
}));
vi.mock('../../accounting/api', async (original) => ({
  ...(await original<typeof import('../../accounting/api')>()),
  useAccountingAudit: vi.fn()
}));

type State = { data?: unknown; isLoading: boolean; isError: boolean; refetch: () => void };
const ready = (data: unknown): State => ({ data, isLoading: false, isError: false, refetch: vi.fn() });
const loading = (): State => ({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() });
const failed = (): State => ({ data: undefined, isLoading: false, isError: true, refetch: vi.fn() });

/** Every source answers `answer`, except the audit log itself, which answers `audit`. */
function sources(answer: () => State, audit: State) {
  vi.mocked(useList).mockImplementation(((key: readonly unknown[]) =>
    JSON.stringify(key).includes('audit') ? audit : answer()) as never);
  vi.mocked(useContracts).mockReturnValue(answer() as never);
  vi.mocked(useAccountingAudit).mockReturnValue(answer() as never);
}

function renderTable() {
  const rootRoute = createRootRoute({ component: AuditLogTable, notFoundComponent: () => null });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/'] }) });
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>
  );
}

const emptyTitle = () => i18n.t('insights.audit.emptyTitle');

describe('Audit log table states', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows placeholders, not "no entries", while the sources load', async () => {
    sources(loading, loading());
    renderTable();
    await screen.findByRole('table');
    expect(screen.queryByText(emptyTitle())).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the error with a retry when a source fails, and retries only what failed', async () => {
    const audit = failed();
    sources(() => ready([]), audit);
    renderTable();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(emptyTitle())).not.toBeInTheDocument();
    screen.getByRole('button', { name: i18n.t('common.retry') }).click();
    expect(audit.refetch).toHaveBeenCalledOnce();
  });

  it('says there are no entries once every source answered empty', async () => {
    sources(() => ready([]), ready([]));
    renderTable();
    expect(await screen.findByText(emptyTitle())).toBeInTheDocument();
  });
});
