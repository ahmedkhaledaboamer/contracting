import { businessDay } from '../../utils/periods';

/**
 * Calendar arithmetic on business days (YYYY-MM-DD). Certificate periods and guarantee or licence expiries are
 * days, not instants, so they are compared as days and never move with the device's time zone.
 */
const DAY = 86_400_000;

const utc = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** A real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return new Date(utc(value)).toISOString().slice(0, 10) === value;
}

/** Whole days from one day to another: 1 from today to tomorrow, negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((utc(to) - utc(from)) / DAY);

export const addDays = (day: string, days: number): string =>
  new Date(utc(day) + days * DAY).toISOString().slice(0, 10);

/** The first day of the month `months` months after the day's own (before it when negative). */
export const monthStart = (day: string, months = 0): string =>
  new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + months, 1)).toISOString().slice(0, 10);

/** The last day of that month. */
export const monthEnd = (day: string, months = 0): string => addDays(monthStart(day, months + 1), -1);

/** The business day of an instant (a project's start, say); a day is returned as it is. */
export const dayOf = (value: string): string => (isDay(value) ? value : businessDay(new Date(value).getTime()));

/** Today in the business time zone (Dubai), whatever the device's. */
export const businessToday = (): string => businessDay(Date.now());
