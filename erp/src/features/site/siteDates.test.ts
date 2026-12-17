import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, dubaiClock, dubaiInstant, isClock, isDay, isInstant, monthOf } from './siteDates';

describe('site calendar days', () => {
  it('accepts only real days written YYYY-MM-DD', () => {
    expect(['2026-12-15', '2028-02-29'].map(isDay)).toEqual([true, true]);
    expect(
      ['2026-02-30', '2026-13-01', '15/12/2026', '2026-12-15T08:00:00Z', '', undefined, 20261215].map(isDay)
    ).toEqual([false, false, false, false, false, false, false]);
  });

  it('counts whole days across months, years and the leap day, whatever the time zone', () => {
    expect(daysBetween('2026-12-15', '2027-01-14')).toBe(30);
    expect(daysBetween('2026-12-15', '2026-12-12')).toBe(-3);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(monthOf('2026-12-15')).toBe('2026-12');
  });

  it('reads a Dubai wall-clock time as the instant four hours earlier in UTC', () => {
    expect(dubaiInstant('2026-12-15', '07:30')).toBe('2026-12-15T03:30:00.000Z');
    expect(dubaiInstant('2026-12-15', '02:00')).toBe('2026-12-14T22:00:00.000Z');
    expect(isInstant('2026-12-15T03:30:00.000Z')).toBe(true);
    expect(isInstant('2026-12-15')).toBe(false);
    expect(dubaiClock(Date.parse('2026-12-14T22:05:00Z'))).toBe('02:05');
    expect(['07:30', '23:59', '00:00', '24:00', '7:30', '12:60'].map(isClock)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false
    ]);
  });
});
