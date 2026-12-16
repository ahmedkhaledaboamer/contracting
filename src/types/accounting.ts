import type { Currency, L } from './domain';
import type { BillVatTreatment } from './backoffice';

/* ---------- Chart of accounts ---------- */

export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export const accountTypes: AccountType[] = ['asset', 'liability', 'equity', 'revenue', 'expense'];
export type ExpenseStatement = 'costOfSales' | 'selling' | 'admin';
export const expenseStatements: ExpenseStatement[] = ['costOfSales', 'selling', 'admin'];
export type NormalBalance = 'debit' | 'credit';

export interface Account {
  id: string;
  /** Four-digit code; the first digit is the class (1 assets … 6 operating expenses). */
  code: string;
  name: L;
  type: AccountType;
  normal: NormalBalance;
  parentId?: string;
  /** A grouping account: shown in the tree and totals, never posted to. */
  isHeader: boolean;
  active: boolean;
  /** Set on accounts the system posts to automatically (bank, receivables, VAT…). */
  systemKey?: SystemAccountKey;
  /** UAE-02: on an expense account, the share (1–100%) that is not deductible for Corporate Tax. */
  ctDisallowedPercent?: number;
  /** ACC-EXT-01: where an expense shows on the profit and loss; unset is an operating expense. */
  statement?: ExpenseStatement;
  /** ACC-EXT-02: codes of another chart that stand for this account. */
  legacyCodes?: string[];
  /** T-38: on an account the system never posts to by itself: used by journal, or unused, and why. */
  usage?: AccountUsage;
  /** ACC-04: on a company bank account, the bank and its IBAN. */
  bank?: { bankName: string; iban: string };
}

/** Accounts the auto-posting rules need, looked up by key so a code can change without breaking them. */
export type SystemAccountKey =
  | 'bank'
  | 'pettyCash'
  | 'cashOnHand'
  | 'receivables'
  | 'inventory'
  | 'vatInput'
  | 'payables'
  | 'grni'
  | 'vatOutput'
  | 'salariesPayable'
  | 'contractLiabilities'
  | 'customerAdvances'
  | 'deferredRevenue'
  | 'suspense'
  | 'shareCapital'
  | 'retainedEarnings'
  | 'revenueConstruction'
  | 'revenueFitout'
  | 'revenueInfrastructure'
  | 'revenueService'
  | 'otherIncome'
  | 'projectMaterials'
  | 'projectLabor'
  | 'projectSiteExpenses'
  | 'salaries'
  | 'transport'
  | 'tools'
  | 'hospitality'
  | 'bankCharges'
  | 'generalExpenses'
  | 'fixedAssets'
  | 'accumulatedDepreciation'
  | 'depreciation'
  | 'vehicles'
  | 'officeEquipment'
  | 'stockGain'
  | 'stockLoss'
  | 'assetDisposalGain'
  | 'assetDisposalLoss'
  | 'badDebts'
  | 'doubtfulDebts'
  | 'doubtfulAllowance'
  | 'retentionReceivable'
  | 'fxDifferences'
  | 'employeeLoans'
  | 'employeeAdvances';

/* ---------- Journal ---------- */

export type JournalSource =
  | 'manual'
  | 'invoice'
  | 'payment'
  | 'bill'
  | 'payroll'
  | 'stock'
  | 'pettyCash'
  | 'labor'
  | 'revenue'
  | 'opening'
  | 'bank'
  | 'depreciation'
  | 'fixedAsset'
  | 'yearClose'
  | 'provision'
  | 'reversal';
export const journalSources: JournalSource[] = [
  'manual',
  'invoice',
  'payment',
  'bill',
  'payroll',
  'stock',
  'pettyCash',
  'labor',
  'revenue',
  'opening',
  'bank',
  'depreciation',
  'fixedAsset',
  'yearClose',
  'provision',
  'reversal'
];

type JournalStatus = 'draft' | 'posted';

