import { transferBlocker } from '../../procurement/supplierRecords';
import type {
  Bill,
  BillVatTreatment,
  BillLine,
  PaymentMethod,
  Payment,
  PaymentProof,
  PettyCash
} from '../../../types/backoffice';
import { bills, exchangeRates, payments, pettyCash } from '../../../data/finance';
import { resolveBankAccount } from '../../accounting/bankAccounts';
import { pettyVatBlocked, vatInside } from '../../finance/pettyVat';
import { assertReceiptsUnused } from '../../finance/advances';
import { businessDay } from '../../../utils/periods';
import { purchaseOrders } from '../../../data/procurement';
import { suppliers } from '../../../data/suppliers';
import { type BillFx, isForeignCurrency, requireRate, toAed, clearedAed } from '../../finance/fx';
import { nextCode } from '../../../data/settings';
import { receiptFileError } from '../../../utils/dataFile';
import { nextSerial, must } from '../../engineUtils';
import { recordChange } from '../../projects/history';
import { raisePoBill, assertNewInvoice, billLines, assertBillMatches } from '../../finance/engine';
import { round2, now, plusDays, notify, paymentLink, projectOf } from './shared';
import { hasValidProof, stampProof } from './payments';

/* ---------- payables ---------- */

/** The seeded history's bills, one per approved order. Today a bill is the supplier's own invoice (createBill). */
export function syncBills(): Bill[] {
  purchaseOrders
    .filter((o) => o.status === 'approved' && !bills.some((b) => b.poId === o.id))
    .forEach((o) => raisePoBill(o));
  return bills;
}

export interface BillInput {
  /** The purchase order it bills; its supplier and project are taken from there. */
  poId?: string;
  supplierId: string;
  projectId: string;
  /** The supplier's invoice number. */
  reference: string;
  /** Gross amount: VAT included when the treatment is standard. */
  amount: number;
  issueDate: string;
  dueDays: number;
  /** PRC-05: or an import under the reverse charge. */
  vatTreatment: BillVatTreatment;
  /** PRC-05: the invoice's lines against its order's lines, for the line match. */
  lines?: BillLine[];
}

/**
 * NFR-02: a foreign supplier's invoice is entered in its currency and booked in AED at the rate of its date.
 * Undefined for an AED supplier.
 */
function foreignSide(supplierId: string, amount: number, issueDate: string): BillFx | undefined {
  const currency = suppliers.find((s) => s.id === supplierId)?.currency;
  if (!isForeignCurrency(currency)) return undefined;
  return { currency, rate: requireRate(exchangeRates, currency, issueDate), amount: round2(amount), paid: 0 };
}

/**
 * A supplier's invoice entered by Accounts, for a purchase order or on its own (services, rent, utilities…). A
 * foreign supplier's amount is in its currency (NFR-02).
 */
export function createBill(given: BillInput, actorId?: string): Bill {
  const po = given.poId ? purchaseOrders.find((o) => o.id === given.poId) : undefined;
  if (given.poId && po?.status !== 'approved') throw new Error('proc.rules.poNotApproved');
  const input = po ? { ...given, supplierId: po.supplierId, projectId: po.projectId } : given;
  if (!(input.amount > 0)) throw new Error('finance.bill.invalidAmount');
  if (!input.reference.trim()) throw new Error('finance.bill.referenceRequired');
  assertNewInvoice(input.supplierId, input.reference);
  const lines = billLines(po, given.lines);
  const issueDate = new Date(input.issueDate || now()).toISOString();
  const fx = foreignSide(input.supplierId, input.amount, issueDate);
  const n = nextSerial();
  const bill: Bill = {
    id: `bill-${n}`,
    code: nextCode('bill'),
    poId: po?.id ?? '',
    poCode: po?.code ?? input.reference.trim(),
    invoiceNo: input.reference.trim(),
    ...(actorId ? { enteredBy: actorId } : {}),
    supplierId: input.supplierId,
    projectId: input.projectId,
    currency: 'AED',
    amount: fx ? toAed(fx.amount, fx.rate) : Math.round(input.amount * 100) / 100,
    vatTreatment: input.vatTreatment,
    ...(lines ? { lines } : {}),
    paid: 0,
    issueDate,
    dueDate: plusDays(issueDate, Math.max(0, Math.round(input.dueDays))),
    status: 'open',
    ...(fx ? { fx } : {})
  };
  bills.unshift(bill);
  return bill;
}

