import type { NotificationType, DeptId, L, Country } from '../../../types/domain';
import type { Invoice } from '../../../types/backoffice';
import { invoices, payments } from '../../../data/finance';
import { projects } from '../../../data/projects';
import { taxRates } from '../../../data/settings';
import { daysAgo } from '../../../lib/dates';
import { store } from '../../../store';
import { pushNotification } from '../../../store/notificationsSlice';
import { writtenOff, openBalance, collectableBalance } from '../../../utils/finance';
import { nextSerial, must } from '../../engineUtils';

/**
 * Phase 3 records: invoices, payments, supplier bills, HR actions, tickets and AMC contracts.
 * Everything financial is derived from here, so dashboards and reports stay consistent.
 */

export const DAY = 86_400_000;
export const STEP = { payment: 9, execution: 10, amc: 14 } as const;

export let seeding = false;
export let clock: string | null = null;
export const now = () => clock ?? new Date().toISOString();
/** The seed run (./seed) flips these; ES imports are read-only, so it goes through the setters. */
export const setSeeding = (on: boolean) => {
  seeding = on;
};
export const setClock = (at: string | null) => {
  clock = at;
};
export const plusDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();
export const notPast = (iso: string) => (iso > new Date().toISOString() ? daysAgo(1) : iso);

/** `link` opens the record the notification is about. */
export function notify(type: NotificationType, dept: DeptId, title: L, body: L, link: string) {
  if (seeding) return;
  store.dispatch(
    pushNotification({ id: `n-${nextSerial()}`, type, dept, title, body, link, time: now(), read: false })
  );
}

export const invoiceLink = (id: string) => `/finance/invoices?open=${encodeURIComponent(id)}`;
export const paymentLink = (id: string) => `/finance/payments?open=${encodeURIComponent(id)}`;
export const ticketLink = (id: string) => `/service/tickets?open=${encodeURIComponent(id)}`;
export const amcLink = (id: string) => `/service/amc?open=${encodeURIComponent(id)}`;

export const vatRateFor = (country: Country) => taxRates.find((x) => x.country === country)?.rate ?? 5;
export const projectOf = (id?: string) => projects.find((p) => p.id === id);

/** Invoice status from what has been verified so far, keeping 'overdue' for late unpaid balances. */
export function settleStatus(inv: Invoice) {
  if (inv.status === 'proforma' || inv.status === 'pendingApproval') return;
  if (writtenOff(inv) > 0 && openBalance(inv) <= 0.004) inv.status = 'writtenOff';
  else if (inv.paid >= inv.total) inv.status = 'paid';
  // Only the part the client owes now can be overdue: retention held back is not due until released.
  else if (inv.dueDate < now() && collectableBalance(inv) > 0.004) inv.status = 'overdue';
  else inv.status = inv.paid > 0 ? 'partial' : 'sent';
}

export function syncReceived(projectId?: string) {
  const p = projectOf(projectId);
  if (!p) return;
  p.received = round2(
    invoices.filter((i) => i.projectId === p.id).reduce((s, i) => s + (i.total > 0 ? i.paid * (i.net / i.total) : 0), 0)
  );
}

/** What is already spoken for on an invoice's balance: receipts waiting for verification and credit notes waiting for
 * approval. */
export const pendingOn = (invoiceId: string) =>
  payments
    .filter((p) => p.invoiceId === invoiceId && p.status === 'pending' && !p.recovery)
    .reduce((s, p) => s + p.amount, 0) +
  (invoiceById(invoiceId).creditNotes ?? [])
    .filter((c) => c.status === 'pendingApproval')
    .reduce((s, c) => s + c.total, 0);

export const round2 = (v: number) => Math.round(v * 100) / 100;
export const invoiceById = (id: string) =>
  must(
    invoices.find((i) => i.id === id),
    'Invoice'
  );