export interface JournalLine {
  id: string;
  accountId: string;
  /** Amounts are in the functional currency (AED). A line has a debit or a credit, never both. */
  debit: number;
  credit: number;
  memo?: string;
  projectId?: string;
  /** ACC-01: the cost centre (Settings › Fixed lists › Cost centres) the line is charged to. */
  costCentre?: string;
  /** On VAT lines: the net amount the tax was charged on, for the VAT return. */
  taxBase?: number;
  /**
   * On the sale or purchase line of an invoice or bill: its VAT treatment and side, with the net amount in taxBase.
   * Zero-rated, exempt and out-of-scope amounts post no VAT line, so the VAT return reads them from here.
   */
  vatTreatment?: BillVatTreatment;
  vatSide?: 'output' | 'input';
}

export interface JournalEntry {
  id: string;
  code: string;
  /** Accounting date, YYYY-MM-DD. */
  date: string;
  reference: string;
  memo: string;
  source: JournalSource;
  /** The document the entry came from, for drill-down. */
  sourceId?: string;
  sourceCode?: string;
  /** Idempotency key of an automatic posting: one entry per document event. */
  sourceKey?: string;
  status: JournalStatus;
  lines: JournalLine[];
  /** Currency of the source document; lines are converted to AED at the app's rates. */
  currency: Currency;
  attachments: string[];
  createdBy: string;
  createdAt: string;
  postedBy?: string;
  postedAt?: string;
  /** This entry reverses that one. */
  reversalOf?: string;
  /** This entry was reversed by that one. */
  reversedBy?: string;
  /** The document date fell in a closed period, so the entry was dated into the first open one. */
  movedFrom?: string;
}

export interface AccountingPeriod {
  /** YYYY-MM */
  id: string;
  closed: boolean;
  closedBy?: string;
  closedAt?: string;
  closeRequest?: CloseRequest;
}

/** ACC-08: the Accountant's request to close a month, with a note on every point still open. */
export interface CloseRequest {
  status: 'pending' | 'returned' | 'approved';
  by: string;
  at: string;
  notes: { key: CloseCheckKey; count: number; note: string }[];
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
}

/** T-38: how an account no automatic posting uses is used. */
export interface AccountUsage {
  kind: 'manual' | 'unused';
  reason: string;
}

export type CloseCheckKey =
  | 'accounts'
  | 'drafts'
  | 'balanced'
  | 'bank'
  | 'depreciation'
  | 'bankStatements'
  | 'receipts'
  | 'invoices'
  | 'payments'
  | 'payroll'
  | 'stock'
  | 'suspense'
  | 'monthEnd'
  | 'revenue'
  | 'tax'
  | 'accruals';

export interface CloseCheck {
  key: CloseCheckKey;
  /** Open, it blocks closing; a point that is not critical needs a note instead. */
  critical: boolean;
  /** Accounts confirm it themselves: the books cannot tell. */
  confirm: boolean;
  count: number;
  ok: boolean;
}

/* ---------- Settings ---------- */

/**
 * When contract revenue is recognised. Contract value is never revenue by itself.
 * progress: approved progress × contract value (current Finance policy, to be confirmed);
 * billing: as invoices are issued; completion: in full when the project is completed.
 */
export type RevenuePolicy = 'progress' | 'billing' | 'completion';
export const revenuePolicies: RevenuePolicy[] = ['progress', 'billing', 'completion'];

/** ACC-03: a maintenance contract's revenue month by month over its term, or all of it with the invoice. */
export type AmcPolicy = 'term' | 'billing';
export const amcPolicies: AmcPolicy[] = ['term', 'billing'];

export interface AccountingSettings {
  /** Company Tax Registration Number (UAE, 15 digits). */
  trn: string;
  revenuePolicy: RevenuePolicy;
  amcPolicy: AmcPolicy;
  functionalCurrency: 'AED';
  /** The standard UAE VAT rate. Zero-rated, exempt and out-of-scope documents carry no VAT (see VatTreatment in backoffice.ts). */
  vatRate: 5;
}

/* ---------- Bank accounts ---------- */

/** ACC-04: one of the company's bank accounts, kept as an account of the chart. The main one is the default. */
export interface CompanyBankAccount {
  id: string;
  code: string;
  name: L;
  bankName: string;
  iban: string;
  active: boolean;
  main: boolean;
  balance: number;
}

