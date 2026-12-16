import qrcode from 'qrcode-generator';
import type { Currency, L, SystemId } from '../types/domain';
import {
  isSettled,
  refundedOf,
  vatRateOf,
  type Bill,
  type Invoice,
  type Payment,
  type PayMethod,
  type PettyCash
} from '../types/backoffice';
import { businessDay } from './periods';

export const TARGET_MARGIN = 25;
export const monthKey = (iso: string) => iso.slice(0, 7);

export function monthsBack(count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (count - 1 - i));
    return d.toISOString();
  });
}

/** Invoices that count as revenue and receivables: approved and issued, not a proforma and not voided. */
export const issued = (i: Invoice) => !['proforma', 'pendingApproval', 'rejected', 'void'].includes(i.status);
/** ACC-07: approved write-offs settle the balance they covered, whole or in part (to bad debts, not to revenue). */
export const writtenOff = (i: Pick<Invoice, 'writeOff'>) =>
  (i.writeOff?.earlier ?? []).reduce((s, w) => s + w.amount, 0) +
  (i.writeOff?.status === 'approved' ? i.writeOff.amount : 0);

/** ACC-07: what may still come in on an invoice whose open balance was written off. */
export const recoverable = (i: Invoice, payments: Payment[]) =>
  openBalance(i) > 0.004
    ? 0
    : Math.max(
        0,
        Math.round(
          (writtenOff(i) -
            payments
              .filter((p) => p.invoiceId === i.id && p.recovery && ['pending', 'verified'].includes(p.status))
              .reduce((s, p) => s + p.amount, 0)) *
            100
        ) / 100
      );

/** What the customer still owes: total less verified receipts and an approved write-off. */
export const openBalance = (i: Pick<Invoice, 'total' | 'paid' | 'writeOff'>) =>
  Math.round((i.total - i.paid - writtenOff(i)) * 100) / 100;

/** SAL-02: how much a credit note may take off: the invoice less write-offs and what already waits on it. */
export const creditRoom = (i: Pick<Invoice, 'total' | 'writeOff'>, waiting = 0) =>
  Math.round((i.total - writtenOff(i) - waiting) * 100) / 100;

/** SAL-02: paid past what is owed (after a credit note): the customer's credit, refunded from the receipt. */
export const customerCredit = (i: Pick<Invoice, 'total' | 'paid' | 'writeOff'>) => Math.max(0, -openBalance(i));

/** DASH-07: retention not yet released, up to what is still open (the client holds back this part). */
export const retentionHeld = (i: Pick<Invoice, 'total' | 'paid' | 'retention' | 'writeOff'>) =>
  i.retention && !i.retention.releasedAt ? Math.max(0, Math.min(retentionUnreleased(i), openBalance(i))) : 0;

/** FIN-09: the part of the retention not released yet. */
export const retentionUnreleased = (i: Pick<Invoice, 'retention'>) =>
  i.retention
    ? Math.round((i.retention.amount - (i.retention.releases ?? []).reduce((s, r) => s + r.amount, 0)) * 100) / 100
    : 0;

/** The open balance the client owes now: retention held back is due only once released. */
export const collectableBalance = (i: Pick<Invoice, 'total' | 'paid' | 'retention' | 'writeOff'>) =>
  Math.max(0, openBalance(i) - retentionHeld(i));

/** An open dispute: raised and not yet settled. */
export const isDisputed = (i: Pick<Invoice, 'dispute'>) => Boolean(i.dispute && !i.dispute.resolvedAt);

/**
 * A supplier bill as an expense: net of its recoverable input VAT, the same basis as revenue (invoices net of output
 * VAT), so profit compares like with like. A voided bill is zero.
 */
export function billNet(b: Pick<Bill, 'amount' | 'vatTreatment'>): number {
  // PRC-05: a reverse-charge import carries no VAT in its amount (the self-assessed VAT is recovered).
  const treatment = b.vatTreatment ?? 'standard';
  const rate = treatment === 'reverseCharge' ? 0 : vatRateOf(treatment);
  return Math.round(((b.amount * 100) / (100 + rate)) * 100) / 100;
}

/** FIN-04 receivable and payable age buckets: not yet due, then days past the due date. */
export const agingLabels = ['current', '1–30', '31–60', '61–90', '90+'] as const;