/**
 * Accounts corrects a bill it entered by hand (not one raised from a purchase order) while nothing has been paid or
 * requested on it. The ledger reverses the earlier posting and posts the corrected bill.
 */
export function updateBill(id: string, input: BillInput): Bill {
  const bill = must(
    bills.find((b) => b.id === id),
    'Bill'
  );
  if (bill.poId) throw new Error('finance.bill.fromPo');
  if (bill.voided) throw new Error('finForms.void.err.already');
  const requested = payments.some((p) => p.billId === id && p.status !== 'rejected' && p.status !== 'failed');
  if (bill.paid > 0 || requested) throw new Error('finance.bill.hasPayments');
  if (!(input.amount > 0)) throw new Error('finance.bill.invalidAmount');
  if (!input.reference.trim()) throw new Error('finance.bill.referenceRequired');
  assertNewInvoice(input.supplierId, input.reference, id);
  const issueDate = new Date(input.issueDate || bill.issueDate).toISOString();
  const fx = foreignSide(input.supplierId, input.amount, issueDate);
  if (!fx) delete bill.fx;
  Object.assign(bill, {
    poCode: input.reference.trim(),
    invoiceNo: input.reference.trim(),
    supplierId: input.supplierId,
    projectId: input.projectId,
    amount: fx ? toAed(fx.amount, fx.rate) : round2(input.amount),
    ...(fx ? { fx } : {}),
    vatTreatment: input.vatTreatment,
    issueDate,
    dueDate: plusDays(issueDate, Math.max(0, Math.round(input.dueDays))),
    revision: (bill.revision ?? 0) + 1
  });
  return bill;
}

/**
 * What may still be requested on a bill: its balance less payments already requested or approved on it. A foreign
 * bill counts in its own currency.
 */
function billRoomFor(bill: Bill, amount: number): number {
  const inFlight = payments
    .filter((p) => p.billId === bill.id && (p.status === 'pendingApproval' || p.status === 'approved'))
    .reduce((s, p) => s + (bill.fx ? (p.fx?.amount ?? 0) : p.amount), 0);
  const balance = bill.fx ? bill.fx.amount - bill.fx.paid : bill.amount - bill.paid;
  const room = round2(Math.min(amount, balance - inFlight));
  if (room <= 0) throw new Error('finance.pay.nothingDue');
  return room;
}

export function requestBillPayment(
  billId: string,
  amount: number,
  method: PaymentMethod,
  reference: string,
  by: string
): Payment {
  const bill = must(
    bills.find((b) => b.id === billId),
    'Bill'
  );
  assertBillMatches(bill);
  const room = billRoomFor(bill, amount);
  // A foreign bill is paid in its currency; the AED shown for approval is at today's rate (fixed when executed).
  const fx = bill.fx
    ? { currency: bill.fx.currency, rate: requireRate(exchangeRates, bill.fx.currency, now()), amount: room }
    : undefined;
  const payment: Payment = {
    id: `pay-${nextSerial()}`,
    code: nextCode('payment'),
    direction: 'out',
    billId,
    supplierId: bill.supplierId,
    amount: fx ? toAed(fx.amount, fx.rate) : room,
    currency: bill.currency,
    method,
    reference,
    date: now(),
    by,
    status: 'pendingApproval',
    ...(fx ? { fx } : {})
  };
  payments.unshift(payment);
  notify(
    'approval',
    'management',
    { en: `Supplier payment ${payment.code} needs approval`, ar: `دفعة المورد ${payment.code} بانتظار الاعتماد` },
    { en: `Bill ${bill.code}`, ar: `فاتورة المورد ${bill.code}` },
    paymentLink(payment.id)
  );
  return payment;
}

/**
 * GM / CEO decision on a requested outgoing payment. Approval does not move money: the payment waits as
 * 'approved' until Accounts executes it (see executePayment).
 */
