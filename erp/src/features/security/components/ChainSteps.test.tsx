import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Provider } from 'react-redux';
import { i18n } from '../../../lib/i18n';
import { store } from '../../../store';
import { employeeById } from '../../../data/employees';
import type { RecordChain } from '../approvalPolicy';
import { hasChainHistory } from '../chainHooks';
import { ChainSummary } from './ChainSteps';

vi.mock('../../../hooks/useLookups', async (original) => ({
  ...(await original<typeof import('../../../hooks/useLookups')>()),
  useEmployeeById: () => (id: string | undefined) => (id ? employeeById[id] : undefined)
}));

const at = '2026-12-10T08:30:00.000Z';
const chain: RecordChain = {
  kind: 'purchaseOrder',
  id: 'po-1',
  current: 1,
  steps: [
    {
      roles: ['procurementManager'],
      users: [],
      mode: 'any',
      status: 'done',
      approvals: [{ step: 0, by: 'emp-46', role: 'procurementManager', approve: true, at, note: 'Prices checked' }]
    },
    { roles: ['ceo'], users: [], mode: 'any', reason: 'advance', status: 'current', approvals: [] }
  ],
  history: [
    {
      id: 'apc-old',
      status: 'rejected',
      closedAt: at,
      steps: [{ roles: ['gm'], users: [], mode: 'any' }],
      decisions: [{ step: 0, by: 'emp-2', role: 'gm', approve: false, at, note: 'Advance too high' }]
    }
  ]
};

const renderSummary = (c?: RecordChain) =>
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <ChainSummary chain={c} />
      </QueryClientProvider>
    </Provider>
  );

describe('ROL-06 chain history', () => {
  it('opens from the approval-steps column with who decided each step, when, and the note', async () => {
    renderSummary(chain);
    fireEvent.click(screen.getByRole('button', { name: i18n.t('settings.policy.history.open') }));
    await screen.findByText(i18n.t('settings.policy.history.title'));
    expect(screen.getByText(i18n.t('settings.policy.history.note', { note: 'Prices checked' }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('settings.policy.history.note', { note: 'Advance too high' }))).toBeInTheDocument();
    expect(screen.getAllByText(i18n.t('settings.policy.history.rejected')).length).toBeGreaterThan(0);
  });

  it('offers the history only once something was decided', () => {
    const fresh: RecordChain = { ...chain, history: [], steps: chain.steps.map((s) => ({ ...s, approvals: [] })) };
    expect(hasChainHistory(fresh)).toBe(false);
    expect(hasChainHistory(chain)).toBe(true);
    renderSummary(fresh);
    expect(screen.queryByRole('button', { name: i18n.t('settings.policy.history.open') })).not.toBeInTheDocument();
  });
});