/* ---------- Bank reconciliation ---------- */

export interface StatementLine {
  id: string;
  date: string;
  description: string;
  reference: string;
  /** Money in is positive, money out negative, in AED. */
  amount: number;
  /** ACC-04: the book line it is matched to, the others when several make it up, and the statement lines sharing it. */
  match?: {
    entryId: string;
    lineId: string;
    auto: boolean;
    also?: { entryId: string; lineId: string }[];
    with?: string[];
  };
}

export interface BankStatement {
  id: string;
  code: string;
  accountId: string;
  fileName: string;
  importedAt: string;
  importedBy: string;
  lines: StatementLine[];
  status: 'open' | 'finalized';
  finalizedAt?: string;
  finalizedBy?: string;
}

/** A posted bank line not yet matched to a statement line. */
export interface BookItem {
  /** The bank account the line is on. */
  accountId: string;
  entryId: string;
  entryCode: string;
  lineId: string;
  date: string;
  reference: string;
  memo: string;
  /** Debit minus credit on the bank account: money in is positive. */
  amount: number;
}

/* ---------- Audit ---------- */

export interface AccountingAuditEntry {
  id: string;
  at: string;
  actorId: string;
  action: L;
  target: string;
}

/* ---------- Reports ---------- */

export interface LedgerRow {
  entryId: string;
  entryCode: string;
  lineId: string;
  date: string;
  reference: string;
  memo: string;
  source: JournalSource;
  sourceId?: string;
  sourceCode?: string;
  projectId?: string;
  debit: number;
  credit: number;
  /** Running balance on the account's normal side. */
  balance: number;
}

export interface LedgerReport {
  account: Account;
  opening: number;
  rows: LedgerRow[];
  closing: number;
}

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: L;
  type: AccountType;
  opening: number;
  debit: number;
  credit: number;
  /** Closing balance as debit minus credit. */
  closing: number;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalCredit: number;
  /** Closing debit balances minus closing credit balances; zero when the books balance. */
  difference: number;
}

/** ACC-01: the approved budget of a P&L figure for the period, and how far the actual is from it. */
export interface BudgetComparison {
  budget: number;
  /** Actual less budget. */
  variance: number;
  /** Variance as a percent of the budget; null without a budget. */
  variancePercent: number | null;
}

export interface StatementSection extends Partial<BudgetComparison> {
  key: string;
  rows: ({ accountId: string; code: string; name: L; amount: number } & Partial<BudgetComparison>)[];
  total: number;
}

export interface BalanceSheet {
  asOf: string;
  assets: StatementSection;
  liabilities: StatementSection;
  equity: StatementSection;
  /** Revenue minus expenses not yet closed to retained earnings. */
  currentEarnings: number;
  /** Assets minus liabilities minus equity (with current earnings); zero when the books balance. */
  difference: number;
}

export interface ProfitAndLoss {
  from: string;
  to: string;
  revenue: StatementSection;
  costOfSales: StatementSection;
  grossProfit: number;
  expenses: StatementSection;
  netProfit: number;
  /** ACC-01: only this cost centre's postings and budget lines. */
  costCentre?: string;
  /** ACC-01: the approved budget of the period, or for one project its own budget (contract value, baseline and approved changes). */
  budget?: { grossProfit: BudgetComparison; netProfit: BudgetComparison };
  /** Whose budget the comparison uses: the period's approved account budgets, or the project's for the whole project. */
  budgetBasis?: 'period' | 'project';
}

/** ACC-01: one budget line: a fiscal (calendar) year, a revenue or expense account, optionally one cost centre. */
export interface AccountBudget {
  id: string;
  fiscalYear: number;
  accountId: string;
  accountCode: string;
  accountName: L;
  accountType: AccountType;
  costCentre?: string;
  /** Twelve amounts, the fiscal year's first month (`startMonth`) first. */
  months: number[];
  /** ACC-01: the month (1–12) the line's fiscal year starts in, as set when it was prepared; 1 when missing. */
  startMonth?: number;
  total: number;
  status: 'draft' | 'approved' | 'rejected';
  note?: string;
  preparedBy: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  imported?: boolean;
  createdAt: string;
}

