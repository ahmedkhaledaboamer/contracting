import type { CreditControlSettings } from '../../config/settingsDefaults';
import { clients } from '../../data/clients';
import { invoices, payments } from '../../data/finance';
import { financeSettings } from '../../data/settings';
import type { Invoice, Payment, PaymentPromise } from '../../types/backoffice';
import type { Client } from '../../types/domain';
import { collectableBalance, issued, openBalance } from '../../utils/finance';
import { round2 } from '../../utils/money';
import { businessDay } from '../../utils/periods';
import { auditSensitive } from '../security/audit';
import { must, nextSerial } from '../engineUtils';
import { agingBuckets, type AgingBucket } from './aging';
import { invoiceBlockOf } from './creditRules';

export { invoiceBlockOf };

/**
 * ACC-07 credit control (the backend's Finance/Services/CreditControlService): a customer's credit limit and payment
 * terms, what it owes (exposure), credit hold (by hand, or automatic when Settings › Finance turns it on) and the
 * GM's one-time override; payment promises on overdue invoices; the doubtful-debt (ECL) provision from the aging.
 *
 * - Exposure: the open balance of the customer's issued invoices.
 * - On hold, a customer gets no new contract from an approved quotation (a revised one keeps its contract) unless the
 *   GM granted an override, used up by that contract.
 * - Nor a new invoice (a project installment, or the tax invoice of a proforma) while on hold, or when what it owes and
 *   that invoice would pass its credit limit: the same GM override lets one through and is used up by it.
 * - A promise is kept when receipts dated from the promise to its date reach its amount; past its date, broken.
 */

export type HoldReason = 'manual' | 'overdue' | 'overLimit';

export interface CreditStatus {
  clientId: string;
  creditLimit: number | null;
  paymentTermsDays: number | null;
  exposure: number;
  /** The limit less the exposure (negative: over the limit); null without a limit. */
  available: number | null;
  maxOverdueDays: number;
  onHold: boolean;
  reasons: HoldReason[];
  hold: Client['creditHold'] | null;
  override: Client['creditOverride'] | null;
}

export interface ProvisionBucket {
  bucket: AgingBucket;
  balance: number;
  percent: number;
  amount: number;
}

export interface CreditProvision {
  id: string;
  code: string;
  asOf: string;
  buckets: ProvisionBucket[];
  amount: number;
  status: 'posted' | 'reversed';
  createdBy: string;
  createdAt: string;
  reversed?: { reason: string; by: string; at: string; replacedBy?: string };
}

export interface ProvisionCalculation {
  asOf: string;
  buckets: ProvisionBucket[];
  total: number;
}

export interface ProvisionsView {
  rates: CreditControlSettings['eclRates'];
  preview: ProvisionCalculation;
  /** The allowance now on the books (the posted provision). */
  current: number;
  provisions: CreditProvision[];
}

/** Posted and reversed provisions, newest first. */
export const creditProvisions: CreditProvision[] = [];

const DAY = 86_400_000;
const nowIso = () => new Date().toISOString();
export const businessToday = () => businessDay(Date.now());

/** Whole days an invoice is past its due date, by Dubai calendar days; 0 when not late. */
export const daysOverdue = (inv: Pick<Invoice, 'dueDate'>, today = businessToday()) =>
  Math.max(0, Math.round((Date.parse(today) - Date.parse(businessDay(Date.parse(inv.dueDate)))) / DAY));

/** FIN-04 aging bucket: not due, 1–30, 31–60, 61–90, over 90 days. */
export const bucketOf = (days: number): AgingBucket =>
  days <= 0 ? 'cur' : days <= 30 ? 'b0' : days <= 60 ? 'b1' : days <= 90 ? 'b2' : 'b3';

/** Issued invoices with something still open. */
export const openInvoices = (all: readonly Invoice[], clientId?: string) =>
  all.filter(
    (i) =>
      issued(i) &&
      i.status !== 'paid' &&
      i.status !== 'writtenOff' &&
      (!clientId || i.clientId === clientId) &&
      openBalance(i) > 0.004
  );

