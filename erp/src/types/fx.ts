/** NFR-02: foreign currencies of suppliers, the exchange-rate history and the foreign side of bills and payments. */
export const FOREIGN_CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY', 'SAR', 'INR', 'JPY'] as const;
export type ForeignCurrency = (typeof FOREIGN_CURRENCIES)[number];
export type SupplierCurrency = 'AED' | ForeignCurrency;
export const SUPPLIER_CURRENCIES: readonly SupplierCurrency[] = ['AED', ...FOREIGN_CURRENCIES];

export const isForeignCurrency = (currency: string | undefined): currency is ForeignCurrency =>
  (FOREIGN_CURRENCIES as readonly string[]).includes(currency ?? '');

/** AED per 1 unit of a foreign currency from `effectiveDate` (a business day) until a newer rate. Never edited. */
export interface ExchangeRate {
  id: string;
  currency: ForeignCurrency;
  rate: number;
  effectiveDate: string;
  source?: string;
  createdBy: string;
  createdAt?: string;
}

export interface ExchangeRateInput {
  currency: ForeignCurrency;
  rate: number;
  effectiveDate: string;
  source?: string;
}

/** A foreign bill: its amount and what is paid in its own currency, and the rate it was booked at. */
export interface BillFx {
  currency: ForeignCurrency;
  rate: number;
  amount: number;
  paid: number;
}

/** A foreign payment: the amount in the bill's currency, the rate of its day, and the AED of the bill it cleared. */
export interface PaymentFx {
  currency: ForeignCurrency;
  rate: number;
  amount: number;
  /** Set when executed: the bill's AED (at the booked rate) this payment settled. */
  cleared?: number;
}
