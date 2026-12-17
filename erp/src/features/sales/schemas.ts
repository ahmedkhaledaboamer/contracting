import { z } from 'zod';
import type { SystemId } from '../../types/domain';
import {
  amount,
  choice,
  choices,
  date,
  minText,
  optionalEmail,
  optionalText,
  percent,
  phone,
  text
} from '../../lib/validation';
import { channels } from './followUpChannels';

/** Whether the systems fit the project type (unless mixed projects are allowed) is checked by the engine. */
export const leadSchema = z.object({
  name: minText(2),
  // B2B only (the dialog requires them for a company); a B2C client is their own contact.
  contact: z.string(),
  jobTitle: z.string(),
  address: z.string(),
  notes: z.string(),
  phone: phone(),
  email: optionalEmail(),
  cityId: choice(),
  campaignId: choice(),
  projectType: z.enum(['construction', 'fitout', 'infrastructure'], { error: 'validation.required' }),
  clientType: z.enum(['individual', 'company'], { error: 'validation.required' }),
  nextFollowUp: date(),
  systems: z.array(z.string()).min(1, 'validation.systems'),
  value: z.number({ error: 'validation.value' }).min(1000, 'validation.value'),
  // Empty until the Sales Manager assigns it (proposal p.8): Marketing never picks the engineer.
  ownerId: z.string()
});
export type LeadValues = z.infer<typeof leadSchema>;

export const followUpSchema = z.object({
  clientId: choice(),
  channel: z.enum(channels, { error: 'validation.required' }),
  dueDate: date(),
  subject: text()
});

/** Reschedule or change an open follow-up. */
export const followUpChangesSchema = z.object({
  channel: z.enum(channels, { error: 'validation.required' }),
  dueDate: date(),
  subject: text()
});

export const closeFollowUpSchema = z.object({ outcome: minText(3) });
/** Bulk "mark done": one outcome and an optional note for every chosen follow-up. */
export const bulkCloseFollowUpSchema = z.object({ outcome: minText(3), note: optionalText() });

export const leadFollowUpSchema = z.object({ date: date() });

/** Reopening a lost deal or cancelling a quotation needs a reason. */
export const reasonSchema = z.object({ reason: minText(3) });

export const scheduleDecisionSchema = z.object({ comment: text() });

export const assignOwnerSchema = z.object({ ownerId: choice() });

export const disqualifySchema = z.object({
  reason: choice(),
  /** A wrong number or spam is kept apart from a customer who is not a fit. */
  kind: z.enum(['unqualified', 'invalid'], { error: 'validation.required' })
});

/** A grade set by hand needs a reason; "auto" goes back to the score. */
export const rateLeadSchema = z
  .object({ grade: z.enum(['auto', 'hot', 'warm', 'cold'], { error: 'validation.required' }), reason: z.string() })
  .refine((v) => v.grade === 'auto' || v.reason.trim().length >= 3, {
    path: ['reason'],
    message: 'lead.blocked.gradeReason'
  });

export const lostReasonSchema = z.object({ reason: z.string().min(1, 'validation.lostReason'), note: optionalText() });

export const partnerSchema = z.object({
  name: text(),
  type: z.enum(['contractor', 'consultant'], { error: 'validation.required' }),
  cityId: choice(),
  contact: text(),
  phone: phone(),
  specialty: choices<SystemId>()
});

export const targetSchema = z.object({ target: amount(1) });
export const quotationDiscountSchema = percent(40);
