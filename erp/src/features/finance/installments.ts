import type { Invoice, InvoiceKind } from '../../types/backoffice';
import type { PaymentMilestone } from '../../types/records';
import { priceTotals, round2, splitByPercent } from '../../utils/money';

/**
 * What each installment of a project still has to bill (FIN-03, FIN-11; the backend's Finance/Support/Installments).
 *
 * - Every installment has a fixed id ("term-1", "term-2"… by position unless it carries its own), kept on the invoice
 *   raised for it. The number of installments is not limited.
 * - An approved increase is an installment of its own with a fixed amount, so issued invoices and the original
 *   schedule stay as they are (120,000 billed 48/48/24, then +10,000: 130,000 in total).
 * - An installment may be billed in several invoices (an amount, a percentage or items): those that leave something on
 *   it are marked partial, and it stays open for the rest.
 * - Any other change of the contract value (a reduction, or a new schedule) is spread over the installments not billed
 *   yet, so billed + unbilled always adds up to the revised contract.
 */
type BilledInvoice = Pick<Invoice, 'termId' | 'kind' | 'status' | 'net' | 'creditNotes' | 'partial'>;
type Terms = readonly PaymentMilestone[];

/** Seeded and older invoices only say which kind they are. */
const legacyTerm: Partial<Record<InvoiceKind, string>> = { advance: 'term-1', progress: 'term-2', final: 'term-3' };

const isDead = (i: BilledInvoice) => i.status === 'rejected' || i.status === 'void';

export const termIdOf = (term: PaymentMilestone, index: number) => term.id ?? `term-${index + 1}`;

export const billedTerm = (invoice: BilledInvoice) => invoice.termId ?? legacyTerm[invoice.kind];

const billedTerms = (invoices: readonly BilledInvoice[]) => invoices.filter((i) => !isDead(i)).map(billedTerm);

/** The first installment is the advance, the last of the schedule the final one; the rest are progress. */
export function termKind(terms: Terms, index: number): InvoiceKind {
  if (terms[index]?.amount !== undefined) return 'progress';
  const schedule = terms.map((_, i) => i).filter((i) => terms[i].amount === undefined);
  if (index === schedule[0]) return 'advance';
  return index === schedule[schedule.length - 1] ? 'final' : 'progress';
}

/**
 * One installment of a value: its net and VAT are split with the same rounding as the quotation, so the
 * installments of a schedule always add up to the contract total (the last one takes the rounding).
 */
export function termShare(value: number, terms: readonly { percent: number }[], index: number, vatRate: number) {
  const percents = terms.map((t) => t.percent);
  const net = splitByPercent(value, percents)[index];
  const gross = splitByPercent(priceTotals(value, 0, vatRate).total, percents)[index];
  return { net, vat: round2(gross - net) };
}

/** What the invoice billed before any credit note took effect. */
export const originalNet = (i: BilledInvoice) =>
  i.net +
  (i.creditNotes ?? []).filter((c) => (c.status ?? 'approved') === 'approved').reduce((sum, c) => sum + c.net, 0);

