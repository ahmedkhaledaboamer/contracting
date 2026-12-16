import { z } from 'zod';
import { choice, date, minText, numberText, quantity, text } from '../../lib/validation';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Corrected visit times on one day (check-out may run past midnight into the next day). */
export const visitCorrectionSchema = z.object({
  date: date(),
  checkIn: z.string().regex(TIME, 'tech.field.correct.blocked.time'),
  checkOut: z.string().regex(TIME, 'tech.field.correct.blocked.time'),
  reason: minText(3)
});

/** The form has one `phase_<project id>` field per project (T-15), so other keys pass. */
export const techTaskSchema = z.looseObject({
  title: text(),
  projectId: choice(),
  assigneeId: choice(),
  priority: z.enum(['low', 'medium', 'high', 'critical'], { error: 'validation.required' }),
  due: date()
});

export const snagSchema = z.object({
  title: text(),
  projectId: choice(),
  location: text(),
  severity: choice(),
  assigneeId: choice()
});

export const siteReportNumbersSchema = z.object({
  crew: quantity(1, 100),
  hours: numberText({ min: 0.5, max: 24 })
});
/** More than the BOQ is allowed with a reason. */
export const materialRequestQuantitySchema = quantity(0, 100_000);
export const mrReasonSchema = z.object({ reason: minText(3) });

/** Editing a task: the links are optional ('' when none). */
export const techTaskEditSchema = z
  .object({
    title: text(),
    phaseId: z.string(),
    assigneeId: choice(),
    priority: z.enum(['low', 'medium', 'high', 'critical'], { error: 'validation.required' }),
    plannedStart: date(),
    due: date(),
    materialRequestId: z.string(),
    purchaseRequestId: z.string(),
    purchaseOrderId: z.string()
  })
  .refine((v) => v.due >= v.plannedStart, { path: ['due'], message: 'opsForms.task.err.dates' });

export const snagEditSchema = snagSchema.omit({ projectId: true }).extend({
  status: z.enum(['open', 'inProgress', 'resolved'], { error: 'validation.required' })
});

export const checkItemSchema = z.object({
  label: minText(3),
  mandatory: z.enum(['yes', 'no'], { error: 'validation.required' })
});
