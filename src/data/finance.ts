import type {
  AmcContract,
  Bill,
  DeviceRecord,
  Invoice,
  Payment,
  PayrollRun,
  PettyCash,
  PreventiveVisit,
  SavedReport,
  Ticket
} from '../types/backoffice';
import type { ExchangeRate } from '../types/fx';
import type { CashAdvance, ExpenseClaim } from '../types/expenses';
import type { EInvoiceSubmission } from '../features/finance/eInvoice';
import type { PaymentFile } from '../features/finance/paymentFile';

/** Live finance and service records; filled by the back-office engine. */
export const invoices: Invoice[] = [];
export const payments: Payment[] = [];
export const bills: Bill[] = [];
export const pettyCash: PettyCash[] = [];
/** ACC-06: cash advances to employees and their expense claims (features/finance/advances.ts). */
export const cashAdvances: CashAdvance[] = [];
export const expenseClaims: ExpenseClaim[] = [];
export const payrollRuns: PayrollRun[] = [];
export const tickets: Ticket[] = [];
export const amcContracts: AmcContract[] = [];
export const preventiveVisits: PreventiveVisit[] = [];
export const devices: DeviceRecord[] = [];
export const savedReports: SavedReport[] = [];

/** UAE-03 / INT-05: every structured invoice or credit note sent to the e-invoicing service provider. */
export const eInvoiceSubmissions: EInvoiceSubmission[] = [];
/** INT-03: the bank payment files Accounts exported. */
export const paymentFiles: PaymentFile[] = [];

/**
 * NFR-02: the exchange-rate history, AED per unit. The dirham is pegged to the US dollar at 3.6725; the other rates
 * are demo values Accounts would record from the bank or the Central Bank.
 */
export const exchangeRates: ExchangeRate[] = [
  {
    id: 'fx-usd-peg',
    currency: 'USD',
    rate: 3.6725,
    effectiveDate: '1997-11-01',
    source: 'CBUAE peg',
    createdBy: 'system'
  },
  { id: 'fx-eur-1', currency: 'EUR', rate: 3.96, effectiveDate: '2026-01-01', source: 'Demo', createdBy: 'system' },
  { id: 'fx-eur-2', currency: 'EUR', rate: 4.05, effectiveDate: '2026-07-01', source: 'Demo', createdBy: 'system' },
  { id: 'fx-gbp-1', currency: 'GBP', rate: 4.68, effectiveDate: '2026-01-01', source: 'Demo', createdBy: 'system' },
  { id: 'fx-cny-1', currency: 'CNY', rate: 0.51, effectiveDate: '2026-01-01', source: 'Demo', createdBy: 'system' }
];
