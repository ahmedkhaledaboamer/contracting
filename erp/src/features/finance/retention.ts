import { businessDay } from '../../utils/periods';

/**
 * UAE-07: financial and tax records (invoices, bills, payments, petty cash, payroll runs, posted journal entries,
 * fixed assets, exchange rates and the audit trails) are kept for the statutory period. A record is kept until the
 * end of the calendar year of its date plus `retentionYears` (Settings › Finance & tax): 7 by default, the
 * Corporate Tax period, and never below the 5 years of VAT records. Confirm the period with the tax advisor.
 *
 * The backend enforces it in the database: deleting a record inside its period is refused
 * (`finance.records.retained`), whatever path tries. A draft journal entry is not a record yet.
 */
export const RETENTION_DEFAULT_YEARS = 7;
export const RETENTION_MIN_YEARS = 5;
export const RETENTION_MAX_YEARS = 25;

const dayOf = (day: string | number | Date): string =>
  typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : businessDay(new Date(day).getTime());

/** The last day a record dated `day` is kept (YYYY-MM-DD, business time zone). */
export function retainedUntil(day: string | number | Date, years: number): string {
  return `${Number(dayOf(day).slice(0, 4)) + years}-12-31`;
}

/** Whether a record dated `day` is still inside its retention period on `today`. */
export function isRetained(day: string | number | Date, years: number, today: string): boolean {
  return today <= retainedUntil(day, years);
}

export function retentionError(years: number): string | null {
  return Number.isInteger(years) && years >= RETENTION_MIN_YEARS && years <= RETENTION_MAX_YEARS
    ? null
    : 'settings.finance.err.retention';
}
