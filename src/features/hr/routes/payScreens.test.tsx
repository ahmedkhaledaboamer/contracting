import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Provider } from 'react-redux';
import { store } from '../../../store';
import { hrPolicy } from '../../../data/hr';
import { i18n, loadLanguage } from '../../../lib/i18n';
import { MyPayPage } from './MyPayPage';
import { PayPage } from './PayPage';

vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<typeof import('@tanstack/react-router')>()),
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}));
vi.mock('../repository', async () => {
  const { hrPolicy: policy } = await import('../../../data/hr');
  const none = () => Promise.resolve([]);
  return {
    hrRepository: new Proxy(
      {},
      {
        get: (_, op) =>
          op === 'payPolicy'
            ? () => Promise.resolve(policy)
            : op === 'myPay'
              ? () =>
                  Promise.resolve({
                    payslips: [
                      {
                        runId: 'r1',
                        month: '2026-05',
                        kind: 'monthly',
                        line: {
                          employeeId: 'emp-4',
                          basic: 1000,
                          allowances: 100,
                          overtime: 0,
                          deductions: 50,
                          absent: 0,
                          late: 0,
                          net: 1050,
                          items: [{ kind: 'loan', label: { en: 'Advance', ar: 'سلفة' }, amount: 50 }]
                        }
                      }
                    ],
                    deductions: [],
                    loans: [],
                    loansEnabled: false,
                    openMonth: '2026-06'
                  })
              : none
      }
    )
  };
});

const show = async (ui: React.ReactNode) => {
  await loadLanguage('en');
  await i18n.changeLanguage('en');
  return render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
    </Provider>
  );
};

describe('pay screens', () => {
  afterEach(cleanup);

  it('opens HR › Pay, warning that the rules are not confirmed', async () => {
    expect(hrPolicy.confirmed).toBe(false);
    await show(<PayPage />);
    expect(await screen.findByText(i18n.t('hr.pay.rules.notConfirmed'))).toBeTruthy();
  });

  it('opens one’s own pay, with the loan request off until HR turns loans on', async () => {
    await show(<MyPayPage />);
    expect(await screen.findByText('2026-05')).toBeTruthy();
    expect(screen.getByText(i18n.t('hr.loan.err.off'))).toBeTruthy();
    expect(screen.queryByText(i18n.t('hr.pay.askLoan'))).toBeNull();
  });
});
