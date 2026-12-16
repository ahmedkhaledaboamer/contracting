import { receiptFileError } from '../../utils/dataFile';
import type { UploadedFile } from '../../utils/readUpload';
import { z } from 'zod';
import {
  billVatTreatments,
  paymentMethods,
  payrollPaymentMethods,
  vatTreatments,
  type BillVatTreatment,
  type PaymentProof,
  type VatTreatment
} from '../../types/backoffice';
import { date, minText, numberText, text } from '../../lib/validation';

/** Largest proof file accepted (the mock API keeps it in memory as a data URL). */
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const PROOF_ACCEPT = 'application/pdf,image/*';

/** An uploaded proof from a `file` form field: required, and no larger than MAX_PROOF_BYTES. */
export const proofField = () =>
  z
    .string()
    .min(1, 'finance.pay.proofRequired')
    .transform((v) => JSON.parse(v) as PaymentProof)
    .refine((p) => p.size > 0 && p.dataUrl.startsWith('data:'), 'finance.pay.proofRequired')
    .refine((p) => p.size <= MAX_PROOF_BYTES, 'finance.pay.proofTooLarge');

const paymentFields = (openBalance: number) => ({
  amount: numberText({ min: 0.01, max: Math.max(0.01, openBalance) }),
  method: z.enum(paymentMethods as [string, ...string[]], { error: 'validation.required' }),
  reference: text()
});

/** FIN-07: the cheque's number, bank and date, required when paid by cheque. */
const chequeFields = {
  chequeNumber: z.string().trim().default(''),
  chequeBank: z.string().trim().default(''),
  chequeDue: z.string().default(''),
  replacesId: z.string().default('')
};

function requireCheque(
  v: { method: string; chequeNumber: string; chequeBank: string; chequeDue: string },
  ctx: z.RefinementCtx
) {
  if (v.method !== 'cheque') return;
  (['chequeNumber', 'chequeBank', 'chequeDue'] as const)
    .filter((name) => !v[name])
    .forEach((name) => ctx.addIssue({ code: 'custom', path: [name], message: 'validation.required' }));
}

/** A manual payment against an invoice: more than zero, no more than what is still open, with uploaded proof. */
export const invoicePaymentSchema = (openBalance: number) =>
  z.object({ ...paymentFields(openBalance), ...chequeFields, proof: proofField() }).superRefine(requireCheque);
export type InvoicePaymentValues = z.output<ReturnType<typeof invoicePaymentSchema>> & {
  clientId?: string;
  projectId?: string;
};

/** FIN-06: money from a customer with no invoice yet. */
export const advanceSchema = z
  .object({
    ...paymentFields(Number.MAX_SAFE_INTEGER),
    clientId: z.string().min(1, 'validation.required'),
    projectId: z.string().default(''),
    ...chequeFields,
    proof: proofField()
  })
  .superRefine(requireCheque);

/** FIN-06: putting part of an advance on one of the customer's invoices. */
export const allocateSchema = (left: number) =>
  z.object({ invoiceId: z.string().min(1, 'validation.required'), amount: numberText({ min: 0.01, max: left }) });

/** FIN-07: why the bank returned a cheque. */
export const chequeReasonSchema = z.object({ reason: minText(3) });

/** Verifying a receipt: the proof when it has none yet, and what the card company kept of a card receipt. */
export const verifyReceiptSchema = (needsProof: boolean, amount: number) =>
  z.object({
    proof: needsProof
      ? proofField()
      : z
          .string()
          .optional()
          .transform(() => undefined),
    fee: z
      .string()
      .default('')
      .transform((v) => (v.trim() ? Number(v) : 0))
      .refine((n) => n >= 0 && n < amount, 'finance.pay.badFee'),
    bankAccountId: z.string().optional()
  });

/** A supplier payment request: more than zero and no more than the bill's balance. Proof comes at execution. */
export const billPaymentSchema = (openBalance: number) => z.object(paymentFields(openBalance));

/** Accounts executes a GM-approved outgoing payment: how and when it was paid, with the transfer proof. */
export const executePaymentSchema = z.object({
  method: z.enum(paymentMethods as [string, ...string[]], { error: 'validation.required' }),
  reference: text(),
  date: z.string().min(1, 'validation.required'),
  bankAccountId: z.string().optional(),
  proof: proofField()
});

/** Accounts pays an HR-approved payroll run: WPS, bank transfer or manual, with date, reference and proof. */
export const payrollPaySchema = z.object({
  method: z.enum(payrollPaymentMethods as [string, ...string[]], { error: 'validation.required' }),
  date: z.string().min(1, 'validation.required'),
  reference: text(),
  proof: proofField()
});

