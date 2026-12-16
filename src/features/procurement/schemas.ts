import { z } from 'zod';
import { amount, choice, date, email, minText, phone, quantity, text } from '../../lib/validation';
import { purchasePurposes, type SupplierDocumentKind } from '../../types/operations';
import { SUPPLIER_CURRENCIES, type SupplierCurrency } from '../../types/fx';

export const supplierKinds = ['material', 'service', 'both'] as const;

export const supplierSchema = z.object({
  name: text(),
  kind: z.enum(supplierKinds, { error: 'validation.required' }),
  trn: z
    .string()
    .transform((v) => v.replace(/[\s-]+/g, ''))
    .refine((v) => v === '' || /^\d{15}$/.test(v), 'proc.sup.err.trn')
    .optional(),
  category: choice(),
  country: z.enum(['AE', 'DE', 'CN'], { error: 'validation.required' }),
  /** NFR-02: the currency it invoices in. */
  currency: z.enum(SUPPLIER_CURRENCIES as [SupplierCurrency, ...SupplierCurrency[]], { error: 'validation.required' }),
  contact: text(),
  phone: phone(),
  email: email(),
  leadDays: quantity(0, 365),
  terms: choice(),
  // INT-03: the bank details the payment file pays to (optional until the supplier is paid by file).
  bankName: z.string().trim().max(100, 'validation.invalid').optional(),
  iban: z
    .string()
    .transform((v) => v.replace(/\s+/g, '').toUpperCase())
    .refine((v) => v === '' || /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v), 'proc.sup.err.iban')
    .optional(),
  swift: z
    .string()
    .transform((v) => v.replace(/\s+/g, '').toUpperCase())
    .refine((v) => v === '' || /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v), 'proc.sup.err.swift')
    .optional()
});

export const receivedQuantitySchema = (max: number) => quantity(0, max);
export const directSiteReceiptSchema = z.object({
  lines: z.array(z.object({ lineId: choice(), qty: quantity(0.01) })).min(1, 'validation.required')
});

/** A manual purchase request: project optional, at least one catalogue line, the date needed and the reason. */
export const manualPurchaseRequestSchema = z
  .object({
    projectId: z.string(),
    neededBy: date(),
    reason: minText(3),
    lines: z
      .array(z.object({ itemId: choice(), qty: z.number().int().min(1, 'proc.stock.invalidQty') }))
      .min(1, 'opsForms.pr.err.noLines'),
    purpose: z.enum(purchasePurposes),
    costCentres: z.array(z.object({ id: choice(), percent: z.number() }))
  })
  .superRefine((v, ctx) => {
    const total = v.costCentres.reduce((s, c) => s + c.percent, 0);
    const needed = !v.projectId && v.purpose !== 'stock';
    if ((needed || v.costCentres.length > 0) && Math.abs(total - 100) > 0.01)
      ctx.addIssue({ code: 'custom', path: ['costCentres'], message: 'proc.pr.err.costCentres' });
  });

export const supplierEditSchema = supplierSchema.extend({
  status: z.enum(['active', 'inactive', 'pending'], { error: 'validation.required' }),
  /** PRC-04: a high-risk supplier's orders take an extra approval step. */
  risk: z.enum(['normal', 'high'], { error: 'validation.required' })
});

/** How new bank details were verified (or why they are refused), at least three characters. */
export const supplierBankDecisionSchema = z.object({ note: minText(3) });

/** PRE-04: another bank account of a supplier. */
export const supplierAccountSchema = z.object({ bankName: z.string().trim(), iban: text(), swift: z.string().trim() });

/** PRE-04: a supplier's document; the expiry is optional. */
export const supplierDocumentSchema = z.object({
  kind: choice<SupplierDocumentKind>(),
  name: minText(2),
  number: z.string().trim(),
  expiresAt: z.union([z.literal(''), date()])
});

/** PRE-01: the supplier's price for an item. */
export const supplierPriceSchema = z.object({ model: text(), price: amount(), currency: choice(), from: date() });

export const poEtaSchema = z.object({ eta: date() });
export const poCancelSchema = z.object({ reason: minText(3) });

/** Reason for closing short or returning goods, at least three characters. */
export const supplierReturnSchema = z.object({
  reason: minText(3),
  lines: z
    .array(z.object({ lineId: z.string(), qty: z.number().int().min(0) }))
    .refine((lines) => lines.some((l) => l.qty > 0), 'finForms.supplierReturn.err.nothing')
});

/** Closing a partly delivered order short needs a reason. */
export const closeShortSchema = z.object({ reason: minText(3) });
