import type { RowData } from '@tanstack/react-table';
import type { ColumnDef } from '../../../lib/table';
import { useFormat } from '../../../lib/format';

export interface BooksFilter {
  from: string;
  to: string;
  projectId: string;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Common reporting ranges, ending today. */
export function presetRange(preset: 'month' | 'quarter' | 'year' | 'lastYear'): { from: string; to: string } {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (preset === 'month') return { from: iso(new Date(Date.UTC(y, m, 1))), to: iso(now) };
  if (preset === 'quarter') return { from: iso(new Date(Date.UTC(y, m - (m % 3), 1))), to: iso(now) };
  if (preset === 'lastYear') return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  return { from: `${y}-01-01`, to: iso(now) };
}

export const defaultFilter = (): BooksFilter => ({ ...presetRange('year'), projectId: '' });

/** Money in AED with two decimals, as accountants read it. */
export function useAed() {
  const f = useFormat();
  return (n: number) => f.money(n);
}

/** A right-aligned AED amount column; blank when zero if `blankZero`. Exports the plain number. */
export function useAedColumn() {
  const aed = useAed();
  return <T extends RowData>(id: string, header: string, get: (r: T) => number, blankZero = false): ColumnDef<T> => ({
    id,
    accessorFn: get,
    header,
    meta: { label: header, align: 'end', exportValue: (r: T) => get(r) },
    cell: ({ getValue }) => {
      const v = getValue<number>();
      return <span className="tabular-nums">{blankZero && !v ? '' : aed(v)}</span>;
    }
  });
}