/** The credit position of one customer. */
export function creditStatus(
  client: Client,
  all: readonly Invoice[],
  rules: CreditControlSettings = financeSettings.creditControl,
  today = businessToday()
): CreditStatus {
  const open = openInvoices(all, client.id);
  const exposure = round2(open.reduce((s, i) => s + openBalance(i), 0));
  const late = Math.max(0, ...open.filter((i) => collectableBalance(i) > 0.004).map((i) => daysOverdue(i, today)));
  const limit = client.creditLimit ?? null;
  const reasons = [
    client.creditHold ? 'manual' : null,
    rules.holdOverdueDays > 0 && late > rules.holdOverdueDays ? 'overdue' : null,
    rules.holdOverLimit && limit !== null && exposure - limit > 0.004 ? 'overLimit' : null
  ].filter((r): r is HoldReason => r !== null);
  return {
    clientId: client.id,
    creditLimit: limit,
    paymentTermsDays: client.paymentTermsDays ?? null,
    exposure,
    available: limit === null ? null : round2(limit - exposure),
    maxOverdueDays: late,
    onHold: reasons.length > 0,
    reasons,
    hold: client.creditHold ?? null,
    override: client.creditOverride ?? null
  };
}

/** Every customer with a limit, terms, a hold, an override or something owed. */
export function creditList(): CreditStatus[] {
  const owing = new Set(openInvoices(invoices).map((i) => i.clientId));
  return [...clients]
    .sort((a, b) => a.code.localeCompare(b.code))
    .filter(
      (c) =>
        owing.has(c.id) ||
        c.creditLimit !== undefined ||
        c.paymentTermsDays !== undefined ||
        c.creditHold ||
        c.creditOverride
    )
    .map((c) => creditStatus(c, invoices));
}

const clientOf = (id: string) =>
  must(
    clients.find((c) => c.id === id),
    'Client'
  );

export function setCreditTerms(
  clientId: string,
  creditLimit: number | null,
  paymentTermsDays: number | null,
  actorId: string
): CreditStatus {
  const client = clientOf(clientId);
  if (creditLimit !== null && !(creditLimit >= 0 && creditLimit <= 1_000_000_000))
    throw new Error('finance.credit.badLimit');
  if (
    paymentTermsDays !== null &&
    !(Number.isInteger(paymentTermsDays) && paymentTermsDays >= 0 && paymentTermsDays <= 365)
  )
    throw new Error('finance.credit.badTerms');
  if (creditLimit === null) delete client.creditLimit;
  else client.creditLimit = round2(creditLimit);
  if (paymentTermsDays === null) delete client.paymentTermsDays;
  else client.paymentTermsDays = paymentTermsDays;
  auditSensitive(actorId, 'finance', 'set the credit limit and terms', client.code);
  return creditStatus(client, invoices);
}

/** Accounts or management put a customer on hold by hand, with a reason, or take that hold off. */
export function setCreditHold(clientId: string, hold: boolean, reason: string, actorId: string): CreditStatus {
  const client = clientOf(clientId);
  if (reason.trim().length < 3) throw new Error('finForms.err.reason');
  if (hold && client.creditHold) throw new Error('finance.credit.alreadyHeld');
  if (!hold && !client.creditHold) throw new Error('finance.credit.notHeld');
  if (hold) client.creditHold = { reason: reason.trim(), by: actorId, at: nowIso() };
  else delete client.creditHold;
  auditSensitive(actorId, 'finance', hold ? 'put on credit hold' : 'released from credit hold', client.code);
  return creditStatus(client, invoices);
}

/**
 * The GM lets one new contract or invoice through for a customer on hold, with a reason; that contract or invoice uses
 * it up. With `amount` (the invoice about to be raised) it is also granted when only the limit stands in the way.
 */
