import type { TFunction } from 'i18next';
import type { Currency, L } from '../../types/domain';
import { isSettled, type Invoice, type InvoiceKind, type Payment } from '../../types/backoffice';
import { issued, openBalance } from '../../utils/finance';

/** FIN-04 receivable age buckets: not yet due (cur), then 1–30, 31–60, 61–90 and over 90 days past the due date. */
export type AgingBucket = 'cur' | 'b0' | 'b1' | 'b2' | 'b3';
export const agingBuckets: AgingBucket[] = ['cur', 'b0', 'b1', 'b2', 'b3'];

/** Chart colour of each bucket of `agingLabels`, from not yet due to over 90 days. */
export const agingColors = [
  'var(--color-chart-sky)',
  'var(--color-chart-green)',
  'var(--color-chart-amber)',
  'var(--color-chart-orange)',
  'var(--color-chart-red)'
];

/** Text of a dashboard aging bucket ('current', '1–30', … from `aging()`). */
export const agingBucketText = (t: TFunction, bucket: string) =>
  bucket === 'current' ? t('finance.ar.cur') : t('finance.dash.days', { range: bucket });

/** One customer installment (one invoice) in the receivables aging. */
export interface InstallmentAgingRow {
  invoiceId: string;
  code: string;
  clientId: string;
  projectId?: string;
  contractId?: string;
  kind: InvoiceKind;
  /** The installment as written on the schedule, e.g. "Advance 40%". */
  label: L;
  currency: Currency;
  dueDate: string;
  amount: number;
  paid: number;
  outstanding: number;
  /**
   * Whole days past the due date: up to today while a balance is open, or up to the last verified payment once
   * the installment is settled (how late it was paid). Zero when not late.
   */
  daysOverdue: number;
  /** Age bucket of the open balance; undefined once the installment is fully paid. */
  bucket?: AgingBucket;
  /** Date of the last verified payment on the installment, if any. */
  lastPaidAt?: string;
}

const DAY = 86_400_000;

/** Calendar days from `from` to `to` (ISO dates or timestamps), ignoring the time of day. */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
}

export function bucketFor(daysOverdue: number): AgingBucket {
  return daysOverdue <= 0
    ? 'cur'
    : daysOverdue <= 30
      ? 'b0'
      : daysOverdue <= 60
        ? 'b1'
        : daysOverdue <= 90
          ? 'b2'
          : 'b3';
}

/**
 * Receivables aging by installment: every issued invoice with an open balance (and, with `includePaid`, the
 * settled ones too, showing how late they were paid). Days are counted against `today`.
 */
export function installmentAging(
  invoices: Invoice[],
  payments: Payment[],
  today: string,
  { includePaid = false }: { includePaid?: boolean } = {}
): InstallmentAgingRow[] {
  const lastPaid = new Map<string, string>();
  payments
    .filter((p) => p.direction === 'in' && p.invoiceId && isSettled(p))
    .forEach((p) => {
      const at = p.date;
      const prev = lastPaid.get(p.invoiceId!);
      if (!prev || at > prev) lastPaid.set(p.invoiceId!, at);
    });

  return invoices
    .filter((i) => issued(i) && (includePaid || openBalance(i) > 0))
    .map((i) => {
      const outstanding = Math.max(0, openBalance(i));
      const lastPaidAt = lastPaid.get(i.id);
      const until = outstanding > 0 ? today : (lastPaidAt ?? today);
      const daysOverdue = Math.max(0, calendarDaysBetween(i.dueDate, until));
      return {
        invoiceId: i.id,
        code: i.code,
        clientId: i.clientId,
        projectId: i.projectId,
        contractId: i.contractId,
        kind: i.kind,
        label: i.label,
        currency: i.currency,
        dueDate: i.dueDate,
        amount: i.total,
        paid: i.paid,
        outstanding,
        daysOverdue,
        bucket: outstanding > 0 ? bucketFor(daysOverdue) : undefined,
        lastPaidAt
      };
    });
}
