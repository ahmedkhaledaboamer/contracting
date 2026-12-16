import type { Quotation, QuotationItem, QuotationRevision } from '../../types/records';

/** One line of two versions side by side. A missing side means the line was added or removed. */
export interface ItemChange {
  key: string;
  item: QuotationItem;
  before?: { qty: number; amount: number };
  after?: { qty: number; amount: number };
}

const keyOf = (i: QuotationItem) => [i.system, i.name.en, i.brand, i.model].join('|');

/** SAL-07: what changed in the lines between two versions; lines that stayed the same are left out. */
export function compareItems(before: QuotationItem[] = [], after: QuotationItem[] = []): ItemChange[] {
  const rows = new Map<string, ItemChange>();
  const put = (list: QuotationItem[], side: 'before' | 'after') =>
    list.forEach((item) => {
      const key = keyOf(item);
      const row = rows.get(key) ?? { key, item };
      const was = row[side];
      row[side] = { qty: (was?.qty ?? 0) + item.qty, amount: (was?.amount ?? 0) + item.amount };
      rows.set(key, row);
    });
  put(before, 'before');
  put(after, 'after');
  return [...rows.values()].filter(
    (r) => r.before?.qty !== r.after?.qty || Math.abs((r.before?.amount ?? 0) - (r.after?.amount ?? 0)) > 0.005
  );
}

/** The current quotation in the shape of a kept version, so any two can be compared. */
export const asRevision = (q: Quotation): QuotationRevision => ({ ...q, replacedAt: '' });
