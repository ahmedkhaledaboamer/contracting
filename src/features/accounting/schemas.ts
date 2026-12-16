import { z } from 'zod';
import { accountTypes, amcPolicies, expenseStatements, revenuePolicies } from '../../types/accounting';
import { amount, choice, date, minText, numberText, quantity, text } from '../../lib/validation';
import {
  assignableCategories,
  type AcquisitionSource,
  type FixedAssetCategory,
  type NewFixedAssetInput
} from '../../types/fixedAssets';

const money = z.number({ error: 'validation.number' }).min(0, 'validation.number');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'validation.date');

/** A journal line as sent to the API. Posting rules (balance, accounts) are checked by the engine. */
const lineInputSchema = z.object({
  accountId: z.string().min(1, 'validation.required'),
  debit: money,
  credit: money,
  memo: z.string().optional(),
  projectId: z.string().optional(),
  costCentre: z.string().optional()
});

export const entryInputSchema = z.object({
  date: isoDate,
  reference: z.string().trim().min(1, 'validation.required'),
  memo: z.string().trim().min(1, 'validation.required'),
  lines: z.array(lineInputSchema).min(2, 'acct.err.minLines'),
  attachments: z.array(z.string()).optional()
});

export const importEntriesSchema = z.object({
  entries: z
    .array(
      entryInputSchema
        .omit({ attachments: true })
        .extend({ lines: z.array(lineInputSchema.extend({ taxBase: money.optional() })).min(2, 'acct.err.minLines') })
    )
    .min(1, 'validation.required')
    .max(500, 'acct.err.importTooMany')
});

export const accountInputSchema = z.object({
  code: z.string().regex(/^\d{2,12}$/, 'acct.err.code'),
  nameEn: z.string().trim().min(2, 'validation.required'),
  nameAr: z.string().trim().min(2, 'validation.required'),
  type: z.enum(accountTypes as [string, ...string[]]),
  parentId: z.string().optional(),
  isHeader: z.boolean()
});

/** The chart-of-accounts form: text in, typed values out. */
export const accountFormSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{2,12}$/, 'acct.err.code'),
  nameEn: z.string().trim().min(2, 'validation.required'),
  nameAr: z.string().trim().min(2, 'validation.required'),
  type: z.enum(accountTypes as [string, ...string[]], { error: 'validation.required' }),
  parentId: z.string(),
  kind: z.enum(['posting', 'header'])
});

/** T-38: how an account no automatic posting uses is used; a reason unless it is cleared. */
export const accountUsageSchema = z
  .object({ kind: choice<'manual' | 'unused' | 'none'>(), reason: z.string().optional() })
  .refine((v) => v.kind === 'none' || (v.reason ?? '').trim().length >= 3, {
    path: ['reason'],
    message: 'acct.err.usageReason'
  });

/** ACC-EXT-01: where an expense account shows on the profit and loss. */
export const accountStatementSchema = z.object({
  statement: z.enum(['operating', ...expenseStatements], { error: 'validation.required' })
});

export const renameAccountSchema = z.object({ nameEn: text(), nameAr: text() });

/** UAE-02: the share of an expense account that is not deductible for Corporate Tax. */
export const corporateTaxTreatmentSchema = z.object({ disallowedPercent: numberText({ min: 0, max: 100 }) });

/** ACC-04: a company bank account. The engine checks the IBAN is not used twice. */
export const bankAccountSchema = z.object({
  nameEn: minText(2),
  nameAr: minText(2),
  bankName: minText(2),
  iban: z
    .string()
    .trim()
    .refine((v) => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(v.replace(/\s+/g, '')), 'acct.bankAcc.iban')
});
export const bankAccountEditSchema = bankAccountSchema.extend({
  active: z
    .enum(['yes', 'no'])
    .default('yes')
    .transform((v) => v === 'yes')
});
export const bankTransferSchema = z
  .object({
    fromId: choice(),
    toId: choice(),
    amount: amount(),
    date: date(),
    reference: z.string().trim().default('')
  })
  .refine((v) => v.fromId !== v.toId, { path: ['toId'], message: 'acct.bankAcc.same' });