export function decidePayment(id: string, approve: boolean, actorId?: string): Payment {
  const pay = must(
    payments.find((p) => p.id === id),
    'Payment'
  );
  if (pay.status !== 'pendingApproval') throw new Error('Already decided');
  // Maker-checker: whoever requested the payment cannot release it.
  if (actorId && pay.by === actorId) throw new Error('finance.blocked.ownRequest');
  pay.status = approve ? 'approved' : 'rejected';
  Object.assign(pay, { approvedBy: actorId, approvedAt: now() });
  recordChange({
    at: now(),
    actorId: actorId ?? 'system',
    subject: 'payment',
    kind: approve ? 'approved' : 'rejected',
    projectId: bills.find((b) => b.id === pay.billId)?.projectId,
    recordId: pay.id,
    recordCode: pay.code,
    field: 'gm',
    to: pay.amount
  });
  if (approve)
    notify(
      'payment',
      'finance',
      { en: `Payment approved, to execute ${pay.code}`, ar: `دفعة معتمدة بانتظار التنفيذ ${pay.code}` },
      { en: 'Execute it and attach the transfer proof.', ar: 'نفّذها وأرفق إثبات التحويل.' },
      paymentLink(pay.id)
    );
  return pay;
}

export interface ExecutePaymentInput {
  id: string;
  method: PaymentMethod;
  reference: string;
  /** When the money left the account. Defaults to now. */
  date?: string;
  proof: PaymentProof;
  /** ACC-04: the company bank account it leaves; the main one when not given. */
  bankAccountId?: string;
}

/**
 * Accounts pays an outgoing payment the GM approved and attaches the proof. Only now does the bill balance drop
 * and the payment post to the ledger (the accounting engine posts recorded supplier payments).
 */
export function executePayment(input: ExecutePaymentInput, actorId: string): Payment {
  const pay = must(
    payments.find((p) => p.id === input.id),
    'Payment'
  );
  if (pay.direction !== 'out') throw new Error('finance.pay.notOutgoing');
  if (pay.status === 'pendingApproval') throw new Error('finance.pay.awaitingGm');
  if (pay.status !== 'approved') throw new Error('finance.pay.notApprovedForExecution');
  if (!hasValidProof(input.proof)) throw new Error('finance.pay.proofRequired');
  if (!input.reference.trim()) throw new Error('finance.pay.referenceRequired');
  // PRE-04: no transfer while the supplier's new bank details wait for verification, nor to an IBAN never verified
  // (also one on record from before verification existed).
  const blocked = input.method === 'bank' ? transferBlocker(suppliers.find((s) => s.id === pay.supplierId)) : undefined;
  if (blocked) throw new Error(blocked);
  const billed = bills.find((b) => b.id === pay.billId);
  if (billed) assertBillMatches(billed);
  const account = input.bankAccountId && input.method !== 'cash' ? resolveBankAccount(input.bankAccountId) : undefined;
  const at = now();
  const date = input.date ? new Date(input.date).toISOString() : at;
  // NFR-02: a foreign payment is converted at the rate of the day it left the bank.
  const rate = pay.fx ? requireRate(exchangeRates, pay.fx.currency, date) : undefined;
  Object.assign(pay, {
    status: 'recorded',
    method: input.method,
    reference: input.reference.trim(),
    date,
    proof: stampProof(input.proof, actorId),
    executedBy: actorId,
    executedAt: at,
    ...(account ? { bankAccountId: account } : {})
  });
  const bill = bills.find((b) => b.id === pay.billId);
  if (pay.fx && rate !== undefined) {
    pay.fx = { ...pay.fx, rate };
    pay.amount = toAed(pay.fx.amount, rate);
  }
  if (bill?.fx && pay.fx) {
    // The bill is cleared at the rate it was booked at; the difference is the realised exchange gain or loss.
    const cleared = clearedAed({ amount: bill.amount, paid: bill.paid, fx: bill.fx }, pay.fx.amount);
    pay.fx.cleared = cleared;
    bill.paid = round2(bill.paid + cleared);
    bill.fx.paid = round2(bill.fx.paid + pay.fx.amount);
    bill.status = bill.fx.paid >= bill.fx.amount ? 'paid' : 'partial';
  } else if (bill) {
    bill.paid += pay.amount;
    bill.status = bill.paid >= bill.amount ? 'paid' : 'partial';
  }
  return pay;
}

