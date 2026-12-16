import { describe, expect, it } from 'vitest';
import { findOpenRecord } from './useOpenRecord';

interface Row {
  id: string;
  code: string;
  version: number;
}

const rows: Row[] = [
  { id: 'qt-9', code: 'QT-1', version: 2 },
  { id: 'qt-1', code: 'QT-1', version: 1 },
  { id: 'qt-2', code: 'QT-2', version: 1 }
];
const id = (r: Row) => r.id;
const keys = (r: Row) => [r.code];

describe('findOpenRecord', () => {
  it('finds the record by id first', () => {
    expect(findOpenRecord(rows, 'qt-1', id, keys)?.id).toBe('qt-1');
  });

  it('falls back to the other keys, taking the first match (the page sorts newest first)', () => {
    expect(findOpenRecord(rows, 'QT-1', id, keys)?.id).toBe('qt-9');
  });

  it('matches nothing without keys, without a value, or while the data loads', () => {
    expect(findOpenRecord(rows, 'QT-2', id)).toBeNull();
    expect(findOpenRecord(rows, null, id, keys)).toBeNull();
    expect(findOpenRecord(undefined, 'qt-1', id, keys)).toBeNull();
  });

  it('returns null for an unknown record, so the page can say it no longer exists', () => {
    expect(findOpenRecord(rows, 'qt-404', id, keys)).toBeNull();
  });
});
