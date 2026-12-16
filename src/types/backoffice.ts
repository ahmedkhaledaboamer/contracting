import type { MaterialRequestStatus } from './operations';
import type { Currency, L, SystemId } from './domain';
import type { PayrollLine } from '../utils/finance';
import type { TicketPriority } from './records';
import type { BillFx, PaymentFx } from './fx';

/* ---------- Finance ---------- */

/** 'service': work on a ticket that no warranty or contract covers. */
export type InvoiceKind = 'advance' | 'progress' | 'final' | 'amc' | 'service';

/**
 * UAE VAT treatment of a supply or purchase. Standard is 5%; zero-rated is taxable at 0% (reported as zero-rated
 * supplies); exempt and out-of-scope carry no VAT and are reported on their own lines.
 */
export type VatTreatment = 'standard' | 'zeroRated' | 'exempt' | 'outOfScope';
export const vatTreatments: VatTreatment[] = ['standard', 'zeroRated', 'exempt', 'outOfScope'];
/**
 * PRC-05: a supplier's invoice may also be an import under the reverse charge: no VAT from the supplier, we
 * self-assess input and output VAT at the standard rate (net zero). Chosen per invoice, never from the country.
 */
export type BillVatTreatment = VatTreatment | 'reverseCharge';
export const billVatTreatments: BillVatTreatment[] = [...vatTreatments, 'reverseCharge'];
/** The UAE standard rate. Every other treatment carries no VAT. */
const STANDARD_VAT_RATE = 5;
export const vatRateOf = (treatment: VatTreatment = 'standard') => (treatment === 'standard' ? STANDARD_VAT_RATE : 0);
/** 'void': an issued invoice Accounts cancelled before any receipt; it keeps its figures, posts a reversal and counts
 * nowhere (not revenue, not receivables). */
export type InvoiceStatus =
  /** FIN-01: a request for payment only; no tax invoice and nothing in the books until Accounts issues it. */
  | 'proforma'
  | 'pendingApproval'
  | 'sent'
  | 'partial'
  | 'paid'
  | 'overdue'
  | 'rejected'
  | 'void'
  /** FIN-06: the uncollectable balance was written off (approved); still issued, so still revenue. */
  | 'writtenOff';

export interface Invoice {
  id: string;
  code: string;
  projectId?: string;
  /** Set on the first-installment invoice, which is raised from the contract before the project exists. */
  contractId?: string;
  amcId?: string;
  /** The project installment it bills (`PaymentMilestone.id`). */
  termId?: string;
  clientId: string;
  kind: InvoiceKind;
  label: L;
  currency: Currency;
  net: number;
  /** Missing on older records: standard. */
  vatTreatment?: VatTreatment;
  vatRate: number;
  vat: number;
  total: number;
  paid: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  /** An open invoice brought in by the legacy data migration: its balance is in the opening entry, so it posts nothing. */
  migrated?: boolean;
  /** Credit notes issued against it. Net, VAT and total above are after them; the originals are these added back. */
  creditNotes?: CreditNote[];
  /** SAL-02: credit notes Sales asked Accounts for. */
  creditRequests?: CreditRequest[];
  /** Maker-checker: who raised the draft (none for automatic invoices) and who approved or rejected it. */
  createdBy?: string;
  /** Who corrected the draft: they do not approve it either. */
  editedBy?: string[];
  decidedBy?: string;
  decidedAt?: string;
  /** Set when Accounts voided the issued invoice: why, who and when. */
  voided?: { reason: string; by: string; at: string };
  /** DASH-07: the share the client holds back until a release date. That part of the balance is not due before it. */
  retention?: InvoiceRetention;
  /** DASH-07: a dispute the client raised on the invoice, open until Accounts records how it was settled. */
  dispute?: InvoiceDispute;
  /** FIN-06: a write-off of the uncollectable balance, requested by one person and decided by another. */
  writeOff?: InvoiceWriteOff;
  /** The number it had as a proforma, before its tax invoice was asked for. */
  proformaCode?: string;
  /** FIN-03: it bills part of its installment; the rest is still to bill. */
  partial?: boolean;
  /** What it bills, when itemised. */
  lines?: InvoiceLine[];
  /** FIN-05: the document as issued. Credit notes lower the invoice; this never changes. */
  original?: IssuedInvoice;
  /** ACC-07: the customer's promises to pay it (status worked out from the receipts: see finance/creditControl). */
  promises?: PaymentPromise[];
}

/** ACC-07: a customer's promise to pay (part of) an overdue invoice by a date. */
export interface PaymentPromise {
  id: string;
  /** Business date (YYYY-MM-DD) it is due by. */
  date: string;
  amount: number;
  note?: string;
  by: string;
  at: string;
  /** Worked out on read: received from the promise to its date, and kept / broken / open. */
  received?: number;
  status?: 'open' | 'kept' | 'broken';
}

