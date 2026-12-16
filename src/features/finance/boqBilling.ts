import type { Invoice } from '../../types/backoffice';
import type { BoqItem, L } from '../../types/domain';
import { round2 } from '../../utils/money';

/**
 * FIN-03-EXT-01: what each BOQ line of a project is worth, what invoices billed of it and what is left (the backend's
 * Finance/Support/BoqBilling).
 *
 * - The contract quantity is the line in the BOQ as signed (the oldest kept revision); an approved change order
 *   (variation) rewrites the BOQ, so the approved quantity is today's line and the change is the difference.
 * - The rate of a line is its selling price (cost plus margin) scaled so all lines add up to the project value: services
 *   and discounts are spread over them, as on the customer's quotation.
 * - Billed counts every invoice line pointing at the BOQ line on invoices not rejected or void; an approved credit note
 *   lowers what its invoice billed in proportion (a full credit note frees the line again).
 */
export interface BoqBillingRow {
  id: string;
  name: L;
  contractQty: number;
  changeQty: number;
  approvedQty: number;
  unitRate: number;
  contractAmount: number;
  billedQty: number;
  billedAmount: number;
  remainingQty: number;
  remainingAmount: number;
}

export interface BoqBillingProject {
  id: string;
  value: number;
  boqItems: readonly BoqItem[];
  /** Newest first: the last one is the BOQ as signed. */
  boqRevisions?: readonly { items: readonly BoqItem[] }[];
}

type BilledInvoice = Pick<Invoice, 'projectId' | 'status' | 'net' | 'creditNotes' | 'lines'>;

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const sell = (i: BoqItem) => i.unitCost * (1 + i.margin / 100);

export function boqBillingStatus(project: BoqBillingProject, all: readonly BilledInvoice[]): BoqBillingRow[] {
  const total = project.boqItems.reduce((s, i) => s + i.qty * sell(i), 0);
  const scale = total > 0 && project.value > 0 ? project.value / total : 1;
  const revisions = project.boqRevisions ?? [];
  const signed = revisions.length ? revisions[revisions.length - 1].items : undefined;

  const billed = new Map<string, { qty: number; amount: number }>();
  for (const inv of all) {
    if (inv.projectId !== project.id || inv.status === 'rejected' || inv.status === 'void') continue;
    const original =
      inv.net +
      (inv.creditNotes ?? []).filter((c) => (c.status ?? 'approved') === 'approved').reduce((s, c) => s + c.net, 0);
    const factor = original > 0 ? inv.net / original : 1;
    for (const l of inv.lines ?? []) {
      if (!l.boqItemId) continue;
      const b = billed.get(l.boqItemId) ?? { qty: 0, amount: 0 };
      billed.set(l.boqItemId, {
        qty: b.qty + l.qty * factor,
        amount: b.amount + l.amount * factor
      });
    }
  }

  return project.boqItems.map((i) => {
    const approvedQty = i.qty;
    const contractQty = signed ? (signed.find((s) => s.id === i.id)?.qty ?? 0) : approvedQty;
    const unitRate = round2(sell(i) * scale);
    const contractAmount = round2(approvedQty * unitRate);
    const b = billed.get(i.id) ?? { qty: 0, amount: 0 };
    const billedQty = round4(b.qty);
    const billedAmount = round2(b.amount);
    return {
      id: i.id,
      name: i.name,
      contractQty,
      changeQty: round4(approvedQty - contractQty),
      approvedQty,
      unitRate,
      contractAmount,
      billedQty,
      billedAmount,
      remainingQty: round4(approvedQty - billedQty),
      remainingAmount: round2(contractAmount - billedAmount)
    };
  });
}

/** The message key when new invoice lines bill a BOQ line past what is left of it (quantity, or amount with rounding). */
export function boqExcess(
  status: readonly BoqBillingRow[],
  lines: readonly { boqItemId?: string; qty: number; amount: number }[]
): string | undefined {
  for (const id of new Set(lines.flatMap((l) => l.boqItemId ?? []))) {
    const row = status.find((r) => r.id === id);
    if (!row) return 'validation.invalid';
    const own = lines.filter((l) => l.boqItemId === id);
    if (own.reduce((s, l) => s + l.qty, 0) - row.remainingQty > 0.0001) return 'finance.inv.overBoq';
    if (own.reduce((s, l) => s + l.amount, 0) - row.remainingAmount > 0.01 + 0.005 * row.approvedQty)
      return 'finance.inv.overBoqAmount';
  }
  return undefined;
}
