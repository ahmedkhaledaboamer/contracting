import type { AppSettings } from '../types/settings';

type Hours = AppSettings['businessHours'];

/**
 * ROL-05: clocks that count working hours only (SLA due times, escalations), in the company's time zone, Asia/Dubai
 * (UTC+4 all year: the UAE has no daylight saving), whatever the browser's. Working hours and days come from
 * Settings › Service, where a weekday may keep hours of its own (`days`); public holidays are skipped like a weekend.
 * The backend keeps the same rules (Core/Support/BusinessTime.php).
 */
const DUBAI_OFFSET = 4 * 3_600_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** A time read on Dubai's clock: the UTC fields of the shifted date are Dubai's. */
const dubai = (time: number) => new Date(time + DUBAI_OFFSET);
/** Midnight in Dubai of the day a time falls on, as a real timestamp. */
const dubaiMidnight = (time: number) => Math.floor((time + DUBAI_OFFSET) / DAY) * DAY - DUBAI_OFFSET;
const dayKey = (time: number) => dubai(time).toISOString().slice(0, 10);

/** The opening and closing hour on the Dubai day of a time, or undefined when it is not a working day. */
export function hoursOn(time: number, config: Hours, holidays: readonly string[] = []): [number, number] | undefined {
  const weekday = dubai(time).getUTCDay();
  if (!config.weekdays.includes(weekday) || holidays.includes(dayKey(time))) return undefined;
  const own = config.days?.[weekday];
  return own ? [own.start, own.end] : [config.start, config.end];
}

/** A working day (Dubai calendar): one of the working weekdays (UAE: Monday to Friday) and not a public holiday. */
export const isWorkingDay = (date: Date, config: Hours, holidays: readonly string[] = []) =>
  hoursOn(date.getTime(), config, holidays) !== undefined;

/**
 * The time `hours` working hours after `start`, skipping nights, non-working days and the public `holidays`
 * (YYYY-MM-DD): 16:30 with 2 hours is 09:30 the next working day.
 */
export function addBusinessHours(
  start: string | Date,
  hours: number,
  config: Hours,
  holidays: readonly string[] = []
): string {
  // Whole minutes, as the backend: seconds are dropped from the start.
  let cursor = Math.floor(new Date(start).getTime() / 60_000) * 60_000;
  let minutes = Math.round(Math.max(0, hours) * 60);
  // A year of closed days at most, so a settings mistake (no working days) cannot loop forever.
  let guard = 0;
  while (minutes > 0 && guard < 400) {
    const midnight = dubaiMidnight(cursor);
    const open = hoursOn(cursor, config, holidays);
    const minute = Math.round((cursor - midnight) / 60_000);
    if (!open || minute >= open[1] * 60) {
      cursor = midnight + DAY;
      guard += 1;
      continue;
    }
    if (minute < open[0] * 60) {
      cursor = midnight + open[0] * HOUR;
      continue;
    }
    const take = Math.min(minutes, open[1] * 60 - minute);
    cursor += take * 60_000;
    minutes -= take;
  }
  return new Date(cursor).toISOString();
}

/** Working hours between two times, counted as `addBusinessHours` does. Zero when `end` is not after `start`. */
export function businessHoursBetween(
  start: string | number | Date,
  end: string | number | Date,
  config: Hours,
  holidays: readonly string[] = []
): number {
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  if (!(to > from)) return 0;
  let total = 0;
  for (let day = dubaiMidnight(from), guard = 0; day < to && guard < 3660; day += DAY, guard += 1) {
    const open = hoursOn(day, config, holidays);
    if (!open) continue;
    const a = Math.max(from, day + open[0] * HOUR);
    const b = Math.min(to, day + open[1] * HOUR);
    if (b > a) total += b - a;
  }
  return total / HOUR;
}
