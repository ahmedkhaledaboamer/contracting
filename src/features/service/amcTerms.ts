import { addDays, addMonths, differenceInCalendarDays } from 'date-fns';
import type { AmcContract, AmcStatus, AmcTerm, AmcTermStatus } from '../../types/backoffice';

/** Reminder threshold in days before expiry (30, 15 or 7 by default); 0 is the expiry alert itself. */
export type ExpiryThreshold = number;

/** Expired cover is still reported for this many days, so old records do not flood the inbox. */
const EXPIRED_GRACE_DAYS = 30;

const pad = (n: number) => String(n).padStart(2, '0');

const toDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Local calendar day (YYYY-MM-DD) of an ISO timestamp; a day string is returned as it is. */
export const dayOf = (iso: string) => (iso.length === 10 ? iso : toDay(new Date(iso)));

/** Today's local calendar day. */
export const localToday = () => toDay(new Date());

/** Local date for a calendar day, so date-fns month math never shifts with the time zone. */
function toDate(day: string): Date {
  const [y, m, d] = dayOf(day).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const addDaysTo = (day: string, days: number) => toDay(addDays(toDate(day), days));

/** Last covered day of a term: start + months (calendar months) − 1 day. */
export const termEnd = (start: string, months: number) => toDay(addDays(addMonths(toDate(start), months), -1));

/** Day a term of the given length must start on to end on `end`. */
export const termStartFor = (end: string, months: number) => toDay(addMonths(toDate(addDaysTo(end, 1)), -months));

/** Whole days from `today` to the last covered day; 0 on the last day, negative once expired. */
export const remainingDays = (end: string, today: string) => differenceInCalendarDays(toDate(end), toDate(today));

/** Whole calendar months between two days, for showing a custom term. */
export const monthsBetween = (start: string, end: string) =>
  Math.max(0, Math.round(differenceInCalendarDays(toDate(addDaysTo(end, 1)), toDate(start)) / 30.44));

/** The proposal's reminder thresholds, in days before expiry (largest first). */
const DEFAULT_EXPIRY_STAGES: readonly number[] = [30, 15, 7];

/**
 * The tightest reminder threshold reached, or undefined when it is too early or long expired. `stages` are the days
 * before expiry set in Settings › Automation (30, 15 and 7 by default).
 */
export function expiryThresholdOf(
  days: number,
  stages: readonly number[] = DEFAULT_EXPIRY_STAGES
): ExpiryThreshold | undefined {
  const ascending = [...stages].sort((a, b) => a - b);
  if (days > (ascending[ascending.length - 1] ?? 0) || days < -EXPIRED_GRACE_DAYS) return undefined;
  if (days <= 0) return 0;
  return ascending.find((stage) => days <= stage);
}

export interface TermChoice {
  /** Calendar months; ignored when `endDate` is given. */
  termMonths?: number;
  /** Custom last covered day. */
  endDate?: string;
}

/** Start and end of a term chosen as months or as a custom end date. */
export function resolveTerm(start: string, { termMonths, endDate }: TermChoice) {
  const startDay = dayOf(start);
  if (endDate) {
    const end = dayOf(endDate);
    if (end < startDay) throw new Error('svc.rules.amcEndBeforeStart');
    return { startDate: startDay, endDate: end, months: undefined };
  }
  const months = termMonths ?? 12;
  if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error('svc.rules.amcTerm');
  return { startDate: startDay, endDate: termEnd(startDay, months), months };
}

/**
 * First day of a renewal term: the day after the current end, or the renewal day itself when the contract has
 * lapsed (cover never runs backwards over the gap).
 */
export function renewalStart(currentEnd: string, today: string) {
  const next = addDaysTo(currentEnd, 1);
  return dayOf(today) > next ? dayOf(today) : next;
}

export const currentTerm = (amc: Pick<AmcContract, 'terms'>) => amc.terms[amc.terms.length - 1];

/** The term covering `day`, if any. */
export const termOn = (amc: { terms: Pick<AmcTerm, 'startDate' | 'endDate'>[] }, day: string) =>
  amc.terms.find((term) => term.startDate <= dayOf(day) && dayOf(day) <= term.endDate);

function liveStatus(end: string, today: string): AmcStatus {
  const days = remainingDays(end, today);
  if (days < 0) return 'expired';
  return days <= 30 ? 'expiring' : 'active';
}

/**
 * Contract status: cancelled once cancelled early, renewed while a booked next term has not started yet, otherwise
 * from the latest term.
 */
export function amcStatusOf(
  amc: Pick<AmcContract, 'terms'> & Pick<Partial<AmcContract>, 'cancellation'>,
  today: string
): AmcStatus {
  if (amc.cancellation) return 'cancelled';
  const term = currentTerm(amc);
  if (amc.terms.length > 1 && term.startDate > dayOf(today)) return 'renewed';
  return liveStatus(term.endDate, today);
}

export function termStatusOf(amc: Pick<AmcContract, 'terms'>, term: AmcTerm, today: string): AmcTermStatus {
  if (term !== currentTerm(amc)) return 'renewed';
  if (term.startDate > dayOf(today)) return 'upcoming';
  return liveStatus(term.endDate, today);
}
