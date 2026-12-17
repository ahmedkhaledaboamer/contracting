import { describe, expect, it } from 'vitest';
import { addBusinessHours, businessHoursBetween } from './businessTime';

// Monday to Friday, 08:00–17:00, in local time like the app.
const hours = { start: 8, end: 17, weekdays: [1, 2, 3, 4, 5] };

describe('addBusinessHours', () => {
  it('moves the clock forward when started in the last minute of the day', () => {
    // Wednesday 18 Nov 2026, 16:59:30: one minute today, the rest from 08:00 the next morning.
    const due = addBusinessHours(new Date(2026, 10, 18, 16, 59, 30), 4, hours);
    expect(new Date(due).getTime()).toBe(new Date(2026, 10, 19, 11, 59).getTime());
  });

  it('adds hours inside one working day', () => {
    const due = addBusinessHours(new Date(2026, 10, 18, 9, 15), 4, hours);
    expect(new Date(due).getTime()).toBe(new Date(2026, 10, 18, 13, 15).getTime());
  });
});

// ROL-05: Dubai wall-clock times, whatever the browser's time zone.
const dxb = (local: string) => `${local}:00+04:00`;
const due = (local: string, h: number, config = hours, holidays: string[] = []) =>
  new Date(addBusinessHours(dxb(local), h, config, holidays)).getTime();

describe('ROL-05 working-hour clocks (Asia/Dubai)', () => {
  it('16:30 with 2 hours is due 09:30 the next working day', () => {
    expect(due('2027-01-12T16:30', 2)).toBe(Date.parse(dxb('2027-01-13T09:30')));
  });

  it('skips the weekend after a Friday, and nights', () => {
    expect(due('2027-01-15T16:00', 2)).toBe(Date.parse(dxb('2027-01-18T09:00')));
    expect(due('2027-01-16T11:00', 2)).toBe(Date.parse(dxb('2027-01-18T10:00')));
    expect(due('2027-01-12T03:00', 2)).toBe(Date.parse(dxb('2027-01-12T10:00')));
  });

  it('skips a public holiday like a weekend', () => {
    expect(due('2027-01-12T16:30', 2, hours, ['2027-01-13'])).toBe(Date.parse(dxb('2027-01-14T09:30')));
    expect(businessHoursBetween(dxb('2027-01-12T16:30'), dxb('2027-01-14T09:30'), hours, ['2027-01-13'])).toBe(2);
  });

  it('uses a weekday with hours of its own', () => {
    const shortFriday = { ...hours, days: { 5: { start: 8, end: 13 } } };
    expect(due('2027-01-15T12:00', 2, shortFriday)).toBe(Date.parse(dxb('2027-01-18T09:00')));
    expect(businessHoursBetween(dxb('2027-01-15T08:00'), dxb('2027-01-15T17:00'), shortFriday)).toBe(5);
  });
});
