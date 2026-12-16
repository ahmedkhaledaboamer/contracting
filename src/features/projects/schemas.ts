import { z } from 'zod';
import { amount, choice, date, minText, numberText, optionalText, percent, quantity, text } from '../../lib/validation';
import type { DelayCause, DelayStatus } from '../../types/operations';
import { PROJECT_DOCUMENT_MAX_BYTES, PROJECT_DOCUMENT_TYPES } from '../../config/projectDocuments';
import type { UploadedFile } from '../../utils/readUpload';

export const coordinationLogSchema = z.object({
  projectId: choice(),
  kind: choice(),
  contact: text(),
  subject: text(),
  outcome: text()
});

export const milestoneSchema = z.object({ name: text(), date: date(), reason: optionalText() });
/** PRJ-03: the reason to stop or resume a project, or to change a milestone after work started. */
export const changeReasonSchema = z.object({ reason: minText(3) });

/** Stopping or resuming a project says why. */
export const statusNeedsReason = (from: string, to: string) => from !== to && (from === 'onHold' || to === 'onHold');

export const projectIssueSchema = z.object({ title: text(), kind: choice(), severity: choice() });
export const projectProgressSchema = percent(100);
export const qcRejectReasonSchema = z.object({ reason: minText(3) });
/** A technician's report of BOQ quantity installed; the Project Manager approves it before it counts. */
export const executedQtySchema = z.object({ boqItemId: choice(), qty: quantity(1, 100000), percent: percent(100) });
/** A rejection reason, or the reference to the customer's documented approval. */
export const variationDecisionSchema = z.object({ comment: minText(3) });
export const variationSchema = z.object({
  description: minText(3),
  costImpact: amount(-1000000000),
  /** PRJ-07: empty means the same as the sales value. */
  budgetImpact: z
    .string()
    .trim()
    .refine((v) => v === '' || Number.isFinite(Number(v)), 'validation.invalid')
    .optional()
    .default(''),
  timeImpactDays: quantity(0, 3650),
  scheduleChange: z.enum(['no', 'equal', 'spread']).optional().default('no')
});

/** The PM's delay record for a late task: cause, owner, corrective action and target recovery date. */
export const delayRecordSchema = z.object({
  cause: choice<DelayCause>(),
  detail: minText(3),
  ownerId: choice(),
  correctiveAction: minText(3),
  targetDate: date(),
  status: choice<DelayStatus>(),
  materialRequestId: optionalText(),
  purchaseOrderId: optionalText()
});

/** A revised cost estimate: each category in AED and the reason, kept in the version history. */
export const estimateSchema = z.object({
  material: numberText({ min: 0 }),
  labor: numberText({ min: 0 }),
  subcontract: numberText({ min: 0 }),
  other: numberText({ min: 0 }),
  reason: text()
});

/** PRJ-03: moving a phase or the project's end. */
export const scheduleChangeSchema = z.object({
  phaseId: choice(),
  direction: z.enum(['later', 'earlier']),
  days: quantity(1, 365),
  cause: choice<DelayCause>(),
  reason: minText(3)
});

/** PRJ-04: where a BOQ item is needed and its supplier's time. */
export const materialPlanSchema = z.object({ phaseId: choice(), leadDays: quantity(0, 365) });

/** Editing a project: title, planned dates and the Project Manager. */
export const projectDetailsSchema = z
  .object({ title: text(), startDate: date(), endDate: date(), pmId: choice() })
  .refine((v) => v.endDate > v.startDate, { path: ['endDate'], message: 'opsForms.project.err.dates' });

/** A project document upload: type, title (the same title is a new revision), date, optional notes and the file. */
export const projectDocumentSchema = z.object({
  type: z.enum(PROJECT_DOCUMENT_TYPES, { error: 'opsForms.doc.blocked.type' }),
  title: z.string().trim().min(2, 'opsForms.doc.blocked.title').max(120, 'opsForms.doc.blocked.title'),
  documentDate: date(),
  notes: optionalText(),
  file: z
    .string()
    .min(1, 'opsForms.doc.blocked.file')
    .transform((v) => JSON.parse(v) as UploadedFile)
    .refine((file) => file.size > 0 && file.size <= PROJECT_DOCUMENT_MAX_BYTES, 'opsForms.doc.blocked.size')
});
