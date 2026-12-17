import { describe, expect, it } from 'vitest';
import { financeError } from '../settings/opsRules';
import { isRetained, retainedUntil, retentionError } from './retention';

describe('record retention (UAE-07)', () => {
  it('keeps a record until the end of its calendar year plus the retention period', () => {
    expect(retainedUntil('2026-01-01', 7)).toBe('2033-12-31');
    expect(retainedUntil('2026-12-31', 7)).toBe('2033-12-31');
    expect(retainedUntil('2026-05-10', 5)).toBe('2031-12-31');
  });

  it('reads a timestamp in the business time zone', () => {
    // 21:00 UTC on 31 December is already 1 January in Dubai.
    expect(retainedUntil('2025-12-31T21:00:00Z', 7)).toBe('2033-12-31');
    expect(retainedUntil('2025-12-31T19:00:00Z', 7)).toBe('2032-12-31');
  });

  it('a record is deletable only after its period ends', () => {
    expect(isRetained('2018-06-01', 7, '2025-12-31')).toBe(true);
    expect(isRetained('2018-06-01', 7, '2026-01-01')).toBe(false);
    expect(isRetained('2026-12-01', 7, '2026-12-09')).toBe(true);
  });

  it('the period is 5 to 25 whole years', () => {
    expect(retentionError(7)).toBeNull();
    expect(retentionError(5)).toBeNull();
    expect(retentionError(4)).toBe('settings.finance.err.retention');
    expect(retentionError(26)).toBe('settings.finance.err.retention');
    expect(retentionError(6.5)).toBe('settings.finance.err.retention');
    expect(financeError({ retentionYears: 3 })).toBe('settings.finance.err.retention');
    expect(financeError({ retentionYears: 10 })).toBeNull();
  });
});