export const statementImportSchema = z.object({
  accountId: z.string().optional(),
  fileName: z.string().trim().min(1, 'validation.required'),
  lines: z
    .array(
      z.object({
        date: isoDate,
        description: z.string(),
        reference: z.string(),
        amount: z.number().refine((n) => n !== 0, 'acct.err.zeroAmount')
      })
    )
    .min(1, 'acct.err.emptyStatement')
});

export const settingsInputSchema = z.object({
  trn: z
    .string()
    .regex(/^\d{15}$/, 'acct.err.trn')
    .optional(),
  revenuePolicy: z.enum(revenuePolicies as [string, ...string[]]).optional(),
  amcPolicy: z.enum(amcPolicies as [string, ...string[]]).optional()
});

export const trnFormSchema = z.object({
  trn: z
    .string()
    .trim()
    .regex(/^\d{15}$/, 'acct.err.trn')
});

export const reverseFormSchema = z.object({
  date: date(),
  reason: z.string().trim().min(3, 'validation.rejectReason')
});

export const reopenPeriodSchema = z.object({ reason: z.string().trim().min(3, 'validation.rejectReason') });

export const reportFilterSchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  projectId: z.string().optional()
});

/** A money cell typed by the user: blank is zero. */
const moneyText = z
  .string()
  .trim()
  .transform((v) => (v === '' ? 0 : Number(v.replace(/,/g, ''))))
  .pipe(z.number({ error: 'validation.number' }).min(0, 'acct.err.negative'));

/** The journal entry editor. Balance is checked only when posting, so an unfinished draft can be saved. */
export const entryFormSchema = z
  .object({
    date: date(),
    reference: text(),
    memo: text(),
    lines: z
      .array(
        z.object({
          accountId: z.string().min(1, 'acct.je.pickAccount'),
          projectId: z.string(),
          costCentre: z.string(),
          debit: moneyText,
          credit: moneyText,
          memo: z.string()
        })
      )
      .min(2, 'acct.err.minLines')
  })
  .superRefine((value, ctx) => {
    value.lines.forEach((line, i) => {
      if (line.debit > 0 && line.credit > 0)
        ctx.addIssue({ code: 'custom', path: ['lines', i], message: 'acct.err.bothSides' });
      if (line.debit === 0 && line.credit === 0)
        ctx.addIssue({ code: 'custom', path: ['lines', i], message: 'acct.err.emptyLine' });
    });
  });
export type EntryFormValues = z.input<typeof entryFormSchema>;

/** Straight-line depreciation settings of a fixed asset. */
export const fixedAssetSchema = z.object({
  residualValue: numberText({ min: 0 }),
  usefulLifeMonths: quantity(1, 600),
  startDate: date()
});

/** ACC-05: an addition to an asset's cost, or an impairment of it. */
export const assetChangeSchema = z.object({
  kind: z.enum(['addition', 'impairment'], { error: 'validation.required' }),
  amount: amount(),
  date: date(),
  method: z.enum(['bank', 'cash'], { error: 'validation.required' }),
  reason: minText(3)
});

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const toNumber = (v: string) => (v.trim() === '' ? NaN : Number(v));

/**
 * New fixed asset. Cost (before VAT) is required unless it comes from a linked supplier bill; buying on credit needs
 * the supplier and its invoice number; only HR asset kinds can be assignable, and only those take a custodian.
 */
