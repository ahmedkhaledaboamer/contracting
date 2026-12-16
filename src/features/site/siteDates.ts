/**
 * Calendar-day arithmetic for the site records. A site day is written YYYY-MM-DD and read as a date, never as an
 * instant, so the result is the same whatever time zone the device (or a test machine) runs in. "Today" is the
 * business day in Dubai (`businessDay` in utils/periods.ts), passed in by the caller.
 */
const DAY_MS = 86_400_000;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;

const msOf = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whether the value is a real calendar day written YYYY-MM-DD (2026-02-30 is not). */
export function isDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_FORMAT.test(value)) return false;
  const ms = msOf(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** Whole days from `from` to `to`: negative when `to` comes first. */
export const daysBetween = (from: string, to: string): number => Math.round((msOf(to) - msOf(from)) / DAY_MS);

/** The day `n` days after `day` (before it when `n` is negative). */
export const addDays = (day: string, n: number): string => new Date(msOf(day) + n * DAY_MS).toISOString().slice(0, 10);

/** The month of a day, YYYY-MM. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** Whether the value is an instant (an ISO timestamp the browser can read). */
export const isInstant = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));

/** The instant of a Dubai wall-clock time on a day (`HH:MM`): the UAE keeps UTC+4 all year. */
export const dubaiInstant = (day: string, time: string): string => new Date(`${day}T${time}:00+04:00`).toISOString();

/** The Dubai wall-clock time (`HH:MM`) of an instant, in ms. */
export const dubaiClock = (ms: number): string => new Date(ms + 4 * 3_600_000).toISOString().slice(11, 16);

/** A wall-clock time written `HH:MM` (24-hour). */
export const isClock = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