/** ACC-06: with a tax receipt, its number, the supplier and their TRN, so the VAT inside is recovered. */
export const pettyCashSchema = z
  .object({
    employeeId: z.string().min(1, 'validation.required'),
    amount: numberText({ min: 1 }),
    category: text(),
    projectId: z.string(),
    description: text(),
    taxReceipt: z.string().default('no'),
    receiptNo: z.string().trim().default(''),
    receiptTrn: z.string().trim().default(''),
    receiptSupplier: z.string().trim().default(''),
    file: z
      .string()
      .default('')
      .transform((v) => (v ? (JSON.parse(v) as UploadedFile) : undefined))
      .superRefine((file, ctx) => {
        const message = file && receiptFileError(file.dataUrl);
        if (message) ctx.addIssue({ code: 'custom', message });
      })
  })
  .superRefine((v, ctx) => {
    if (v.taxReceipt !== 'yes') return;
    const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (!v.receiptNo) bad('receiptNo', 'validation.required');
    if (!v.receiptSupplier) bad('receiptSupplier', 'validation.required');
    if (!/^\d{15}$/.test(v.receiptTrn)) bad('receiptTrn', 'acct.err.trn');
  });

/** A supplier bill entered by Accounts: who, what for, how much (VAT included when standard-rated) and its VAT. */
export const billSchema = z
  .object({
    poId: z.string().optional(),
    supplierId: z.string(),
    projectId: z.string(),
    reference: text(),
    amount: numberText({ min: 0.01 }),
    issueDate: z.string().min(1, 'validation.required'),
    dueDays: numberText({ min: 0, max: 365 }),
    // PRC-05: a supplier's invoice may also be an import under the reverse charge.
    vatTreatment: z.enum(billVatTreatments as [BillVatTreatment, ...BillVatTreatment[]], {
      error: 'validation.required'
    })
  })
  .refine((v) => v.poId || v.supplierId, { path: ['supplierId'], message: 'validation.required' });

/** Correcting a draft invoice: a due date (not before the issue date) and the VAT treatment. */
export const invoiceEditSchema = (issueDay: string) =>
  z.object({
    dueDate: z
      .string()
      .min(1, 'validation.required')
      .refine((v) => v >= issueDay, 'finance.inv.dueBeforeIssue'),
    vatTreatment: z.enum(vatTreatments as [VatTreatment, ...VatTreatment[]], { error: 'validation.required' })
  });

/** A credit note: more than zero, no more than the invoice's open balance (VAT included), with a reason. */
export const creditNoteSchema = (openBalance: number) =>
  z.object({
    amount: numberText({ min: 0.01, max: Math.max(0.01, openBalance) }),
    reason: text()
  });

/** FIN-08: refunding a verified receipt, or part of it; another way back than it came needs the beneficiary. */
export const refundSchema = (left: number, method: string) =>
  z
    .object({
      amount: numberText({ min: 0.01, max: Math.max(0.01, left) }),
      method: z.string().min(1, 'validation.required'),
      beneficiary: z.string().default(''),
      evidence: z
        .string()
        .optional()
        .transform((v) => (v ? proofField().parse(v) : undefined)),
      reason: text()
    })
    .refine((v) => v.method === method || v.beneficiary.trim().length >= 3, {
      path: ['beneficiary'],
      message: 'finance.refund.beneficiary'
    });

/** Sending a payroll run back needs a reason. */
export const returnReasonSchema = z.object({ reason: text() });

/** FIN-06: taking part of an advance back off an invoice. */
export const reverseAllocationSchema = z.object({
  invoiceId: z.string().min(1, 'validation.required'),
  amount: numberText({ min: 0.01 }),
  reason: minText(3)
});

/** Quick receipt: the open invoice the payment is for. */
export const pickInvoiceSchema = z.object({ invoiceId: z.string().min(1, 'validation.required') });

/** Voiding a supplier bill needs a reason. */
export const voidBillSchema = z.object({ reason: minText(3) });

/** DASH-07: retention the client holds back (more than 0%, at most 20%) and the date it falls due. */
export const retentionSchema = z
  .object({ basis: z.enum(['percent', 'amount']), value: numberText({ min: 0.01 }), releaseDate: date() })
  .refine((v) => v.basis === 'amount' || v.value <= 20, { path: ['value'], message: 'finance.ret.percentRange' });
/** FIN-09 / ACC-07: an amount up to what is left, e.g. of a retention to release. */
export const upToSchema = (max: number) => z.object({ amount: numberText({ min: 0.01, max: Math.max(0.01, max) }) });
export const writeOffSchema = (open: number) => upToSchema(open).extend({ reason: minText(3) });
export const disputeSchema = z.object({ reason: minText(3) });
export const resolveDisputeSchema = z.object({ resolution: minText(3) });

/** ACC-07: empty for none, else a number in range. */
const optionalNumber = (message: string, max: number, integer = false) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v)))
    .refine(
      (v) => v === null || (Number.isFinite(v) && v >= 0 && v <= max && (!integer || Number.isInteger(v))),
      message
    );

/** ACC-07: a customer's credit limit (empty: no limit) and payment terms in days (empty: Settings). */
export const creditTermsSchema = z.object({
  creditLimit: optionalNumber('finance.credit.badLimit', 1_000_000_000),
  paymentTermsDays: optionalNumber('finance.credit.badTerms', 365, true)
});

/** ACC-07: a payment promise on an overdue invoice: from today, up to what is open. */
export const promiseSchema = (open: number, today: string) =>
  z.object({
    date: date().refine((d) => d >= today, 'finance.promise.pastDate'),
    amount: numberText({ min: 0.01, max: Math.max(0.01, open) }),
    note: z.string().trim()
  });