export interface InvoiceLine {
  /** FIN-03: the BOQ line billed; its billed quantity never passes the approved one. */
  boqItemId?: string;
  description: string;
  qty: number;
  unitPrice: number;
  amount: number;
}

export interface IssuedInvoice {
  code: string;
  issueDate: string;
  net: number;
  vatRate: number;
  vat: number;
  total: number;
  lines?: InvoiceLine[];
  customer: { name: L; trn?: string; address?: string };
}

export interface InvoiceWriteOff {
  /** The open balance, or the part of it, to write off; VAT included. */
  amount: number;
  /** ACC-07: the parts of the balance written off before this one. */
  earlier?: InvoiceWriteOff[];
  reason: string;
  status: 'pendingApproval' | 'approved' | 'rejected';
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface InvoiceRetention {
  percent: number;
  /** Of the invoice total, VAT included. */
  amount: number;
  releaseDate: string;
  setBy: string;
  setAt: string;
  /** FIN-09: what was released so far; `releasedAt` is set once all of it is. */
  releases?: { amount: number; at: string; by: string }[];
  releasedAt?: string;
  releasedBy?: string;
}

export interface InvoiceDispute {
  reason: string;
  raisedBy: string;
  raisedAt: string;
  resolution?: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export type CreditNoteStatus = 'pendingApproval' | 'approved' | 'rejected';

/**
 * A credit note: reduces an issued invoice's open balance (VAT included), with the reason and who issued it. It
 * takes effect only once someone other than its maker approves it; older notes without a status are approved.
 */
export interface CreditRequest {
  id: string;
  by: string;
  at: string;
  /** VAT included. */
  amount: number;
  reason: string;
  status: 'pending' | 'issued' | 'refused';
  noteId?: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface CreditNote {
  id: string;
  code: string;
  /** SAL-02: the part of it past the open balance when approved: already paid, it is the customer's credit. */
  customerCredit?: number;
  date: string;
  net: number;
  vat: number;
  total: number;
  reason: string;
  by: string;
  status?: CreditNoteStatus;
  decidedBy?: string;
  decidedAt?: string;
}

/** A credit note that has taken effect on the invoice (approved, or older ones without a status). */
export const creditApplied = (c: CreditNote) => (c.status ?? 'approved') === 'approved';

export type PaymentMethod = 'bank' | 'cash' | 'cheque' | 'card';
export const paymentMethods: PaymentMethod[] = ['bank', 'cash', 'cheque', 'card'];

export interface Payment {
  id: string;
  code: string;
  direction: 'in' | 'out';
  invoiceId?: string;
  billId?: string;
  clientId?: string;
  supplierId?: string;
  amount: number;
  currency: Currency;
  method: PaymentMethod;
  reference: string;
  date: string;
  by: string;
  status: PaymentStatus;
  /** Sent by the client with each submission; a repeat of the same key returns the first payment. */
  idempotencyKey?: string;
  /** Brought in from the old system by the table's import (status `imported`): reference only. */
  migrated?: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  /** 'gateway' receipts are confirmed by the payment provider and need no uploaded proof. Missing means manual. */
  channel?: PaymentChannel;
  /** ACC-04: the company bank account the money went through; missing means the main one. */
  bankAccountId?: string;
  /** Uploaded evidence: the bank advice / cheque scan for a manual receipt, or the transfer proof for a payout. */
  proof?: PaymentProof;
  /** NFR-02: a payment of a foreign bill, in the bill's currency. `amount` is its AED at the rate of its day. */
  fx?: PaymentFx;
  /** Outgoing payments: the GM / CEO approval, then the Accountant's execution. */
  approvedBy?: string;
  approvedAt?: string;
  executedBy?: string;
  executedAt?: string;
  /** Why a verified receipt was refunded to the customer. */
  refundReason?: string;
  /** FIN-08: the refund asked for on a verified receipt. Nothing moves until the GM approves it. */
  refund?: PaymentRefund;
  /** INT-03: the bank payment file an approved supplier payment was exported in. */
  paymentFileId?: string;
  /** FIN-12: what the card company kept of a card receipt, a bank charge. */
  fee?: number;
  /** FIN-07: the cheque of a cheque receipt. */
  cheque?: PaymentCheque;
  /** FIN-06: what of a customer advance (a receipt with no invoice) is already on invoices. */
  allocations?: { invoiceId: string; amount: number; at: string; by: string; reason?: string }[];
  /** FIN-06: the project an advance is for; it only goes on that project's invoices. */
  projectId?: string;
  /** FIN-08: what was returned to the customer in parts. */
  refunds?: (Omit<PaymentRefund, 'status'> & { amount: number; voucherCode: string })[];
  /** ACC-07: money for a balance already written off; it lowers the bad debts, not the invoice. */
  recovery?: boolean;
  /** FIN-07: the receipt voucher, given once Finance verified it; and the refund's. */
  voucherCode?: string;
  refundVoucherCode?: string;
}

export interface PaymentCheque {
  number: string;
  bank: string;
  /** yyyy-mm-dd; a post-dated cheque is not deposited before it. */
  dueDate: string;
  status: 'received' | 'deposited' | 'cleared' | 'bounced' | 'replaced';
  depositedAt?: string;
  clearedAt?: string;
  bouncedAt?: string;
  bouncedBy?: string;
  reason?: string;
  /** The bounced cheque's payment it replaces. */
  replacesId?: string;
}

/** FIN-06: a verified receipt that is on no invoice: the customer's advance, put on invoices later. */
export const isAdvance = (p: Pick<Payment, 'direction' | 'invoiceId' | 'status'>) =>
  p.direction === 'in' && !p.invoiceId && p.status !== 'imported';
export const allocatedOf = (p: Pick<Payment, 'allocations'>) =>
  Math.round((p.allocations ?? []).reduce((s, a) => s + a.amount, 0) * 100) / 100;

export const refundedOf = (p: Pick<Payment, 'refunds'>) =>
  Math.round((p.refunds ?? []).reduce((s, r) => s + r.amount, 0) * 100) / 100;
/** What is neither on an invoice nor returned: an advance may still be used, and any receipt returned, up to it. */
export const leftOf = (p: Pick<Payment, 'amount' | 'allocations' | 'refunds'>) =>
  Math.round((p.amount - allocatedOf(p) - refundedOf(p)) * 100) / 100;

export interface PaymentRefund {
  status: 'pendingApproval' | 'approved' | 'rejected';
  /** FIN-08: how much goes back (missing means all), how, and to whom when not the way it came. */
  amount?: number;
  method?: PaymentMethod;
  beneficiary?: string;
  evidence?: PaymentProof;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
}

export type PaymentChannel = 'manual' | 'gateway' | 'portal';

/** An uploaded file kept with a payment. The mock API stores the file itself as a data URL. */
export interface PaymentProof {
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

/** Customer receipts: recorded as pending, then verified by Finance (or marked failed / refunded). */
/** `imported`: a receipt of the old system, kept for reference only (Migration › receipts): never cash, posts nothing. */
type IncomingPaymentStatus = 'pending' | 'verified' | 'failed' | 'refunded' | 'imported';
/**
 * Supplier payments: requested, approved by the GM ('approved' = awaiting execution), then executed by Accounts
 * with proof attached ('recorded'). Only a recorded payment reduces the bill and posts to the ledger.
 */
type OutgoingPaymentStatus = 'pendingApproval' | 'approved' | 'recorded' | 'rejected';
type PaymentStatus = IncomingPaymentStatus | OutgoingPaymentStatus;

/** Money that has actually moved: a verified receipt or an executed supplier payment. */
export const isSettled = (p: Pick<Payment, 'status'>) => p.status === 'verified' || p.status === 'recorded';

/** 'void': cancelled by Accounts before any payment; its amount is zero and its posting is reversed. */
type BillStatus = 'open' | 'partial' | 'paid' | 'overdue' | 'void';

/** A debit note against a supplier bill (goods returned to the supplier): lowers what is owed, VAT included. */
export interface DebitNote {
  id: string;
  code: string;
  date: string;
  net: number;
  vat: number;
  total: number;
  reason: string;
  /** The supplier return it came from. */
  returnCode: string;
  by: string;
  /** B7: on a foreign-currency bill, what the note took off in the bill's own currency. */
  fxTotal?: number;
}

interface BillVoid {
  /** The bill amount before it was voided. */
  amount: number;
  reason: string;
  by: string;
  at: string;
}

export interface BillMatch {
  status: 'matched' | 'exception';
  reasons: ('overOrder' | 'overReceived' | 'lineVariance')[];
  ordered: number;
  received: number;
  billed: number;
  accepted?: { by: string; at: string; note: string };
  /** PRC-05: the line match, when the invoice was entered with its lines. */
  lines?: BillLineMatch[];
}

/** PRC-05: one line of a supplier's invoice, against a line of its purchase order. */
export interface BillLine {
  poLineId: string;
  qty: number;
  /** As the order states its unit price. */
  unitPrice: number;
}

/**
 * PRC-05: an invoice line matched to its order line (price) and to what of that line arrived (quantity billed on
 * this invoice and the live ones entered before it), within the tolerance of Settings.
 */
export interface BillLineMatch {
  poLineId: string;
  name?: L;
  model?: string;
  ordered: number;
  received: number;
  /** On this invoice. */
  invoiced: number;
  /** On this invoice and the live ones of the order entered before it. */
  billed: number;
  poUnitPrice: number;
  unitPrice: number;
  priceVariance: number;
  priceVariancePct: number;
  /** Billed less received: over zero, more is billed than arrived. */
  qtyVariance: number;
  status: 'matched' | 'exception';
  reasons: ('unknownLine' | 'price' | 'qtyOverOrdered' | 'qtyOverReceived')[];
}

/** A supplier's invoice, entered by Accounts: for a purchase order or on its own. */
export interface Bill {
  id: string;
  code: string;
  poId: string;
  poCode: string;
  supplierId: string;
  projectId: string;
  currency: Currency;
  /** Gross amount: VAT included when the treatment is standard. */
  amount: number;
  /** Missing on older records: standard (5% included in the amount). PRC-05: or an import under the reverse charge. */
  vatTreatment?: BillVatTreatment;
  /** PRC-05: the invoice's lines against its order's lines. */
  lines?: BillLine[];
  paid: number;
  /** Bumped each time Accounts corrects a manual bill; the ledger reverses the old posting and posts the new one. */
  revision?: number;
  issueDate: string;
  dueDate: string;
  status: BillStatus;
  /** Debit notes issued against it. The amount above is after them; the bill posts with them added back. */
  debitNotes?: DebitNote[];
  /** Set when Accounts voided the bill. */
  voided?: BillVoid;
  /** A fixed asset bought on this bill: the net amount posts to the asset account instead of an expense. */
  fixedAssetId?: string;
  /** The supplier's own invoice number; missing on older bills. */
  invoiceNo?: string;
  /** GEN-03: an open bill of the old system, already in the opening payables; it posts nothing itself. */
  migrated?: boolean;
  enteredBy?: string;
  /** PRC-05: the invoice against its order and what arrived of it, over every invoice of the order. */
  match?: BillMatch;
  /** Management accepted an invoice that does not match. */
  matchOverride?: { by: string; at: string; note: string };
  /**
   * NFR-02: a foreign supplier's invoice, in its currency, and the rate of its date. `amount` and `paid` stay in AED
   * at that rate, so every report reads AED.
   */
  fx?: BillFx;
}

export interface PettyCash {
  id: string;
  code: string;
  employeeId: string;
  projectId?: string;
  category: L;
  description: L;
  amount: number;
  date: string;
  /** `imported`: a claim of the old system, for reference only: no ledger, not in the petty-cash balance or costs. */
  status: 'pending' | 'approved' | 'rejected' | 'imported';
  migrated?: boolean;
  /** ACC-06: the recoverable VAT inside the amount, when there is a tax receipt. */
  vat?: number;
  receipt?: { no: string; trn: string; supplier: string };
  /** The receipt itself: a PDF or a picture, as a data URL. */
  attachment?: { name: string; url: string };
  /** Who entered or corrected the claim: like the claimant, they do not approve it. */
  enteredBy?: string[];
}

/** HR-02 / HR-13: how part of a pay is paid. */
export type PayMethod = 'wps' | 'bank' | 'cash' | 'cheque';
export const payMethods: PayMethod[] = ['wps', 'bank', 'cash', 'cheque'];

/** Fixed or percentage parts by their method; the main method pays the rest. */
export interface PaySplit {
  main: PayMethod;
  parts: { method: PayMethod; kind: 'fixed' | 'percent'; value: number }[];
}

export interface PayComponent {
  name: L;
  type: 'earning' | 'deduction';
  nature: 'fixed' | 'variable';
  amount: number;
}

/** HR-01: what an employee is paid from a month on. */
export interface PayTerms {
  basic: number;
  allowances: number;
  components: PayComponent[];
  split: PaySplit | null;
}

export interface SalaryChange {
  id: string;
  employeeId: string;
  /** The first payroll month it applies to. */
  effective: string;
  terms: PayTerms;
  previous: PayTerms;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  by: string;
  at: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** HR-05: a deduction from pay, taken only once approved and while not disputed. */
export interface PayrollDeduction {
  id: string;
  employeeId: string;
  type: string;
  amount: number;
  installments: number;
  month: string;
  reason: string;
  evidence: PaymentProof;
  status: 'pending' | 'approved' | 'rejected' | 'disputed' | 'reversed';
  by: string;
  at: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  acknowledgedAt?: string;
  dispute?: { reason: string; at: string; answer?: string; answeredBy?: string };
  /** What payroll took so far, from the lines of the runs submitted. */
  taken?: number;
}

export interface LoanMoney {
  date: string;
  method: 'bank' | 'cash';
  bankAccountId?: string;
  reference: string;
  by: string;
}

/** HR-08: a loan or salary advance, repaid from payroll or directly. */
export interface EmployeeLoan {
  id: string;
  employeeId: string;
  amount: number;
  monthly: number;
  month: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'active';
  by: string;
  at: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
  disbursed?: LoanMoney;
  repayments: (LoanMoney & { id: number; amount: number })[];
  reschedule?: { monthly: number; month: string; reason: string; by: string; at: string };
  balance?: number;
}

/** HR-02 / HR-13: one payment of a run: a WPS or bank batch, a cash sheet or a cheque (paid once it clears). */
export interface PayrollBatch {
  id: string;
  runId: string;
  method: PayMethod;
  lines?: { employeeId: string; amount: number }[];
  total: number;
  date: string;
  bankAccountId?: string;
  reference: string;
  proof?: PaymentProof;
  status: 'paid' | 'issued' | 'bounced';
  clearedAt?: string;
  by: string;
}

/** The company's pay rules. Neutral until HR confirms them; none is the law's answer. */
export interface PayPolicy {
  confirmed: boolean;
  /** In the order payroll takes them. */
  deductionTypes: { id: string; name: L }[];
  /** The most a month takes, as a share of the gross pay; 0 for no cap. */
  deductionCapPercent: number;
  loansEnabled: boolean;
  /** 0 for no limit. */
  loanMaxMonths: number;
  eosEnabled: boolean;
  /** Days of basic pay for each year of service up to `upTo` years; the last band has no end. */
  eosBands: { upTo: number | null; days: number }[];
  leaveEncash: boolean;
  /** HR-06: the company's vehicle costs go to the department of whoever had the vehicle, or to its project. */
  fleetCostBy: 'department' | 'project';
}

export type OtherRunKind = 'exception' | 'bonus' | 'retro' | 'final';
export const otherRunKinds: OtherRunKind[] = ['exception', 'bonus', 'retro', 'final'];
export interface RunItem {
  type: 'earning' | 'deduction';
  label: string;
  amount: number;
}

/** HR-11: one's own payslips (of runs paid in full), deductions and loans. */
export interface MyPay {
  payslips: {
    runId: string;
    month: string;
    kind: 'monthly' | OtherRunKind;
    title?: string;
    paidAt?: string;
    line: PayrollLine;
    /** A month the old system paid, imported by HR: read-only history (paidAt is then the day it was paid). */
    imported?: boolean;
    method?: string;
    reference?: string;
  }[];
  deductions: PayrollDeduction[];
  loans: EmployeeLoan[];
  loansEnabled: boolean;
  openMonth: string;
}

export interface FinalSettlement {
  employeeId: string;
  leaveDate: string;
  years: number;
  items: RunItem[];
  assets: { code: string; name: string }[];
}

export interface PayrollRun {
  id: string;
  month: string;
  /** HR-12: the month's run, or another one HR entered; missing on the month's. */
  kind?: 'monthly' | OtherRunKind;
  title?: string;
  entries?: { employeeId: string; items: RunItem[] }[];
  /** Booked as a liability when approved (older runs were booked when paid). */
  accrued?: boolean;
  payments?: PayrollBatch[];
  closedBy?: string;
  closedAt?: string;
  /** HR-12: draft (HR) → submitted → reviewed (Accounts) → approved (GM / CEO) → paid (Accounts). */
  status: 'draft' | 'submitted' | 'reviewed' | 'approved' | 'paid' | 'cancelled';
  submittedBy?: string;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** The GM's and CEO's approvals: neither approves their own line, so a run that pays both needs both. */
  approvals?: { by: string; at: string }[];
  /** The last time it was sent back to HR, and why. */
  returned?: { by: string; at: string; reason: string };
  /** One line per employee, frozen when HR submits the run (the mock's own; the API serves them as payrollLines). */
  lines?: PayrollLine[];
  /** What the run pays in total, for the approvers who do not see each employee's pay. */
  totals?: { staff: number; gross: number; deductions: number; net: number; paid?: number };
  approvedBy?: string;
  approvedAt?: string;
  postedBy?: string;
  paidAt?: string;
  /** How Accounts paid the approved run; required to mark it paid. */
  payment?: PayrollPayment;
  /** HR changes to one employee's pay for this month, entered while the run is a draft. */
  adjustments?: PayrollAdjustment[];
}

/** Extra allowances and overtime, or extra deductions, for one employee in one payroll run (AED, added to the line). */
export interface PayrollAdjustment {
  employeeId: string;
  allowances: number;
  overtime: number;
  deductions: number;
  note: string;
  by: string;
  at: string;
  /** How this month's pay is paid, when not as usual. */
  split?: PaySplit;
}

/** WPS salary file, a bank transfer, or manual (cash / cheque). */
export type PayrollPaymentMethod = 'wps' | 'bank' | 'manual';
export const payrollPaymentMethods: PayrollPaymentMethod[] = ['wps', 'bank', 'manual'];

interface PayrollPayment {
  method: PayrollPaymentMethod;
  date: string;
  reference: string;
  proof: PaymentProof;
  /** Employees paid manually (cash / cheque) in a WPS or bank run, for example with no bank account on file. */
  manualEmployeeIds?: string[];
  paidBy: string;
}

/* ---------- HR ---------- */

export interface EmployeeProfile {
  employeeId: string;
  managerId?: string;
  hireDate: string;
  birthDate: string;
  nationality: L;
  nationalId: string;
  contractType: 'permanent' | 'fixedTerm';
  contractEnd: string;
  basic: number;
  allowances: number;
  /** Leave days left, by leave type. */
  balances: Record<string, number>;
  /** HR-04: the shift from each day on, oldest first. */
  shifts?: { from: string; shiftId: string | null }[];
  /** Salary account (IBAN); without one the employee is paid manually. */
  bankIban?: string;
  components?: PayComponent[];
  paySplit?: PaySplit | null;
  /** HR-10: the last working day. */
  leaveDate?: string;
  leaveReason?: string;
  /* Contract terms of the MOHRE contract / offer letter (features/hr/contractTerms.ts). */
  /** Probation in months (0–6, UAE law); none on file for older employees. */
  probationMonths?: number;
  /** Derived: hire date + probation months (YYYY-MM-DD). */
  probationEnd?: string;
  /** Notice period in days (30 by default). */
  noticeDays?: number;
  /** MOHRE contract transaction number (e.g. ST223102870AE); HR and Accounts only. */
  mohreTransactionNo?: string;
  /** Contractual annual leave days a year; unset follows the company leave rule. */
  annualLeaveDays?: number;
  /** Weekly rest days; unset follows the company working days. */
  weeklyRestDays?: Weekday[];
  /** Non-compete after leaving, in months (0–24). */
  nonCompeteMonths?: number;
  /** Shown only: no commission or salary reads it (management has not decided whether pay depends on it). */
  salesTarget?: SalesTargetTerm;
}

export type Weekday = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface SalesTargetTerm {
  amount: number;
  period: 'monthly' | 'quarterly' | 'yearly';
}

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave';

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  source?: AttendanceSource;
  place?: 'office' | 'site' | 'warehouse' | 'field';
  /** In or out is missing: to correct, never an absence. */
  missingPunch?: boolean;
  deductionStatus?: 'notApplicable' | 'pending' | 'approved' | 'rejected';
  deductionApprovedBy?: string;
  /** Values as first recorded, kept once the record is corrected. */
  original?: AttendanceValues;
  /** HR corrections, oldest first. */
  corrections?: AttendanceCorrection[];
  /** Brought in from the old system by the table's import: history, left out of payroll and the figures. */
  migrated?: boolean;
}

export type AttendanceSource = 'manual' | 'csv' | 'excel' | 'biometric';

export interface AttendanceValues {
  status: AttendanceStatus;
  checkIn?: string;
  checkOut?: string;
}

interface AttendanceCorrection {
  at: string;
  by: string;
  reason: string;
  before: AttendanceValues;
  after: AttendanceValues;
}

/** A leave type of HR's attendance rules (types/time.ts). */
export type LeaveType = string;

export interface LeaveRequest {
  id: string;
  code: string;
  employeeId: string;
  type: LeaveType;
  from: string;
  to: string;
  days: number;
  /** 'cancelled': withdrawn by the employee (or HR) before it started; an approved one gives the days back. */
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approvalStage?: 'departmentManager' | 'hr' | 'complete';
  cancellation?: { by: string; at: string; reason?: string };
  departmentApprovedBy?: string;
  hrApprovedBy?: string;
  /** The employee's reason for the request. */
  reason?: string;
  /** How much of the pay its type kept when approved; none: all. */
  payPercent?: number;
  /** Each approval step, with the approver's comment. */
  decisions?: LeaveDecision[];
}

interface LeaveDecision {
  by: string;
  at: string;
  stage: 'departmentManager' | 'hr';
  approve: boolean;
  note?: string;
}

export type CandidateStage = 'applied' | 'screening' | 'interview' | 'offer' | 'hired' | 'rejected';
export const candidateStages: CandidateStage[] = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'];

export interface Candidate {
  id: string;
  name: L;
  position: L;
  source: string;
  rating: number;
  stage: CandidateStage;
  appliedAt: string;
  email?: string;
  phone?: string;
  notes?: string;
  /** Why HR rejected the candidate. */
  rejectionReason?: string;
  /** Brought in from the old system by the table's import. */
  migrated?: boolean;
}

export interface Evaluation {
  id: string;
  employeeId: string;
  cycle: string;
  kpis: { name: L; score: number }[];
  rating: number;
  status: 'pending' | 'completed';
  /** A past cycle brought in from the old system: read-only, left out of the current figures. */
  migrated?: boolean;
}

export type DocumentKind = 'nationalId' | 'residency' | 'passport' | 'labourCard' | 'contract' | 'offerLetter';

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  kind: DocumentKind;
  number: string;
  /** None for an offer letter (it does not expire); required for the other kinds. */
  expiry?: string;
  /** The scanned copy uploaded by HR. */
  file?: PaymentProof;
  /** When HR last renewed or replaced it. */
  updatedAt?: string;
  /** Details brought in from the old system by the table's import (no scan). */
  migrated?: boolean;
}

export interface TrainingRecord {
  id: string;
  employeeId: string;
  course: L;
  provider: string;
  date: string;
  hours: number;
  status: 'planned' | 'completed';
  /** Brought in from the old system by the table's import. */
  migrated?: boolean;
}

export type AssetKind = 'laptop' | 'vehicle' | 'tool' | 'phone' | 'other';

export interface CompanyAsset {
  id: string;
  code: string;
  kind: AssetKind;
  name: string;
  serial: string;
  employeeId?: string;
  assignedAt?: string;
  returnDue?: string;
  /** 'retired': disposed of, lost or written off; it stays in the register but cannot be assigned. */
  status: 'assigned' | 'available' | 'retired';
  purchaseDate?: string;
  notes?: string;
  retirement?: { by: string; at: string; reason: string };
  /** Brought in from the old system by the table's import. */
  migrated?: boolean;
}

/* ---------- Service ---------- */

export type TicketKind = 'ticket' | 'complaint' | 'request';
/** 'resolved': the technician finished and it awaits Customer Service; 'closed': confirmed with the customer. */
type TicketStatus3 = 'open' | 'assigned' | 'inProgress' | 'resolved' | 'closed';

/** Cover for the device on the ticket: manufacturer warranty, an active AMC, or neither. */
export type WarrantyStatus = 'inWarranty' | 'expired' | 'amc';

interface TicketClosure {
  confirmedBy: string;
  confirmedAt: string;
  /** What the customer said when Customer Service called to confirm the fix. */
  customerNote: string;
}

interface TicketEvent {
  id: string;
  time: string;
  actorId?: string;
  action: L;
}

export interface Ticket {
  id: string;
  code: string;
  kind: TicketKind;
  maintenance: 'corrective' | 'preventive';
  clientId: string;
  projectId?: string;
  system: SystemId;
  subject: L;
  priority: TicketPriority;
  status: TicketStatus3;
  techId?: string;
  openedAt: string;
  slaDue: string;
  firstResponseAt?: string;
  resolvedAt?: string;
  /** Set when Customer Service confirms with the customer; only then is the ticket closed. */
  closure?: TicketClosure;
  csat?: number;
  photos: string[];
  signature?: string;
  history: TicketEvent[];
  /** Installed device the ticket is about (serial from the project's installed devices). */
  serial?: string;
  /** Cover when the ticket was opened. */
  warranty?: WarrantyStatus;
  /** Opened from an approved AI call review. */
  callId?: string;
  /** What the customer reported, in more detail than the subject. */
  description?: L;
  /** Comments and technician visit reports, newest first. */
  notes?: TicketNote[];
  /** Set when the ticket was cancelled before it was resolved; the ticket is then closed without a fix. */
  cancellation?: { by: string; at: string; reason: string };
  /** How many times it was reopened after being resolved or closed. */
  reopenCount?: number;
  quote?: TicketQuote;
  /** Closed history brought in from the old system by the table's import. */
  migrated?: boolean;
}

/** 'comment': a remark by staff; 'visit': the technician's visit report (work done and parts used). */
export type TicketNoteKind = 'comment' | 'visit';

export interface TicketNote {
  id: string;
  kind: TicketNoteKind;
  time: string;
  authorId: string;
  text: string;
  /** Visit reports: what was done on site. */
  workDone?: string;
  /** Visit reports: parts used or replaced. */
  partsUsed?: string;
  /** The customer's person who signed at the end of the visit. */
  signedBy?: string;
}

/** 'expiring': 30 days or fewer left; 'renewed': the next term is booked and has not started yet. */
export type AmcStatus = 'active' | 'expiring' | 'expired' | 'renewed' | 'cancelled';
/** Status of one term in the history; earlier terms are 'renewed', a booked term not started yet is 'upcoming'. */
export type AmcTermStatus = AmcStatus | 'upcoming';

/** One paid period of an AMC. Days are calendar days (YYYY-MM-DD); both ends are covered. */
export interface AmcTerm {
  no: number;
  startDate: string;
  endDate: string;
  /** Calendar months; undefined for a custom end date. */
  months?: number;
  /** AED, before VAT. */
  value: number;
  visitsPerYear: number;
  /** Response SLA in hours. */
  responseHours: number;
  partsIncluded: boolean;
  createdAt: string;
  createdBy?: string;
  invoiceId?: string;
}

export interface AmcContract {
  id: string;
  code: string;
  /** Our project it maintains; absent when the client's system was installed by another company. */
  projectId?: string;
  clientId: string;
  /** For an installation we did not do: where it is, and who installed it. */
  site?: { address: string };
  installedBy?: string;
  /** Sales owner of the project, told about renewal opportunities. */
  salesOwnerId?: string;
  coverage: SystemId[];
  /** The following fields mirror the latest term. */
  visitsPerYear: number;
  responseHours: number;
  partsIncluded: boolean;
  value: number;
  currency: Currency;
  startDate: string;
  endDate: string;
  termMonths?: number;
  /** Every term, oldest first. */
  terms: AmcTerm[];
  /** Cancelled early: cover ends on `effectiveDate` and later visits are dropped. */
  cancellation?: { by: string; at: string; reason: string; effectiveDate: string };
  /** Brought in from the old system by the table's import: no visits or invoice were raised here. */
  migrated?: boolean;
}

export interface PreventiveVisit {
  id: string;
  code: string;
  amcId: string;
  clientId: string;
  engineerId: string;
  date: string;
  status: 'scheduled' | 'done';
  /** Scheduling note. */
  note?: string;
  doneBy?: string;
  doneAt?: string;
  report?: VisitReport;
  /** Every change of date with its reason, newest first. */
  moves?: { at: string; by: string; from: string; to: string; reason: string }[];
  /** A visit done under the old system, imported as the contract's history. */
  migrated?: boolean;
}

/** SRV-01: parts asked for on a ticket or a visit, and what the store handed over. */
export interface ServicePartsRequest {
  id: string;
  code: string;
  ticketId?: string;
  visitId?: string;
  status: MaterialRequestStatus;
  neededBy: string;
  requestedBy: string;
  note?: string;
  decidedBy?: string;
  decisionNote?: string;
  lines: { name: L; model: string; qty: number }[];
  issues: {
    id: string;
    code: string;
    date: string;
    by: string;
    /** Only for roles that see cost. */
    cost?: number;
    confirmed: boolean;
    lines: { name: L; model: string; qty: number }[];
  }[];
}

/** SRV-01: labour or transport spent on a ticket or a visit. */
export interface ServiceCost {
  id: string;
  ticketId?: string;
  visitId?: string;
  kind: 'labor' | 'transport';
  description: string;
  amount: number;
  by: string;
  at: string;
}

/** SRV-01: what one contract or ticket earned and cost, before VAT. */
export interface ServiceProfitRow {
  kind: 'amc' | 'ticket';
  id: string;
  code: string;
  clientId: string;
  jobs: number;
  revenue: number;
  parts: number;
  labor: number;
  transport: number;
  cost: number;
  profit: number;
  /** ACC-01, contracts only: what was invoiced, what the ledger recognised so far, and the profit on that. */
  billed?: number;
  recognized?: number;
  recognizedProfit?: number;
}

/** SRV-02: the decision on a report. */
export interface ReportReview {
  status: 'pending' | 'approved' | 'returned';
  by?: string;
  at?: string;
  reason?: string;
}

/** A material the report says was used. It is a record: stock moves only through the store. */
export interface ReportMaterial {
  name: string;
  qty: number;
}

/** The report of a preventive visit. */
export interface VisitReport {
  workDone: string;
  /** SRV-02: the visit is done either way; an unresolved fault says what is left in the findings. Missing: resolved. */
  outcome?: 'resolved' | 'unresolved';
  findings?: string;
  /** HH:MM. */
  arrivedAt: string;
  leftAt: string;
  materials: ReportMaterial[];
  photos: string[];
  signedBy: string;
  signature: string;
  review: ReportReview;
}

/** SRV-01: the price of work no warranty or contract covers. */
export interface TicketQuoteLine {
  kind: 'labor' | 'part' | 'transport';
  description: string;
  qty: number;
  unitPrice: number;
  /** What it costs us; only for roles that see cost. */
  unitCost: number;
}

export interface TicketQuote {
  code: string;
  lines: TicketQuoteLine[];
  net: number;
  vatRate: number;
  vat: number;
  total: number;
  cost: number;
  status: 'pendingApproval' | 'approved' | 'returned' | 'accepted' | 'refused' | 'waived';
  by: string;
  at: string;
  decidedBy?: string;
  decidedAt?: string;
  answeredBy?: string;
  answeredAt?: string;
  /** The last reason or answer given. */
  note?: string;
  invoiceId?: string;
}

export interface DeviceRecord {
  serial: string;
  model: string;
  name: L;
  projectId: string;
  system: SystemId;
  /** Calendar day the warranty starts: the handover date. */
  warrantyStart: string;
  warrantyMonths: number;
  /** Last covered day: start + months − 1 day. */
  warrantyEnd: string;
  /** Where the start date comes from. */
  warrantySource: WarrantySource;
  /** Claims raised against the manufacturer warranty, newest first. */
  claims?: WarrantyClaim[];
  /** STR-04: the unit that took its place, and the one it took the place of. */
  replacedBy?: string;
  replaces?: string;
  replacement?: { at: string; by: string; reason: string };
  /** Imported with the old system's warranty dates, which the project's handover does not rewrite. */
  migrated?: boolean;
}

type WarrantyClaimStatus = 'submitted' | 'approved' | 'rejected';

/** A claim on a device still under the manufacturer warranty (repair or replacement by the supplier). */
export interface WarrantyClaim {
  id: string;
  code: string;
  issue: string;
  raisedAt: string;
  raisedBy: string;
  status: WarrantyClaimStatus;
  /** Ticket the fault was reported on, when there is one. */
  ticketId?: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

/** 'certificate': signed handover certificate; 'handover': handover record; 'completion': project end date. */
export type WarrantySource = 'certificate' | 'handover' | 'completion' | 'imported';

export interface SavedReport {
  id: string;
  name: string;
  module: string;
  fields: string[];
  filterField: string;
  filterValue: string;
  groupBy: string;
  chart: 'table' | 'bar' | 'line' | 'pie';
}