/** Net and VAT of every installment not billed yet that has something left to bill, by position. */
export function openInstallments(
  value: number,
  terms: Terms,
  projectInvoices: readonly BilledInvoice[],
  vatRate: number
): Map<number, { net: number; vat: number }> {
  const live = projectInvoices.filter((i) => !isDead(i) && i.kind !== 'amc' && i.kind !== 'service');
  const billed = billedTerms(live.filter((i) => !i.partial));
  /** What is left of an installment once its invoices are taken off. */
  const rest = (i: number, share: { net: number; vat: number }) => {
    const part = live
      .filter((x) => billedTerm(x) === termIdOf(terms[i], i))
      .reduce((sum, x) => sum + originalNet(x), 0);
    if (Math.abs(part) < 0.005) return share;
    const net = round2(share.net - part);
    return { net, vat: round2((net * vatRate) / 100) };
  };
  const isBilled = (i: number) => billed.includes(termIdOf(terms[i], i));
  const all = terms.map((_, i) => i);
  const fixed = all.filter((i) => terms[i].amount !== undefined);
  const schedule = all.filter((i) => terms[i].amount === undefined);
  const shares = new Map<number, { net: number; vat: number }>();

  fixed.forEach((i) => {
    const net = terms[i].amount ?? 0;
    shares.set(i, { net, vat: round2((net * vatRate) / 100) });
  });
  const base = value - fixed.reduce((sum, i) => sum + (terms[i].amount ?? 0), 0);
  const percents = schedule.map((i) => terms[i]);
  schedule.forEach((i, k) => shares.set(i, termShare(base, percents, k, vatRate)));

  // What the billed installments actually took (before credit notes) against their share of today's value.
  const fixedIds = fixed.map((i) => termIdOf(terms[i], i));
  const open = schedule.filter((i) => !isBilled(i));
  const apart = [...fixedIds, ...open.map((i) => termIdOf(terms[i], i))];
  const taken = live.filter((i) => !apart.includes(billedTerm(i) ?? '')).reduce((sum, i) => sum + originalNet(i), 0);
  const expected = schedule.filter(isBilled).reduce((sum, i) => sum + shares.get(i)!.net, 0);
  const gap = round2(expected - taken);
  if (Math.abs(gap) >= 0.01) {
    const weight = open.reduce((sum, i) => sum + terms[i].percent, 0);
    let left = gap;
    open.forEach((i, k) => {
      const part = k === open.length - 1 ? left : round2((gap * terms[i].percent) / weight);
      left = round2(left - part);
      const net = round2(shares.get(i)!.net + part);
      shares.set(i, { net, vat: round2((net * vatRate) / 100) });
    });
  }
  // Less what partial invoices took; one that took more than its (reduced) share takes the rest from the others.
  [...fixed, ...open].filter((i) => !isBilled(i)).forEach((i) => shares.set(i, rest(i, shares.get(i)!)));
  let over = open.reduce((sum, i) => sum + Math.min(shares.get(i)!.net, 0), 0);
  open.forEach((i) => {
    const take = Math.min(Math.max(shares.get(i)!.net, 0), -over);
    if (take <= 0) return;
    over += take;
    const net = round2(shares.get(i)!.net - take);
    shares.set(i, { net, vat: round2((net * vatRate) / 100) });
  });
  return new Map([...shares].filter(([i, s]) => !isBilled(i) && s.net > 0.004).sort(([a], [b]) => a - b));
}

/**
 * A new payment schedule on a project: its rows take the ids of the rows they replace. It covers the whole contract,
 * approved increases included; an increase already billed stays as it was. Null when it would drop an installment
 * that is already billed.
 */
export function replaceSchedule(
  terms: Terms,
  schedule: Terms,
  projectInvoices: readonly BilledInvoice[]
): PaymentMilestone[] | null {
  const billed = billedTerms(projectInvoices).filter((id) => id !== undefined);
  const rows: PaymentMilestone[] = [
    ...schedule.map((row, i) => ({ ...row, id: `term-${i + 1}` })),
    ...terms
      .map((t, i) => ({ ...t, id: termIdOf(t, i) }))
      .filter((t) => t.amount !== undefined && billed.includes(t.id))
  ];
  return billed.every((id) => rows.some((r) => r.id === id)) ? rows : null;
}

/** FIN-03: the quantity of each BOQ line of a project that no invoice has billed yet. */
export function boqLeft(
  project: { id: string; boqItems: readonly { id: string; qty: number }[] },
  all: readonly Pick<Invoice, 'projectId' | 'status' | 'lines'>[]
): Map<string, number> {
  const billed = all
    .filter((i) => i.projectId === project.id && i.status !== 'rejected' && i.status !== 'void')
    .flatMap((i) => i.lines ?? []);
  return new Map(
    project.boqItems.map((b) => [
      b.id,
      b.qty - billed.filter((l) => l.boqItemId === b.id).reduce((sum, l) => sum + l.qty, 0)
    ])
  );
}
