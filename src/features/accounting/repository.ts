import type {
  Account,
  AccountBudget,
  AccountingAuditEntry,
  AccountingPeriod,
  AccountingSettings,
  AmcPolicy,
  BalanceSheet,
  BankStatement,
  BookItem,
  CashFlowStatement,
  CloseCheck,
  CloseCheckKey,
  CompanyBankAccount,
  ExpenseStatement,
  JournalEntry,
  LedgerReport,
  ProfitAndLoss,
  ProjectProfitability,
  PnlComparison,
  CostCentreReport,
  CustomerStatement,
  RevenuePolicy,
  TrialBalance,
  VatReturn,
  AccountUsage
} from '../../types/accounting';
import { apiClient, createRepository, read, write } from '../../lib/api';
import { accountingKeys, assetKeys, billKeys } from '../../lib/api/queryKeys';
import type { AccountInput, EntryInput, JournalImportEntry, BankSplit, StatementInput } from './engine';
import type { BankAccountInput, BankTransfer, BankTransferInput } from './bankAccounts';
import type { ExchangeRate, ExchangeRateInput } from '../../types/fx';
import type { CorporateTaxComputation } from './corporateTax';
import type {
  DepreciationRun,
  DisposeFixedAssetInput,
  AssetChangeInput,
  FixedAsset,
  FixedAssetInput,
  FixedAssetRegister,
  NewFixedAssetInput
} from '../../types/fixedAssets';
import type { PettyTopUp, PettyTopUpInput } from './engine';
import type { IssuedPdf } from '../documents/issuedPdf';
import type { BudgetInput } from './budgets';

export type AccountRow = Account & { used: boolean };
export type StatementView = BankStatement & {
  statementTotal: number;
  matchedTotal: number;
  difference: number;
  unmatched: number;
};
interface Filter {
  from?: string;
  to?: string;
  projectId?: string;
}

const books = [accountingKeys.all];
/** Asset writes also touch HR company assets and supplier bills. */
const assetFlow = [accountingKeys.all, assetKeys.all, billKeys.all];

/**
 * Double-entry accounting. Every read brings the ledger up to date with the source documents first, so
 * invoices, payments, bills, petty cash, payroll and stock issues always appear in the books.
 */