export const newFixedAssetSchema = z
  .object({
    name: text(),
    category: choice<FixedAssetCategory>(),
    serial: text(),
    purchaseDate: date(),
    source: choice<AcquisitionSource>(),
    billId: z.string(),
    cost: z.string(),
    vat: z.enum(['standard', 'none'], { error: 'validation.required' }),
    supplierId: z.string(),
    reference: z.string().trim(),
    usefulLifeMonths: quantity(1, 600),
    residualValue: numberText({ min: 0 }),
    startDate: date(),
    assignable: z.enum(['yes', 'no'], { error: 'validation.required' }),
    custodianId: z.string(),
    location: z.string().trim()
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.source === 'bill') {
      if (!v.billId) issue('billId', 'finForms.asset.err.billRequired');
    } else {
      const cost = toNumber(v.cost);
      if (!(cost > 0)) issue('cost', 'validation.required');
      else if (v.residualValue >= cost) issue('residualValue', 'fixedAssets.err.values');
    }
    if (v.source === 'payables') {
      if (!v.supplierId) issue('supplierId', 'finForms.asset.err.supplierRequired');
      if (!v.reference) issue('reference', 'finForms.asset.err.referenceRequired');
    }
    if (v.assignable === 'yes' && !(assignableCategories as readonly string[]).includes(v.category))
      issue('assignable', 'finForms.asset.err.notAssignable');
    if (v.custodianId && v.assignable !== 'yes') issue('custodianId', 'finForms.asset.err.custodianNeedsHr');
    if (isDay(v.purchaseDate) && isDay(v.startDate) && v.startDate.slice(0, 7) < v.purchaseDate.slice(0, 7))
      issue('startDate', 'finForms.asset.err.startBeforePurchase');
  })
  .transform((v): NewFixedAssetInput => ({
    name: v.name,
    category: v.category,
    serial: v.serial,
    purchaseDate: v.purchaseDate,
    source: v.source,
    billId: v.source === 'bill' ? v.billId : undefined,
    cost: v.source === 'bill' ? 0 : toNumber(v.cost),
    vat: v.vat,
    supplierId: v.supplierId || undefined,
    reference: v.reference || undefined,
    usefulLifeMonths: v.usefulLifeMonths,
    residualValue: v.residualValue,
    startDate: v.startDate,
    assignable: v.assignable === 'yes',
    custodianId: v.custodianId || undefined,
    location: v.location || undefined
  }));

/** Sale or write-off of an asset: proceeds before VAT (0 for a write-off) and the reason. */
export const disposeAssetSchema = z.object({
  date: date(),
  proceeds: numberText({ min: 0 }),
  vat: z.enum(['standard', 'none'], { error: 'validation.required' }),
  method: z.enum(['bank', 'cash'], { error: 'validation.required' }),
  reason: minText(3)
});

/** Petty cash fund top-up from the bank or cash on hand. */
export const pettyTopUpSchema = z.object({
  amount: amount(),
  date: date(),
  from: z.enum(['bank', 'cashOnHand'], { error: 'validation.required' }),
  bankAccountId: z.string().optional(),
  reference: z.string().trim()
});

/** ACC-01: a budget line: twelve months, or one annual amount split evenly. */
export const budgetFormSchema = z
  .object({
    fiscalYear: z.string().regex(/^\d{4}$/, 'validation.invalid'),
    accountId: z.string().min(1, 'validation.required'),
    costCentre: z.string(),
    mode: z.enum(['annual', 'months']),
    annual: moneyText,
    m1: moneyText,
    m2: moneyText,
    m3: moneyText,
    m4: moneyText,
    m5: moneyText,
    m6: moneyText,
    m7: moneyText,
    m8: moneyText,
    m9: moneyText,
    m10: moneyText,
    m11: moneyText,
    m12: moneyText,
    note: z.string().max(500, 'validation.invalid')
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'annual' && !(v.annual > 0))
      ctx.addIssue({ code: 'custom', path: ['annual'], message: 'acct.budget.err.amounts' });
  });

export const budgetReasonSchema = z.object({
  reason: z.string().trim().min(3, 'validation.rejectReason')
});
