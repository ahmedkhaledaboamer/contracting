import { useQuery } from '@tanstack/react-query';
import { accountingKeys } from '../../lib/api/queryKeys';
import { usePermission } from '../../hooks/usePermission';
import { accountingRepository } from './repository';

interface Filter {
  from?: string;
  to?: string;
  projectId?: string;
}

/** Roles that may read the books; everyone else never requests ledger data. */
const BOOK_READERS = ['accountant', 'gm', 'ceo'] as const;

export function useCanReadBooks() {
  const { role } = usePermission();
  return (BOOK_READERS as readonly string[]).includes(role);
}

/** Only the Accountant creates and posts. */
export function useCanPost() {
  return usePermission().role === 'accountant';
}

const clean = <T extends object>(filter: T) =>
  Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== '')) as T;

function useBooks<T, I extends object | undefined>(
  name: string,
  method: (input: I, signal?: AbortSignal) => Promise<T>,
  input: I,
  enabled = true
) {
  const canRead = useCanReadBooks();
  const params = input ? clean(input) : input;
  return useQuery({
    queryKey: accountingKeys.list({ name, ...(params ?? {}) }),
    queryFn: ({ signal }) => method(params as I, signal),
    enabled: canRead && enabled
  });
}

export const useAccounts = () => useBooks('accounts', accountingRepository.listAccounts, undefined);
export const useEntries = () => useBooks('entries', accountingRepository.listEntries, undefined);
export const usePeriods = () => useBooks('periods', accountingRepository.listPeriods, undefined);
export const usePeriodChecklist = (id: string) =>
  useBooks('checklist', accountingRepository.periodChecklist, { id }, Boolean(id));
export const useAccountingSettings = () => useBooks('settings', accountingRepository.settings, undefined);
/** NFR-02: the exchange-rate history, newest first. */
export const useExchangeRates = () => useBooks('fx', accountingRepository.listExchangeRates, {});
export const useLedger = (filter: Filter & { accountId: string }) =>
  useBooks('ledger', accountingRepository.ledger, filter, Boolean(filter.accountId));
export const useTrialBalance = (filter: Filter) => useBooks('tb', accountingRepository.trialBalance, filter);
export const useBalanceSheet = (filter: { asOf?: string; projectId?: string }) =>
  useBooks('bs', accountingRepository.balanceSheet, filter);
export const useProfitAndLoss = (filter: Filter & { from: string; to: string; costCentre?: string }) =>
  useBooks('pnl', accountingRepository.profitAndLoss, filter);
export const useVatReturn = (filter: { from: string; to: string }) =>
  useBooks('vat', accountingRepository.vatReturn, filter);
export const useCorporateTax = (filter: { from: string; to: string }) =>
  useBooks('corporateTax', accountingRepository.corporateTax, filter);
export const useCashFlow = (filter: { from: string; to: string }) =>
  useBooks('cashFlow', accountingRepository.cashFlow, filter);
export const useProfitability = (projectId: string) =>
  useBooks('profitability', accountingRepository.profitability, { projectId }, Boolean(projectId));
export const usePnlComparison = (filter: { to: string; projectId?: string }) =>
  useBooks('pnlComparison', accountingRepository.pnlComparison, filter);
export const useCostCentreReport = (filter: { from: string; to: string }) =>
  useBooks('costCentres', accountingRepository.costCentreReport, filter);
export const useCustomerStatement = (filter: { id: string; from: string; to: string }) =>
  useBooks('customerStatement', accountingRepository.customerStatement, filter, Boolean(filter.id));
export const useStatements = () => useBooks('statements', accountingRepository.listStatements, undefined);
export const useBookItems = () => useBooks('bookItems', accountingRepository.bookItems, undefined);
/** ACC-04: the company's bank accounts, the main one first. */
export const useBankAccounts = () => useBooks('bankAccounts', accountingRepository.listBankAccounts, undefined);
export const useAccountingAudit = () => useBooks('audit', accountingRepository.auditTrail, undefined);
export const useFixedAssets = () => useBooks('fixedAssets', accountingRepository.listFixedAssets, undefined);
/** ACC-01: the P&L budget lines. */
export const useBudgets = (year?: number) => useBooks('budgets', accountingRepository.listBudgets, { year });
