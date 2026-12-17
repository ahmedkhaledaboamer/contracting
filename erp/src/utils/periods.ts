export type RangeId = 'month' | '30d' | 'quarter' | 'ytd' | '12m' | 'lastFy';

/**
 * DASH-01: the month the financial year starts (1 = January). `ytd` is the financial year to date and `lastFy` the
 * last full financial year. The API reads the same value from config('insights.fiscal_year_start_month').
 */
export const FISCAL_YEAR_START_MONTH = 1;

/**
 * DASH-09 / TC-04: every period starts at midnight in the business time zone, the one each export states. The UAE
 * keeps UTC+4 all year (no daylight saving), so calendar fields are read from the instant moved by four hours. The
 * API computes the same periods (config('app.business_timezone')).
 */
export const BUSINESS_TIME_ZONE = 'Asia/Dubai';
const BUSINESS_OFFSET_MS = 4 * 3_600_000;

/** The instant moved to business time: read it with the getUTC… methods. */
const business = (ms: number) => new Date(ms + BUSINESS_OFFSET_MS);
/** Midnight in business time of a calendar day (months and days may overflow, as with Date.UTC). */
export const businessMidnight = (year: number, month: number, day = 1): number =>
  Date.UTC(year, month, day) - BUSINESS_OFFSET_MS;
/** The calendar day (YYYY-MM-DD) of an instant in business time. */
export const businessDay = (ms: number): string => business(ms).toISOString().slice(0, 10);

/** Start of the financial year that contains `now`, moved back `yearsBack` years. */
export function fiscalYearStart(now: Date, yearsBack = 0, startMonth = FISCAL_YEAR_START_MONTH): number {
  const m = startMonth - 1;
  const b = business(now.getTime());
  const year = b.getUTCMonth() >= m ? b.getUTCFullYear() : b.getUTCFullYear() - 1;
  return businessMidnight(year - yearsBack, m, 1);
}

/** A time window in ms. `start` is included and `end` is not. */
export interface Period {
  start: number;
  end: number;
}

export interface PeriodPair {
  current: Period;
  previous: Period;
}

const DAY = 86_400_000;

function monthStart(now: Date, monthsBack: number): number {
  const b = business(now.getTime());
  return businessMidnight(b.getUTCFullYear(), b.getUTCMonth() - monthsBack, 1);
}

/** The same day and time in an earlier month, moved to that month's last day when it is shorter. */
function sameDayMonthsBack(now: Date, monthsBack: number): number {
  const b = business(now.getTime());
  const year = b.getUTCFullYear();
  const month = b.getUTCMonth() - monthsBack;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const timeOfDay = b.getTime() - Date.UTC(year, b.getUTCMonth(), b.getUTCDate());
  return businessMidnight(year, month, Math.min(b.getUTCDate(), lastDay)) + timeOfDay;
}

/** The current window for a range and the matching window before it. Every period comparison goes through here. */
export function periodsFor(range: RangeId, nowMs: number = Date.now()): PeriodPair {
  const now = new Date(nowMs);
  const end = nowMs + 1;
  switch (range) {
    case 'month':
      return {
        current: { start: monthStart(now, 0), end },
        previous: { start: monthStart(now, 1), end: sameDayMonthsBack(now, 1) + 1 }
      };
    case '30d':
      return {
        current: { start: nowMs - 30 * DAY, end },
        previous: { start: nowMs - 60 * DAY, end: nowMs - 30 * DAY }
      };
    case 'quarter':
      return {
        current: { start: monthStart(now, 2), end },
        previous: { start: monthStart(now, 5), end: monthStart(now, 2) }
      };
    case 'ytd': {
      return {
        current: { start: fiscalYearStart(now), end },
        previous: { start: fiscalYearStart(now, 1), end: sameDayMonthsBack(now, 12) + 1 }
      };
    }
    case 'lastFy':
      return {
        current: { start: fiscalYearStart(now, 1), end: fiscalYearStart(now) },
        previous: { start: fiscalYearStart(now, 2), end: fiscalYearStart(now, 1) }
      };
    case '12m':
      return {
        current: { start: monthStart(now, 11), end },
        previous: { start: monthStart(now, 23), end: monthStart(now, 11) }
      };
  }
}

export function inPeriod(iso: string, period: Period): boolean {
  const time = new Date(iso).getTime();
  return time >= period.start && time < period.end;
}

/** Length of a period in average months, used to scale monthly figures such as payroll. */
export function monthsIn(period: Period): number {
  return (period.end - period.start) / (30.4375 * DAY);
}