/** ACC-01: the four columns of the P&L comparison. */
export type ComparisonColumn = 'month' | 'monthPriorYear' | 'ytd' | 'ytdPriorYear';
export const comparisonColumns: ComparisonColumn[] = ['month', 'monthPriorYear', 'ytd', 'ytdPriorYear'];
type ByColumn = Record<ComparisonColumn, number>;
export interface ComparisonSection {
  rows: ({ accountId: string; code: string; name: L } & ByColumn)[];
  total: ByColumn;
}
/** ACC-01: the P&L of the month and the year to date, against the same periods a year earlier. */
export interface PnlComparison {
  to: string;
  periods: Record<ComparisonColumn, [string, string]>;
  revenue: ComparisonSection;
  costOfSales: ComparisonSection;
  expenses: ComparisonSection;
  grossProfit: ByColumn;
  netProfit: ByColumn;
}
/** ACC-01: the P&L by cost centre; lines without one are 'unallocated', so the rows add up to the P&L. */
export interface CostCentreReport {
  from: string;
  to: string;
  rows: { key: string; revenue: number; costOfSales: number; expenses: number; net: number }[];
  netProfit: number;
}
export type StatementLineKind = 'invoice' | 'creditNote' | 'writeOff' | 'payment' | 'refund';
/** ACC-01: a customer's statement of account. */
export interface CustomerStatement {
  clientId: string;
  from: string;
  to: string;
  opening: number;
  lines: {
    date: string;
    kind: StatementLineKind;
    code: string;
    ref?: string;
    debit: number;
    credit: number;
    balance: number;
  }[];
  debits: number;
  credits: number;
  closing: number;
}

/** A UAE VAT return (VAT 201 layout, simplified to the boxes this business uses). */
export interface VatReturn {
  from: string;
  to: string;
  trn: string;
  /** Box 1: standard-rated supplies (net) and the 5% output VAT on them. */
  taxableSales: number;
  outputVat: number;
  /** PRC-05 box 3: imports under the reverse charge (net), and the output VAT self-assessed on them. */
  reverseChargeSupplies: number;
  reverseChargeVat: number;
  /** Box 4: zero-rated supplies (taxable at 0%). */
  zeroRatedSales: number;
  /** Box 5: exempt supplies. */
  exemptSales: number;
  /** Memo only: supplies outside the scope of UAE VAT. Not part of the return totals. */
  outOfScopeSales: number;
  /** Boxes 1 + 4 + 5. */
  totalSales: number;
  /** Box 9: standard-rated expenses (net) and the recoverable input VAT on them. */
  taxablePurchases: number;
  inputVat: number;
  /** Memo only: purchases with no VAT (zero-rated, exempt or out of scope). */
  nonVatPurchases: number;
  /** Output VAT minus recoverable input VAT: payable when positive, refundable when negative. */
  netPayable: number;
}

export interface CashFlowRow {
  key: string;
  label: L;
  amount: number;
}

/** Cash flow statement by the indirect method, built from the ledger. */
export interface CashFlowStatement {
  from: string;
  to: string;
  netProfit: number;
  /** Non-cash items added back, such as depreciation. */
  adjustments: CashFlowRow[];
  /** Changes in working capital: receivables, inventory, VAT, payables, contract balances… */
  workingCapital: CashFlowRow[];
  operating: number;
  investing: CashFlowRow[];
  investingTotal: number;
  financing: CashFlowRow[];
  financingTotal: number;
  netChange: number;
  openingCash: number;
  closingCash: number;
  /** Cash and bank accounts with their opening and closing balances. */
  cashAccounts: { accountId: string; code: string; name: L; opening: number; closing: number }[];
  /** Closing cash minus (opening cash + net change); zero when the statement reconciles. */
  difference: number;
}

export interface ProjectProfitability {
  projectId: string;
  currency: Currency;
  contractValue: number;
  /** From the approved BOQ budget. */
  estimatedCost: number;
  estimatedProfit: number;
  estimatedMargin: number;
  /** From the ledger, converted back to the project currency. */
  recognizedRevenue: number;
  actualCost: number;
  actualProfit: number;
  actualMargin: number;
}
