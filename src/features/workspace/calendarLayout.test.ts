import { describe, expect, it } from 'vitest';
import { layoutTimedEvents } from './calendarLayout';

const at = (hour: number, minute = 0) => new Date(2026, 10, 14, hour, minute);
const event = (id: string, start: number, end: number) => ({ id, start: at(start), end: at(end) });

describe('layoutTimedEvents', () => {
  it('keeps non-overlapping events in one full-width column', () => {
    const rows = layoutTimedEvents([event('a', 9, 10), event('b', 10, 11)]);
    expect(rows.map((row) => [row.column, row.columnCount])).toEqual([
      [0, 1],
      [0, 1]
    ]);
  });

  it('places overlapping events side by side', () => {
    const rows = layoutTimedEvents([event('a', 9, 11), event('b', 9, 10), event('c', 10, 11)]);
    expect(rows.map((row) => [row.id, row.column, row.columnCount])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 1, 2]
    ]);
  });

  it('starts a new cluster after all overlaps end', () => {
    const rows = layoutTimedEvents([event('a', 8, 10), event('b', 9, 11), event('c', 12, 13)]);
    expect(rows.map((row) => row.columnCount)).toEqual([2, 2, 1]);
  });

  it('calculates vertical positions in minutes', () => {
    const [row] = layoutTimedEvents([{ id: 'a', start: at(9, 30), end: at(10, 15) }]);
    expect(row).toMatchObject({ startMinute: 570, durationMinutes: 45 });
  });
});