/** Bucket index of a balance due on `dueDate`, counted in whole calendar days up to `today`. */
export function agingIndex(dueDate: string, today: string = new Date().toISOString()): number {
  const days = Math.round((Date.parse(today.slice(0, 10)) - Date.parse(dueDate.slice(0, 10))) / 86_400_000);
  return days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
}

export function aging<T>(rows: T[], due: (r: T) => string, amount: (r: T) => number, today?: string) {
  const out = [0, 0, 0, 0, 0];
  rows.forEach((r) => {
    out[agingIndex(due(r), today)] += amount(r);
  });
  return agingLabels.map((bucket, i) => ({ bucket, amount: out[i] }));
}

/* ---------- payroll ---------- */

export interface PayrollLine {
  employeeId: string;
  basic: number;
  allowances: number;
  overtime: number;
  deductions: number;
  absent: number;
  late: number;
  net: number;
  /** What the allowances and the deductions are made of; missing on older lines. */
  earnings?: { label: L; amount: number }[];
  items?: PayItem[];
  /** The net by payment method. */
  split?: Partial<Record<PayMethod, number>>;
}

export interface PayItem {
  /** The deduction or loan it was taken for. */
  id?: string;
  kind: 'absence' | 'adjustment' | 'component' | 'deduction' | 'loan' | 'refund';
  type?: string;
  label: L;
  amount: number;
}

/* ---------- company ledger ---------- */

export interface MonthRow {
  month: string;
  sales: number;
  revenue: number;
  expenses: number;
  profit: number;
  cashIn: number;
  cashOut: number;
  target: number;
}

/** One day's revenue or expense in the books. */
export interface BookRow {
  date: string;
  type: 'revenue' | 'expense';
  amount: number;
}

interface LedgerInput {
  payments: Payment[];
  /** ACC-02: revenue and expenses by day, as the books have them. */
  books: BookRow[];
  petty: PettyCash[];
  contracts: { date: string; value: number; currency: Currency }[];
  monthlyTarget: number;
  /** Monthly payroll of the staff these figures cover, in AED. */
  payroll: number;
}

/** Twelve months built from the records themselves, in AED. */
/** TC-04: the month (YYYY-MM) a date or timestamp falls in, in the business time zone the dashboard periods use. */
export function businessMonth(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? '' : businessDay(ms).slice(0, 7);
}

/** The last `count` months in business time, oldest first, each as midnight UTC of its first day (as the API sends). */
export function businessMonthsBack(count: number, nowMs: number = Date.now()): string[] {
  const today = businessDay(nowMs);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(year, month - (count - 1 - i), 1)).toISOString());
}

export function ledger({ payments, books, petty, contracts, monthlyTarget, payroll }: LedgerInput): MonthRow[] {
  return businessMonthsBack(12).map((month) => {
    const key = monthKey(month);
    const inMonth = (iso: string) => businessMonth(iso) === key;
    const of = (type: BookRow['type']) =>
      Math.round(
        books.filter((r) => r.type === type && monthKey(r.date) === key).reduce((s, r) => s + r.amount, 0) * 100
      ) / 100;
    const revenue = of('revenue');
    const expenses = of('expense');
    const pettySpend = petty
      .filter((p) => p.status === 'approved' && inMonth(p.date))
      .reduce((s, p) => s + p.amount, 0);
    const recorded = payments.filter((p) => isSettled(p) && inMonth(p.date));
    return {
      month,
      sales: contracts.filter((c) => inMonth(c.date)).reduce((s, c) => s + c.value, 0),
      revenue,
      expenses,
      profit: Math.round((revenue - expenses) * 100) / 100,
      cashIn: recorded.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount - refundedOf(p), 0),
      cashOut: recorded.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0) + payroll + pettySpend,
      target: monthlyTarget
    };
  });
}

export function shareBySystem(systems: SystemId[], value: number, into: Map<SystemId, number>) {
  systems.forEach((s) => into.set(s, (into.get(s) ?? 0) + value / systems.length));
}

/* ---------- tax invoice QR ---------- */

/** Plain-text summary of a UAE tax invoice (seller, TRN, date, total and VAT in AED) for the invoice QR code. */
export function invoiceQrPayload(seller: string, trn: string, timestamp: string, total: number, vat: number): string {
  return [
    `Seller: ${seller}`,
    `TRN: ${trn}`,
    `Date: ${timestamp}`,
    `Total: AED ${total.toFixed(2)}`,
    `VAT: AED ${vat.toFixed(2)}`
  ].join('\n');
}

export function qrDataUrl(text: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createDataURL(3, 2);
}