export const accountingContract = {
  listAccounts: read<AccountRow[]>('/accounting/accounts'),
  listEntries: read<JournalEntry[]>('/accounting/journal'),
  listPeriods: read<AccountingPeriod[]>('/accounting/periods'),
  periodChecklist: read<CloseCheck[], { id: string }>('/accounting/periods/:id/checklist'),
  settings: read<AccountingSettings>('/accounting/settings'),
  /** NFR-02: the exchange-rate history (AED per unit), newest first. */
  listExchangeRates: read<ExchangeRate[], { currency?: string }>('/accounting/exchange-rates'),
  ledger: read<LedgerReport, Filter & { accountId: string }>('/accounting/ledger'),
  trialBalance: read<TrialBalance & { periodDebit: number; periodCredit: number }, Filter>('/accounting/trial-balance'),
  balanceSheet: read<BalanceSheet, { asOf?: string; projectId?: string }>('/accounting/balance-sheet'),
  /** ACC-01: optionally one cost centre; with the approved budget, its variance and variance percent. */
  profitAndLoss: read<ProfitAndLoss, Filter & { from: string; to: string; costCentre?: string }>(
    '/accounting/profit-and-loss'
  ),
  /** The general ledger of an account as a bilingual PDF; logged as an export. */
  ledgerPdf: read<IssuedPdf, Filter & { accountId: string }>('/accounting/ledger/pdf'),
  /** The profit and loss statement as a bilingual PDF; logged as an export. */
  profitAndLossPdf: read<IssuedPdf, Filter & { from?: string; to?: string; costCentre?: string }>(
    '/accounting/profit-and-loss/pdf'
  ),
  vatReturn: read<VatReturn, { from: string; to: string }>('/accounting/vat-return'),
  /** UAE-02: Corporate Tax computation of a tax period: accounting profit plus non-deductible expenses, 9% above the threshold. */
  corporateTax: read<CorporateTaxComputation, { from: string; to: string }>('/accounting/corporate-tax'),
  /** Indirect-method cash flow statement; closing cash equals the cash and bank balances on the balance sheet. */
  cashFlow: read<CashFlowStatement, { from: string; to: string }>('/accounting/cash-flow'),
  profitability: read<ProjectProfitability, { projectId: string }>('/accounting/profitability'),
  /** ACC-01: the month and the year to date against the prior year. */
  pnlComparison: read<PnlComparison, { to?: string; projectId?: string }>('/accounting/comparison'),
  /** ACC-01: the P&L by cost centre, with the unallocated rest. */
  costCentreReport: read<CostCentreReport, { from?: string; to?: string }>('/accounting/cost-centres'),
  /** ACC-01: a customer's statement of account. */
  customerStatement: read<CustomerStatement, { id: string; from?: string; to?: string }>(
    '/accounting/customers/:id/statement'
  ),
  listStatements: read<StatementView[]>('/accounting/bank/statements'),
  bookItems: read<BookItem[]>('/accounting/bank/book-items'),
  /** ACC-04: the company's bank accounts and their balances, the main one first. */
  listBankAccounts: read<CompanyBankAccount[]>('/accounting/bank/accounts'),
  auditTrail: read<AccountingAuditEntry[]>('/accounting/audit'),
  /** Fixed asset register with straight-line depreciation, and the monthly runs. */
  listFixedAssets: read<FixedAssetRegister>('/accounting/fixed-assets'),
  /** ACC-01: the P&L budget lines, drafts and approved; one year when given. */
  listBudgets: read<AccountBudget[], { year?: number }>('/accounting/budgets'),

  createAccount: write<Account, AccountInput>('POST', '/accounting/accounts', books),
  renameAccount: write<Account, { id: string; nameEn: string; nameAr: string }>(
    'PATCH',
    '/accounting/accounts/:id',
    books
  ),
  setAccountActive: write<Account, { id: string; active: boolean }>('POST', '/accounting/accounts/:id/active', books),
  setAccountCorporateTax: write<Account, { id: string; disallowedPercent: number }>(
    'PATCH',
    '/accounting/accounts/:id/corporate-tax',
    books
  ),
  setAccountUsage: write<Account, { id: string; kind: AccountUsage['kind'] | null; reason?: string }>(
    'PATCH',
    '/accounting/accounts/:id/usage',
    books
  ),
  setAccountStatement: write<Account, { id: string; statement: ExpenseStatement | null }>(
    'PATCH',
    '/accounting/accounts/:id/statement',
    books
  ),
  deleteAccount: write<null, { id: string }>('DELETE', '/accounting/accounts/:id', books),

  createEntry: write<JournalEntry, EntryInput>('POST', '/accounting/journal', books),
  /** The accountant's Excel sheet, saved as drafts: all of them or none. */
  importEntries: write<JournalEntry[], { entries: JournalImportEntry[] }>('POST', '/accounting/journal/import', books),
  updateEntry: write<JournalEntry, EntryInput & { id: string }>('PATCH', '/accounting/journal/:id', books),
  deleteEntry: write<null, { id: string }>('DELETE', '/accounting/journal/:id', books),
  postEntry: write<JournalEntry, { id: string }>('POST', '/accounting/journal/:id/post', books),
  reverseEntry: write<JournalEntry, { id: string; date: string; reason: string }>(
    'POST',
    '/accounting/journal/:id/reverse',
    books
  ),

  /** ACC-08: the Accountant asks with a note on every open point; management closes or sends back. */
  requestPeriodClose: write<AccountingPeriod, { id: string; notes: Partial<Record<CloseCheckKey, string>> }>(
    'POST',
    '/accounting/periods/:id/close-request',
    books
  ),
  closePeriod: write<AccountingPeriod, { id: string; approve: boolean; reason?: string }>(
    'POST',
    '/accounting/periods/:id/close',
    books
  ),
  reopenPeriod: write<AccountingPeriod, { id: string; reason: string }>(
    'POST',
    '/accounting/periods/:id/reopen',
    books
  ),
  closeYear: write<JournalEntry, { year: string }>('POST', '/accounting/years/:year/close', books),

  createBankAccount: write<CompanyBankAccount, BankAccountInput>('POST', '/accounting/bank/accounts', books),
  updateBankAccount: write<CompanyBankAccount, BankAccountInput & { id: string; active: boolean }>(
    'PATCH',
    '/accounting/bank/accounts/:id',
    books
  ),
  /** Money moved between two of the company's accounts: never income. */
  transferBetweenBanks: write<BankTransfer, BankTransferInput>('POST', '/accounting/bank/transfers', books),
  importStatement: write<BankStatement, StatementInput>('POST', '/accounting/bank/statements', books),
  autoMatch: write<number, { id: string }>('POST', '/accounting/bank/statements/:id/auto-match', books),
  matchLine: write<
    null,
    {
      id: string;
      lineId: string;
      entryId: string;
      bookLineId: string;
      alsoBookLines?: string[];
      alsoLines?: string[];
    }
  >('POST', '/accounting/bank/statements/:id/lines/:lineId/match', books),
  unmatchLine: write<null, { id: string; lineId: string }>(
    'POST',
    '/accounting/bank/statements/:id/lines/:lineId/unmatch',
    books
  ),
  /** A line with nothing in the books: a bank charge, bank interest, or (by default) an unknown deposit. */
  postBankItem: write<JournalEntry, { id: string; lineId: string; interest?: boolean; splits?: BankSplit[] }>(
    'POST',
    '/accounting/bank/statements/:id/lines/:lineId/post',
    books
  ),
  finalizeStatement: write<BankStatement, { id: string }>('POST', '/accounting/bank/statements/:id/finalize', books),

  setFixedAsset: write<FixedAsset, FixedAssetInput>('PATCH', '/accounting/fixed-assets/:assetId', books),
  /** ACC-05: asks to add to an asset's cost or impair it; management decides it. */
  requestAssetChange: write<FixedAsset, AssetChangeInput>('POST', '/accounting/fixed-assets/:assetId/changes', books),
  decideAssetChange: write<FixedAsset, { assetId: string; changeId: string; approve: boolean }>(
    'POST',
    '/accounting/fixed-assets/:assetId/changes/:changeId/decide',
    books
  ),
  /** Posts the month's depreciation (Dr depreciation / Cr accumulated depreciation), once per asset per month. */
  runDepreciation: write<DepreciationRun, { month: string }>('POST', '/accounting/depreciation-runs', books),
  /** Registers a bought asset and posts it: Dr asset (+ input VAT) / Cr bank, cash or a new supplier bill, or links a bill. */
  registerFixedAsset: write<FixedAsset, NewFixedAssetInput>('POST', '/accounting/fixed-assets', assetFlow),
  /** Sale or write-off: removes cost and accumulated depreciation, posts proceeds (+ output VAT) and the gain or loss. */
  disposeFixedAsset: write<FixedAsset, DisposeFixedAssetInput>(
    'POST',
    '/accounting/fixed-assets/:assetId/dispose',
    assetFlow
  ),
  /** Refills the petty cash fund from the bank or cash on hand: Dr petty cash / Cr bank. */
  topUpPettyCash: write<PettyTopUp, PettyTopUpInput>('POST', '/accounting/petty-cash/top-ups', books),
  /** An imported bank statement deleted before anything on it was matched (for example the wrong file). */
  deleteStatement: write<null, { id: string }>('DELETE', '/accounting/bank/statements/:id', books),

  /** ACC-01: the Accountant prepares the budget as drafts; the GM or CEO approves them, never their own. */
  createBudget: write<AccountBudget, BudgetInput>('POST', '/accounting/budgets', books),
  updateBudget: write<AccountBudget, Pick<BudgetInput, 'months' | 'annual' | 'note'> & { id: string }>(
    'PATCH',
    '/accounting/budgets/:id',
    books
  ),
  deleteBudget: write<null, { id: string }>('DELETE', '/accounting/budgets/:id', books),
  decideBudgets: write<AccountBudget[], { ids: string[]; approve: boolean; comment?: string }>(
    'POST',
    '/accounting/budgets/decide',
    books
  ),

  updateSettings: write<AccountingSettings, { trn?: string; revenuePolicy?: RevenuePolicy; amcPolicy?: AmcPolicy }>(
    'PATCH',
    '/accounting/settings',
    books
  ),
  /** NFR-02: a new rate for a foreign currency from a date. Rates are never edited; a newer one takes over. */
  addExchangeRate: write<ExchangeRate, ExchangeRateInput>('POST', '/accounting/exchange-rates', books)
};

export const accountingRepository = createRepository(accountingContract, apiClient, 'accounting');
