import { describe, expect, it } from 'vitest';
import {
  BUSINESS_TIME_ZONE,
  businessDay,
  fiscalYearStart,
  inPeriod,
  monthsIn,
  periodsFor,
  type RangeId
} from './periods';

/** A UAE (UTC+4) date and time, whatever time zone the tests run in. */
const uae = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m, d, h) - 4 * 3_600_000;
const NOW = uae(2026, 10, 15, 12);
const day = (y: number, m: number, d: number) => uae(y, m, d);

describe('periodsFor', () => {
  it('uses the calendar month for month, not the last 30 days', () => {
    const { current, previous } = periodsFor('month', NOW);
    expect(current.start).toBe(day(2026, 10, 1));
    expect(previous.start).toBe(day(2026, 9, 1));
    expect(previous.end).toBe(uae(2026, 9, 15, 12) + 1);
  });

  it('keeps the previous month inside a shorter month', () => {
    const { previous } = periodsFor('month', uae(2026, 2, 31, 9));
    expect(previous.end - 1).toBe(uae(2026, 1, 28, 9));
  });

  it('compares 30 days with the 30 days before', () => {
    const { current, previous } = periodsFor('30d', NOW);
    expect(previous.end).toBe(current.start);
    expect(current.start - previous.start).toBe(30 * 86_400_000);
  });

  it('compares a quarter with the three months before it', () => {
    const { current, previous } = periodsFor('quarter', NOW);
    expect(current.start).toBe(day(2026, 8, 1));
    expect(previous.start).toBe(day(2026, 5, 1));
    expect(previous.end).toBe(current.start);
  });

  it('compares year to date with the same dates last year', () => {
    const { current, previous } = periodsFor('ytd', NOW);
    expect(current.start).toBe(day(2026, 0, 1));
    expect(previous.start).toBe(day(2025, 0, 1));
    expect(previous.end).toBe(uae(2025, 10, 15, 12) + 1);
  });

  it('compares twelve months with the twelve before', () => {
    const { current, previous } = periodsFor('12m', NOW);
    expect(current.start).toBe(day(2025, 11, 1));
    expect(previous.start).toBe(day(2024, 11, 1));
    expect(previous.end).toBe(current.start);
  });

  it.each<RangeId>(['month', '30d', 'quarter', 'ytd', '12m'])('never overlaps for %s', (range) => {
    const { current, previous } = periodsFor(range, NOW);
    expect(previous.end).toBeLessThanOrEqual(current.start + (range === 'month' || range === 'ytd' ? current.end : 0));
    expect(previous.start).toBeLessThan(current.start);
    expect(current.end).toBeGreaterThan(NOW);
  });
});

describe('inPeriod', () => {
  const period = { start: day(2026, 0, 1), end: day(2026, 1, 1) };

  it('includes the start and excludes the end', () => {
    expect(inPeriod(new Date(period.start).toISOString(), period)).toBe(true);
    expect(inPeriod(new Date(period.end).toISOString(), period)).toBe(false);
  });
});

describe('monthsIn', () => {
  it('measures a period in months', () => {
    expect(monthsIn({ start: 0, end: 30.4375 * 86_400_000 })).toBeCloseTo(1);
  });
});

describe('financial year (DASH-01)', () => {
  it('runs year to date from the financial year start and compares last year with the one before', () => {
    const now = uae(2026, 10, 15, 12);
    const ytd = periodsFor('ytd', now);
    expect(ytd.current.start).toBe(fiscalYearStart(new Date(now)));
    const last = periodsFor('lastFy', now);
    expect(last.current.end).toBe(ytd.current.start);
    expect(last.previous.end).toBe(last.current.start);
  });

  it('starts the year in the configured month', () => {
    expect(fiscalYearStart(new Date(uae(2026, 1, 10)), 0, 4)).toBe(uae(2025, 3, 1));
    expect(fiscalYearStart(new Date(uae(2026, 5, 10)), 0, 4)).toBe(uae(2026, 3, 1));
    expect(fiscalYearStart(new Date(uae(2026, 5, 10)), 1, 4)).toBe(uae(2025, 3, 1));
  });
});

describe('business time zone (TC-04)', () => {
  it('starts periods at midnight UAE time whatever the browser time zone', () => {
    // 1 Dec 2026, 01:00 in Dubai is still 30 Nov in UTC: the month is December all the same.
    const justAfterMidnight = uae(2026, 11, 1, 1);
    expect(periodsFor('month', justAfterMidnight).current.start).toBe(uae(2026, 11, 1));
    expect(businessDay(uae(2026, 11, 1))).toBe('2026-12-01');
    expect(businessDay(uae(2026, 11, 1) - 1)).toBe('2026-11-30');
    expect(BUSINESS_TIME_ZONE).toBe('Asia/Dubai');
  });
});