/* ---------- petty cash & payroll ---------- */

/**
 * ACC-06: the VAT to recover on a claim with a tax receipt, worked out from the amount paid. Entertainment carries none,
 * and one receipt is claimed once.
 */
function pettyVat(
  { amount, category, receipt }: Pick<PettyCash, 'amount' | 'category' | 'receipt'>,
  exceptId?: string
): Pick<PettyCash, 'vat' | 'receipt'> {
  if (!receipt) return { vat: undefined, receipt: undefined };
  if (pettyVatBlocked(category.en)) throw new Error('finance.petty.vatBlocked');
  const no = receipt.no.trim();
  const used = pettyCash.some(
    (p) =>
      p.id !== exceptId &&
      p.status !== 'rejected' &&
      p.receipt?.trn === receipt.trn &&
      p.receipt.no.toLowerCase() === no.toLowerCase()
  );
  if (used) throw new Error('finance.petty.receiptUsed');
  return { vat: vatInside(amount), receipt: { no, trn: receipt.trn, supplier: receipt.supplier.trim() } };
}

/** ACC-06: the receipt kept with a claim. */
function assertAttachment(file: PettyCash['attachment']) {
  const error = file && receiptFileError(file.url);
  if (error) throw new Error(error);
}

/** ACC-06: the same receipt (number, supplier, amount and date, or the same file) is never spent twice. */
function assertPettyReceiptUnused(
  entry: Pick<PettyCash, 'amount' | 'receipt' | 'attachment'>,
  date: string,
  exceptId?: string
) {
  assertReceiptsUnused(
    [
      {
        no: entry.receipt?.no,
        supplier: entry.receipt?.supplier,
        amount: entry.amount,
        date: businessDay(Date.parse(date)),
        url: entry.attachment?.url
      }
    ],
    { pettyId: exceptId }
  );
}

export function addPetty(entry: Omit<PettyCash, 'id' | 'code' | 'status' | 'date'>, actorId?: string): PettyCash {
  assertAttachment(entry.attachment);
  const tax = pettyVat(entry);
  assertPettyReceiptUnused(entry, now());
  const n = nextSerial();
  const row: PettyCash = {
    ...entry,
    ...tax,
    id: `pc-${n}`,
    code: nextCode('pettyCash'),
    status: 'pending',
    date: now(),
    ...(actorId ? { enteredBy: [actorId] } : {})
  };
  pettyCash.unshift(row);
  return row;
}

/** A claim still waiting for approval can be corrected; once decided it is fixed (approved claims are posted). */
export function updatePetty(
  id: string,
  entry: Omit<PettyCash, 'id' | 'code' | 'status' | 'date'>,
  actorId?: string
): PettyCash {
  const row = must(
    pettyCash.find((p) => p.id === id),
    'Petty cash'
  );
  if (row.status !== 'pending') throw new Error('finance.petty.notPending');
  if (!(entry.amount > 0)) throw new Error('validation.invalid');
  assertAttachment(entry.attachment);
  assertPettyReceiptUnused({ ...entry, amount: Number(entry.amount) }, row.date, id);
  Object.assign(row, {
    ...entry,
    ...pettyVat(entry, id),
    projectId: entry.projectId || undefined,
    ...(actorId ? { enteredBy: [...new Set([...(row.enteredBy ?? []), actorId])] } : {})
  });
  return row;
}

export function decidePetty(id: string, approve: boolean, actorId?: string): PettyCash {
  const row = must(
    pettyCash.find((p) => p.id === id),
    'Petty cash'
  );
  if (row.status !== 'pending') throw new Error('Already decided');
  // Nobody approves their own expense claim, nor one they entered for someone else.
  if (actorId && (row.employeeId === actorId || row.enteredBy?.includes(actorId)))
    throw new Error('finance.blocked.ownRequest');
  row.status = approve ? 'approved' : 'rejected';
  const p = projectOf(row.projectId);
  if (approve && p) p.budget.otherActual += Math.round(row.amount - (row.vat ?? 0));
  return row;
}