export function overrideCreditHold(clientId: string, reason: string, actorId: string, amount?: number): CreditStatus {
  const client = clientOf(clientId);
  if (reason.trim().length < 3) throw new Error('finForms.err.reason');
  if (amount !== undefined && !(amount >= 0 && amount <= 1_000_000_000)) throw new Error('finance.inv.amountRequired');
  if (invoiceBlock(client, invoices, amount ?? 0).length === 0) throw new Error('finance.credit.notOnHold');
  client.creditOverride = { reason: reason.trim(), by: actorId, at: nowIso() };
  auditSensitive(actorId, 'finance', 'approved a credit hold override', client.code);
  return creditStatus(client, invoices);
}

export const isOnHold = (clientId: string) => {
  const client = clients.find((c) => c.id === clientId);
  return client !== undefined && creditStatus(client, invoices).onHold;
};

/** A new contract for a customer on hold needs the GM's override, which it uses up. */
export function assertMayContract(clientId: string, what: string, actorId: string) {
  const client = clients.find((c) => c.id === clientId);
  if (!client || !creditStatus(client, invoices).onHold) return;
  if (!client.creditOverride) throw new Error('finance.credit.onHold');
  auditSensitive(actorId, 'finance', `used the credit hold override for ${what}`, client.code);
  delete client.creditOverride;
}

/**
 * What holds back a new invoice of `total` for this customer: its hold reasons, and the limit when what it owes and
 * this invoice together would pass it (whether or not Settings holds customers over their limit automatically).
 */
export function invoiceBlock(
  client: Client,
  all: readonly Invoice[],
  total: number,
  rules: CreditControlSettings = financeSettings.creditControl
): HoldReason[] {
  return invoiceBlockOf(creditStatus(client, all, rules), total);
}

/** The error a blocked invoice raises: on hold, or only the limit this invoice would pass. */
export const invoiceBlockKey = (status: Pick<CreditStatus, 'onHold'>) =>
  status.onHold ? 'finance.credit.invoiceOnHold' : 'finance.credit.invoiceOverLimit';

/** A new invoice for a customer on hold, or one that would take it past its limit, needs the GM's override, which it uses up. */
export function assertMayInvoice(clientId: string, total: number, what: string, actorId?: string) {
  const client = clients.find((c) => c.id === clientId);
  if (!client || invoiceBlock(client, invoices, total).length === 0) return;
  if (!client.creditOverride) throw new Error(invoiceBlockKey(creditStatus(client, invoices)));
  auditSensitive(actorId ?? 'system', 'finance', `used the credit hold override for ${what}`, client.code);
  delete client.creditOverride;
}

/* ---------- payment promises ---------- */

export function addPaymentPromise(
  invoiceId: string,
  input: { date: string; amount: number; note?: string },
  actorId: string
): Invoice {
  const inv = must(
    invoices.find((i) => i.id === invoiceId),
    'Invoice'
  );
  if (!issued(inv)) throw new Error('finance.cn.notIssued');
  if (openBalance(inv) <= 0.004) throw new Error('finance.ret.settled');
  if (daysOverdue(inv) <= 0) throw new Error('finance.promise.notOverdue');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.date < businessToday())
    throw new Error('finance.promise.pastDate');
  const amount = round2(input.amount);
  if (!(amount >= 0.01)) throw new Error('finance.inv.amountRequired');
  if (amount - openBalance(inv) > 0.004) throw new Error('finance.pay.overBalance');
  const note = input.note?.trim();
  inv.promises = [
    ...(inv.promises ?? []),
    { id: `pp-${nextSerial()}`, date: input.date, amount, ...(note ? { note } : {}), by: actorId, at: nowIso() }
  ];
  return inv;
}

/**
 * Each promise with its follow-up status: kept once receipts dated from the promise to its date reach its amount,
 * broken once its date has passed without that, open until then.
 */
