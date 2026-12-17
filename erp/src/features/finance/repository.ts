import type {
  Bill,
  BillLine,
  Invoice,
  Payment,
  PaymentMethod,
  PaymentProof,
  PayrollRun,
  PettyCash
} from '../../types/backoffice';
import type { PublicLinkSummary } from '../../types/portal';
import { apiClient, createRepository, read, write } from '../../lib/api';
import type { EInvoiceDocument, EInvoiceSubmission } from './eInvoice';
import type { PaymentFileResult } from './paymentFile';
import {
  accountingKeys,
  advanceKeys,
  billKeys,
  claimKeys,
  clientKeys,
  invoiceKeys,
  paymentKeys,
  payrollKeys,
  pettyKeys,
  projectKeys,
  summaryKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type {
  BillInput,
  CreditNoteDecision,
  CreditNoteInput,
  CreditRequestAnswer,
  CreditRequestInput,
  ExecutePaymentInput,
  InvoiceUpdateInput,
  InvoiceInput,
  PaymentInput,
  RecordPaymentResult,
  RefundInput
} from '../backoffice/engine';
import type { PayrollLine } from '../../utils/finance';
import type { BoqBillingRow } from './boqBilling';
import type { CreditProvision, CreditStatus, ProvisionsView } from './creditControl';
import { payrollPartsContract } from '../hr/payContract';
import type { PayrollPaymentInput } from '../hr/payrollEngine';
import type { CashAdvance, ExpenseClaim } from '../../types/expenses';
import type { AdvanceInput, ClaimInput, MoneyInput, SettlementInput } from './advances';
import type { IssuedPdf } from '../documents/issuedPdf';

const money = [
  invoiceKeys.all,
  paymentKeys.all,
  billKeys.all,
  clientKeys.all,
  projectKeys.all,
  workflowKeys.all,
  accountingKeys.all,
  ...summaryKeys
];

export const financeContract = {
  listInvoices: read<Invoice[]>('/finance/invoices'),
  listPayments: read<Payment[]>('/finance/payments'),
  /** INT-03: the server PDF of an issued invoice or proforma, kept as issued. */
  invoicePdf: read<IssuedPdf, { id: string }>('/finance/invoices/:id/pdf'),
  /** FIN-05: an approved credit note as its own document. */
  creditNotePdf: read<IssuedPdf, { id: string; noteId: string }>('/finance/invoices/:id/credit-notes/:noteId/pdf'),
  /** FIN-05: the receipt voucher of a verified receipt, or the payment voucher of a recorded supplier payment. */
  voucherPdf: read<IssuedPdf, { id: string }>('/finance/payments/:id/voucher/pdf'),
  /** FIN-05: the refund voucher of an approved refund, by its number. */
  refundVoucherPdf: read<IssuedPdf, { id: string; code: string }>('/finance/payments/:id/refund-vouchers/:code/pdf'),
  listBills: read<Bill[]>('/finance/bills'),
  listPetty: read<PettyCash[]>('/finance/petty-cash'),
  /** ACC-06: cash advances; Accounts and management see all, everyone else their own. */
  listAdvances: read<CashAdvance[]>('/finance/advances'),
  /** ACC-06: expense claims; Accounts and management see all, everyone else their own. */
  listClaims: read<ExpenseClaim[]>('/finance/expense-claims'),
  listPayroll: read<PayrollRun[]>('/finance/payroll'),
  /** Of a run, or of a month's run. */
  payrollLines: read<PayrollLine[], { month?: string; runId?: string }>('/finance/payroll/lines'),
  /** Payment terms not invoiced yet, by project id. */
  billableTerms: read<Record<string, number[]>>('/finance/billable-terms'),
  /** FIN-03-EXT-01: each BOQ line of a project, billed and left to bill. */
  boqBillingStatus: read<BoqBillingRow[], { id: string }>('/finance/projects/:id/boq-billing'),

  /** ACC-07: each customer's credit limit, terms, exposure and credit hold (Sales: their own customers). */
  creditControl: read<CreditStatus[]>('/finance/credit-control'),
  setCreditTerms: write<CreditStatus, { id: string; creditLimit: number | null; paymentTermsDays: number | null }>(
    'PATCH',
    '/finance/clients/:id/credit',
    money
  ),
  setCreditHold: write<CreditStatus, { id: string; hold: boolean; reason: string }>(
    'POST',
    '/finance/clients/:id/credit-hold',
    money
  ),
  /** The GM lets one new contract or invoice through for a customer on hold (or, with `amount`, past its limit). */
  overrideCreditHold: write<CreditStatus, { id: string; reason: string; amount?: number }>(
    'POST',
    '/finance/clients/:id/credit-override',
    money
  ),
  addPaymentPromise: write<Invoice, { id: string; date: string; amount: number; note?: string }>(
    'POST',
    '/finance/invoices/:id/promises',
    money
  ),
  /** ACC-07: the doubtful-debt provision the aging calls for, and those posted. */
  listProvisions: read<ProvisionsView>('/finance/provisions'),
  postProvision: write<CreditProvision, void>('POST', '/finance/provisions', money),
  reverseProvision: write<CreditProvision, { id: string; reason: string }>(
    'POST',
    '/finance/provisions/:id/reverse',
    money
  ),

  createInvoice: write<Invoice, InvoiceInput>('POST', '/finance/invoices', money),
  /** FIN-10: a link to an issued invoice to share by hand on WhatsApp. */
  shareInvoice: write<PublicLinkSummary, { id: string }>('POST', '/finance/invoices/:id/share', money),
  revokeInvoiceShare: write<PublicLinkSummary, { id: string }>('POST', '/finance/invoices/:id/share/revoke', money),
  decideInvoices: write<null, { ids: string[]; approve: boolean }>('POST', '/finance/invoices/decide', money),
  /** Corrects a draft invoice (awaiting approval): due date and VAT treatment. */
  updateInvoice: write<Invoice, InvoiceUpdateInput>('PATCH', '/finance/invoices/:id', money),
  /** A credit note against an issued invoice, VAT included, with a reason; it waits for another person's approval. */
  issueCreditNote: write<Invoice, CreditNoteInput>('POST', '/finance/invoices/:id/credit-notes', money),
  /** Sales ask Accounts for a credit note; nothing changes until they answer. */
  requestCreditNote: write<Invoice, CreditRequestInput>('POST', '/finance/invoices/:id/credit-requests', money),
  answerCreditRequest: write<Invoice, CreditRequestAnswer>(
    'POST',
    '/finance/invoices/:id/credit-requests/:requestId/answer',
    money
  ),
  /** Approves or rejects a waiting credit note (never its maker); approved, it lowers the invoice and posts. */
  decideCreditNote: write<Invoice, CreditNoteDecision>(
    'POST',
    '/finance/invoices/:id/credit-notes/:noteId/decide',
    money
  ),
  /** UAE-03 / INT-05: the PINT AE document of an issued invoice (or an approved credit note), what blocks it and its sends. */
  eInvoice: read<EInvoiceDocument, { id: string; creditNoteId?: string }>('/finance/invoices/:id/e-invoice'),
  /** Sends it to the e-invoicing service provider: once, when ready and the integration is connected. */
  submitEInvoice: write<EInvoiceSubmission, { id: string; creditNoteId?: string }>(
    'POST',
    '/finance/invoices/:id/e-invoice',
    money
  ),
  /** FIN-01: the tax invoice of a proforma; it waits for another person's approval and posts nothing yet. */
  issueTaxInvoice: write<Invoice, { id: string }>('POST', '/finance/invoices/:id/tax-invoice', money),
  /** Voids an issued invoice nothing was received on, with a reason; the ledger reverses its posting. */
  voidInvoice: write<Invoice, { id: string; reason: string }>('POST', '/finance/invoices/:id/void', money),
  /** DASH-07: the retention the client holds back (percent of the total) and when it falls due. */
  setRetention: write<Invoice, { id: string; percent?: number; amount?: number; releaseDate: string }>(
    'POST',
    '/finance/invoices/:id/retention',
    money
  ),
  /** The held retention, or part of it, falls due and joins the balance owed now. */
  releaseRetention: write<Invoice, { id: string; amount?: number }>(
    'POST',
    '/finance/invoices/:id/retention/release',
    money
  ),
  /** The client disputes the invoice, with the reason; it stays receivable and is shown apart. */
  raiseDispute: write<Invoice, { id: string; reason: string }>('POST', '/finance/invoices/:id/dispute', money),
  /** How the dispute was settled. */
  resolveDispute: write<Invoice, { id: string; resolution: string }>(
    'POST',
    '/finance/invoices/:id/dispute/resolve',
    money
  ),
  /** Asks to write off the open balance or part of it, with a reason; another person decides it. */
  requestWriteOff: write<Invoice, { id: string; reason: string; amount?: number }>(
    'POST',
    '/finance/invoices/:id/write-off',
    money
  ),
  /** Approves or rejects a waiting write-off (never its requester); approved, the balance goes to bad debts. */
  decideWriteOff: write<Invoice, { id: string; approve: boolean }>(
    'POST',
    '/finance/invoices/:id/write-off/decide',
    money
  ),
  /** A supplier's invoice entered by Accounts, for a purchase order or on its own, with its VAT treatment. */
  createBill: write<Bill, BillInput>('POST', '/finance/bills', money),
  /** PRC-05: management lets an invoice that does not match its order be paid, with a reason. */
  acceptBillMatch: write<Bill, { id: string; reason: string }>('POST', '/finance/bills/:id/accept-match', money),
  /** PRC-05: the invoice's lines against its order's lines, matched line by line; an earlier acceptance lapses. */
  setBillLines: write<Bill, { id: string; lines: BillLine[] }>('PUT', '/finance/bills/:id/lines', money),
  /** Corrects a bill Accounts entered by hand, while nothing is paid or requested on it; the ledger re-posts it. */
  updateBill: write<Bill, { id: string } & BillInput>('PATCH', '/finance/bills/:id', money),
  /** Voids a bill nothing was paid on, with a reason; the ledger reverses its posting and the history stays. */
  voidBill: write<Bill, { id: string; reason: string }>('POST', '/finance/bills/:id/void', money),
  /** A manual receipt: the uploaded proof is required. Gateway receipts come in through the portal webhook. */
  recordPayment: write<RecordPaymentResult, Omit<PaymentInput, 'by' | 'channel'>>('POST', '/finance/payments', money),
  /** Proof may be attached here when the payment was recorded without it (for example from the workflow). */
  verifyPayment: write<Payment, { id: string; proof?: PaymentProof; fee?: number; bankAccountId?: string }>(
    'POST',
    '/finance/payments/:id/verify',
    money
  ),
  /** FIN-06: puts part of a customer advance on an issued invoice; no cash moves. */
  allocatePayment: write<Payment, { id: string; invoiceId: string; amount: number }>(
    'POST',
    '/finance/payments/:id/allocate',
    money
  ),
  /** FIN-06: management takes part of an advance back off an invoice, so it can go on another. */
  reverseAllocation: write<Payment, { id: string; invoiceId: string; amount: number; reason: string }>(
    'POST',
    '/finance/payments/:id/allocations/reverse',
    money
  ),
  /** FIN-07: a cheque was deposited, or bounced (with the reason). */
  moveCheque: write<Payment, { id: string; action: 'deposit' | 'bounce'; reason?: string }>(
    'POST',
    '/finance/payments/:id/cheque',
    money
  ),
  failPayment: write<Payment, { id: string }>('POST', '/finance/payments/:id/fail', money),
  /** FIN-08: asks to return a verified receipt to the customer, with the reason; the GM decides it. */
  refundPayment: write<Payment, { id: string; reason: string } & RefundInput>(
    'POST',
    '/finance/payments/:id/refund',
    money
  ),
  /** Approves or rejects a waiting refund (never its requester); approved, the invoice balance reopens. */
  decideRefund: write<Payment, { id: string; approve: boolean }>('POST', '/finance/payments/:id/refund/decide', money),
  requestBillPayment: write<null, { id: string; amount: number; method: PaymentMethod; reference: string }>(
    'POST',
    '/finance/bills/:id/pay',
    money
  ),
  /** GM / CEO approve outgoing payments; approved ones wait for Accounts to execute them. */
  decidePayments: write<null, { ids: string[]; approve: boolean }>('POST', '/finance/payments/decide', money),
  /** Accounts pays a GM-approved outgoing payment and attaches the transfer proof. */
  executePayment: write<Payment, ExecutePaymentInput>('POST', '/finance/payments/:id/execute', money),
  /** INT-03: Accounts exports approved supplier payments as one bank payment file (ISO 20022 pain.001). */
  createPaymentFile: write<PaymentFileResult, { ids: string[] }>('POST', '/finance/payments/payment-file', money),
  addPetty: write<PettyCash, Omit<PettyCash, 'id' | 'code' | 'status' | 'date' | 'vat'>>(
    'POST',
    '/finance/petty-cash',
    [pettyKeys.all, accountingKeys.all, ...summaryKeys]
  ),
  /** Corrects a claim that is still waiting for approval. */
  updatePetty: write<PettyCash, { id: string } & Omit<PettyCash, 'id' | 'code' | 'status' | 'date' | 'vat'>>(
    'PATCH',
    '/finance/petty-cash/:id',
    [pettyKeys.all, accountingKeys.all, ...summaryKeys]
  ),
  decidePetty: write<null, { ids: string[]; approve: boolean }>('POST', '/finance/petty-cash/decide', [
    pettyKeys.all,
    accountingKeys.all,
    ...summaryKeys
  ]),
  /** ACC-06: an employee asks for a cash advance (Accounts and management may ask for someone else). */
  requestAdvance: write<CashAdvance, AdvanceInput>('POST', '/finance/advances', [advanceKeys.all, ...summaryKeys]),
  decideAdvances: write<null, { ids: string[]; approve: boolean; note?: string }>('POST', '/finance/advances/decide', [
    advanceKeys.all,
    ...summaryKeys
  ]),
  /** Accounts pays an approved advance out: Dr employee advances / Cr petty cash, cash or bank. */
  issueAdvance: write<CashAdvance, { id: string } & MoneyInput>('POST', '/finance/advances/:id/issue', [
    advanceKeys.all,
    accountingKeys.all,
    ...summaryKeys
  ]),
  /** Receipts and/or the cash returned against an issued advance, for Accounts to accept. */
  settleAdvance: write<CashAdvance, { id: string } & SettlementInput>('POST', '/finance/advances/:id/settlements', [
    advanceKeys.all
  ]),
  reviewSettlement: write<CashAdvance, { id: string; settlementId: string; approve: boolean; note?: string }>(
    'POST',
    '/finance/advances/:id/settlements/:settlementId/review',
    [advanceKeys.all, accountingKeys.all, ...summaryKeys]
  ),
  closeAdvance: write<CashAdvance, { id: string }>('POST', '/finance/advances/:id/close', [advanceKeys.all]),
  /** ACC-06: an employee claims back what they paid, with the receipts. */
  submitClaim: write<ExpenseClaim, ClaimInput>('POST', '/finance/expense-claims', [claimKeys.all, ...summaryKeys]),
  decideClaims: write<null, { ids: string[]; approve: boolean; note?: string }>(
    'POST',
    '/finance/expense-claims/decide',
    [claimKeys.all, ...summaryKeys]
  ),
  /** Accounts reimburses an approved claim: Dr the expenses / Cr petty cash, cash or bank. */
  payClaim: write<ExpenseClaim, { id: string } & MoneyInput>('POST', '/finance/expense-claims/:id/pay', [
    claimKeys.all,
    accountingKeys.all,
    ...summaryKeys
  ]),
  /** HR-12: HR submits, Accounts reviews, the GM / CEO approve (never their own line). */
  advancePayroll: write<null, { id: string }>('POST', '/finance/payroll/:id/advance', [
    payrollKeys.all,
    accountingKeys.all,
    ...summaryKeys
  ]),
  /** Sends a submitted or reviewed run back to HR, with the reason. */
  returnPayroll: write<null, { id: string; reason: string }>('POST', '/finance/payroll/:id/return', [
    payrollKeys.all,
    ...summaryKeys
  ]),
  /** Accounts pays an approved run: WPS, bank transfer or manual, with date, reference and proof. */
  payPayroll: write<PayrollRun, { id: string } & PayrollPaymentInput>('POST', '/finance/payroll/:id/pay', [
    payrollKeys.all,
    accountingKeys.all,
    ...summaryKeys
  ]),
  ...payrollPartsContract
};

export const financeRepository = createRepository(financeContract, apiClient, 'finance');
