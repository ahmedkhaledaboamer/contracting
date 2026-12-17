import { productImageError } from '../../utils/dataFile';
import { MAX_LINE_MARGIN } from './catalogPricing';
import { z } from 'zod';
import type { SystemId } from '../../types/domain';
import type { UploadedFile } from '../../utils/readUpload';
import { isAllowedSurveyFile, SURVEY_ATTACHMENT_MAX_BYTES } from '../../config/surveyAttachments';
import { isAllowedSubmittalFile, SUBMITTAL_FILE_MAX_BYTES } from '../../config/submittalFiles';
import { amount, choice, date, minText, numberText, optionalText, percent, quantity, text } from '../../lib/validation';

export const rejectBoqSchema = z.object({ reason: minText(3) });

export const submittalSchema = z.object({
  title: text(),
  kind: choice(),
  system: choice(),
  clientId: choice(),
  consultantId: choice()
});

/** PRE-02: a price that may be left empty (null clears it). */
const optionalPrice = (max?: number) =>
  z
    .string()
    .trim()
    .default('')
    .pipe(z.union([z.literal('').transform(() => null), numberText({ min: 0, max })]));

export const materialSchema = z.object({
  name: text(),
  system: choice(),
  brand: text(),
  model: text(),
  unitCost: amount(),
  // PRE-03: the item code (letters, digits, dot, dash, underscore); empty keeps or leaves it.
  sku: optionalText().refine((v) => !v || /^[A-Za-z0-9._-]{1,40}$/.test(v), 'itemMaster.err.sku'),
  spec: optionalText(),
  image: z
    .string()
    .default('')
    .transform((v) => (v ? (JSON.parse(v) as UploadedFile) : undefined))
    .superRefine((file, ctx) => {
      const message = file && productImageError(file.dataUrl);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
  removeImage: z.string().default(''),
  // PRE-02: the item's other prices, kept apart from the cost (catalogPricing.ts).
  referencePrice: optionalPrice(),
  sellingPrice: optionalPrice(),
  pricingMode: z
    .enum(['', 'fixed', 'costPlus', 'custom'], { error: 'presales.pricing.mode' })
    .default('')
    .transform((v) => (v === '' ? null : v)),
  marginPercent: optionalPrice(MAX_LINE_MARGIN),
  installCost: optionalPrice(),
  programmingCost: optionalPrice(),
  effectiveDate: optionalText(),
  priceNote: optionalText()
});

/** Editing a product without seeing costs: the stored unit cost and prices are kept. */
export const materialNoCostSchema = materialSchema.omit({
  unitCost: true,
  referencePrice: true,
  sellingPrice: true,
  pricingMode: true,
  marginPercent: true,
  installCost: true,
  programmingCost: true,
  effectiveDate: true,
  priceNote: true
});

/** Quick New → Site survey: the deal, where the site is, when, and who visits. */
export const surveyRequestSchema = z.object({
  dealId: choice(),
  siteAddress: minText(5),
  date: date(),
  engineerId: choice()
});

/** Quick New → BOQ: a completed survey. */
export const startBoqSchema = z.object({ surveyId: choice() });

/** Quick New → Quotation: an approved BOQ version. */
export const generateQuotationSchema = z.object({ code: choice() });

/** A submittal drawing or document: PDF, image or DWG / DXF, up to 10 MB. */
export const submittalFileSchema = z.object({
  file: z
    .string()
    .min(1, 'surveys.attachment.missing')
    .transform((v) => JSON.parse(v) as UploadedFile)
    .refine((file) => isAllowedSubmittalFile(file.name, file.type), 'crmForms.submittalFiles.type')
    .refine((file) => file.size > 0 && file.size <= SUBMITTAL_FILE_MAX_BYTES, 'crmForms.submittalFiles.size')
});

export const surveyScheduleSchema = z.object({ date: date(), engineerId: choice() });

/** A completed survey: floors, area and the number of points for each system the client asked for. */
export const surveyResultSchema = (systems: SystemId[]) =>
  z.object({
    floors: quantity(1, 200),
    areaSqm: numberText({ min: 1 }),
    notes: optionalText(),
    ...Object.fromEntries(systems.map((s) => [s, quantity(0, 10000)]))
  });

export const boqQuantitySchema = quantity(0, 999999);
export const boqMarginSchema = percent(200);
export const boqServiceMarginSchema = percent(100);
export const boqDiscountSchema = percent(40);

/** A site photo or document from a `file` form field: an image or PDF of at most 5 MB. */
export const surveyAttachmentSchema = z.object({
  file: z
    .string()
    .min(1, 'surveys.attachment.missing')
    .transform((v) => JSON.parse(v) as UploadedFile)
    .refine((file) => isAllowedSurveyFile(file.type), 'surveys.attachment.type')
    .refine((file) => file.size > 0 && file.size <= SURVEY_ATTACHMENT_MAX_BYTES, 'surveys.attachment.size')
});
