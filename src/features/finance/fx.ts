import { businessDay } from '../../utils/periods';
import { isForeignCurrency, type BillFx, type ExchangeRate, type ExchangeRateInput } from '../../types/fx';

/**
 * NFR-02: AED is the base currency. A foreign supplier invoices in its own currency; its bills keep that amount
 * beside the AED amount every report reads, at the rate of the bill's date. A payment is converted at the rate of
 * the day it leaves the bank, and the difference to the booked AED is a realised exchange gain or loss.
 * The API keeps the same rules (app/Modules/Finance/Services/ExchangeRateService.php).
 */
export {
  FOREIGN_CURRENCIES,
  SUPPLIER_CURRENCIES,
  isForeignCurrency,
  type BillFx,
  type ExchangeRate,
  type ExchangeRateInput,
  type ForeignCurrency,
  type PaymentFx,
  type SupplierCurrency
} from '../../types/fx';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const toAed = (amount: number, rate: number) => round2(amount * rate);

/** The rate of a day (the newest effective on or before it, in the business time zone), or undefined. */
export function rateOn(
  rates: readonly ExchangeRate[],
  currency: string,
  day: string | number | Date = Date.now()
): number | undefined {
  if (currency === 'AED') return 1;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(day)) ? String(day) : businessDay(new Date(day).getTime());
  return rates
    .filter((r) => r.currency === currency && r.effectiveDate <= date)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0]?.rate;
}

/** The rate of a day, or the refusal the API gives when none is recorded. */
export function requireRate(rates: readonly ExchangeRate[], currency: string, day?: string | number | Date): number {
  const rate = rateOn(rates, currency, day);
  if (rate === undefined) throw new Error('finance.fx.noRate');
  return rate;
}

/** Refusal keys for a new rate, or none. */
export function rateProblems(input: ExchangeRateInput, rates: readonly ExchangeRate[], today: string): string[] {
  const problems: string[] = [];
  if (!isForeignCurrency(input.currency)) problems.push('validation.invalid');
  if (!(input.rate > 0) || input.rate > 10_000) problems.push('finance.fx.invalidRate');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveDate)) problems.push('validation.date');
  else if (input.effectiveDate > today) problems.push('finance.fx.futureDate');
  if (rates.some((r) => r.currency === input.currency && r.effectiveDate === input.effectiveDate))
    problems.push('finance.fx.duplicate');
  return problems;
}

/**
 * What a payment of `amount` (in the bill's currency) clears on the bill in AED: at the booked rate, or the whole
 * AED balance when it settles the bill, so a paid bill never keeps a cent of rounding.
 */
export function clearedAed(bill: { amount: number; paid: number; fx: BillFx }, amount: number): number {
  return bill.fx.paid + amount >= bill.fx.amount ? round2(bill.amount - bill.paid) : toAed(amount, bill.fx.rate);
}

/** The realised exchange difference of a payment: positive is a loss (more AED left the bank than was booked). */
export const fxDifference = (paidAed: number, clearedAedAmount: number) => round2(paidAed - clearedAedAmount);