export function promiseStatuses(
  inv: Pick<Invoice, 'id' | 'promises'>,
  all: readonly Payment[],
  today = businessToday()
): PaymentPromise[] {
  const receipts = all
    .filter((p) => p.invoiceId === inv.id && p.status === 'verified' && !p.recovery)
    .map((p) => ({ amount: p.amount, day: businessDay(Date.parse(p.date)) }));
  return (inv.promises ?? []).map((p) => {
    const from = businessDay(Date.parse(p.at));
    const received = round2(receipts.filter((r) => r.day >= from && r.day <= p.date).reduce((s, r) => s + r.amount, 0));
    const status = received - p.amount > -0.005 ? 'kept' : today > p.date ? 'broken' : 'open';
    return { ...p, received, status };
  });
}

/** The invoices as read: promises carry their follow-up status. */
export const withPromiseStatus = (inv: Invoice): Invoice =>
  inv.promises?.length ? { ...inv, promises: promiseStatuses(inv, payments) } : inv;

/* ---------- doubtful-debt (ECL) provision ---------- */

/** The provision the aging and the Settings rates call for today: the open balance and provision per bucket. */
export function calculateProvision(
  all: readonly Invoice[] = invoices,
  rates: CreditControlSettings['eclRates'] = financeSettings.creditControl.eclRates,
  today = businessToday()
): ProvisionCalculation {
  const balances: Record<AgingBucket, number> = { cur: 0, b0: 0, b1: 0, b2: 0, b3: 0 };
  openInvoices(all).forEach((i) => {
    balances[bucketOf(daysOverdue(i, today))] += openBalance(i);
  });
  const buckets = agingBuckets.map((bucket) => ({
    bucket,
    balance: round2(balances[bucket]),
    percent: rates[bucket] ?? 0,
    amount: round2((balances[bucket] * (rates[bucket] ?? 0)) / 100)
  }));
  return { asOf: today, buckets, total: round2(buckets.reduce((s, b) => s + b.amount, 0)) };
}

export const provisionsView = (): ProvisionsView => ({
  rates: financeSettings.creditControl.eclRates,
  preview: calculateProvision(),
  current: round2(creditProvisions.filter((p) => p.status === 'posted').reduce((s, p) => s + p.amount, 0)),
  provisions: creditProvisions
});

/** Posts today's provision; the one it replaces is reversed on the books, so the allowance is always the latest. */
export function postProvision(actorId: string): CreditProvision {
  const calc = calculateProvision();
  if (calc.total < 0.01) throw new Error('finance.ecl.nothing');
  const year = calc.asOf.slice(0, 4);
  const code = `ECL-${year}-${String(creditProvisions.filter((p) => p.code.startsWith(`ECL-${year}-`)).length + 1).padStart(3, '0')}`;
  creditProvisions
    .filter((p) => p.status === 'posted')
    .forEach((p) => {
      p.status = 'reversed';
      p.reversed = { reason: `Replaced by ${code}`, by: actorId, at: nowIso(), replacedBy: code };
    });
  const provision: CreditProvision = {
    id: `ecl-${nextSerial()}`,
    code,
    asOf: calc.asOf,
    buckets: calc.buckets,
    amount: calc.total,
    status: 'posted',
    createdBy: actorId,
    createdAt: nowIso()
  };
  creditProvisions.unshift(provision);
  auditSensitive(actorId, 'finance', 'posted the doubtful-debt provision', code);
  return provision;
}

export function reverseProvision(id: string, reason: string, actorId: string): CreditProvision {
  const provision = must(
    creditProvisions.find((p) => p.id === id),
    'Provision'
  );
  if (provision.status !== 'posted') throw new Error('finance.ecl.notPosted');
  if (reason.trim().length < 3) throw new Error('finForms.err.reason');
  provision.status = 'reversed';
  provision.reversed = { reason: reason.trim(), by: actorId, at: nowIso() };
  auditSensitive(actorId, 'finance', 'reversed the doubtful-debt provision', provision.code);
  return provision;
}
