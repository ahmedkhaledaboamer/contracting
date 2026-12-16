import { z } from 'zod';
import { amount, choice, date, minText, optionalText, quantity, text } from '../../lib/validation';

export const ticketSchema = z.object({
  subject: text(),
  clientId: choice(),
  kind: z.enum(['ticket', 'complaint', 'request'], { error: 'validation.required' }),
  // Priority is set by the Maintenance Manager when assigning, not by whoever opens the ticket.
  system: choice(),
  /** Optional installed device (serial); links the ticket to its project and warranty. */
  serial: z.string(),
  /** What the customer reported, in more detail. */
  description: optionalText()
});

/** Correcting a ticket before it is resolved. Priority is only offered to the Maintenance Manager. */
export const ticketEditSchema = z.object({
  subject: text(),
  description: optionalText(),
  system: choice(),
  serial: z.string(),
  priority: z.string()
});

export const ticketCommentSchema = z.object({ text: text() });

/** The technician's visit report: findings, the work done (required) and parts used. */
export const visitReportSchema = z.object({ text: text(), workDone: text(), partsUsed: optionalText() });

/** Booking or moving a preventive visit. */
export const visitScheduleSchema = z.object({
  amcId: choice(),
  date: date(),
  engineerId: choice(),
  note: optionalText()
});

/** Moving a scheduled visit: same fields without the contract. */
export const visitRescheduleSchema = visitScheduleSchema.omit({ amcId: true }).extend({ reason: optionalText() });

/** A claim on a device under the manufacturer warranty. */
export const warrantyClaimSchema = z.object({ issue: text(), ticketId: z.string() });

/** The supplier's answer on a warranty claim. */
export const claimDecisionSchema = z.object({
  outcome: z.enum(['approved', 'rejected'], { error: 'validation.required' }),
  note: text()
});

/** Term choices on the AMC forms: calendar months, or a custom end date. */
export const amcTermChoices = ['6', '12', '24', '36', 'custom'] as const;
/** Response SLA choices in hours. */
export const amcResponseChoices = ['4', '8', '24', '48'] as const;

const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

const amcTermFields = {
  term: z.enum(amcTermChoices, { error: 'validation.required' }),
  /** Custom last covered day; only read when the term is 'custom'. */
  end: z.string(),
  visits: quantity(1, 52),
  response: z.enum(amcResponseChoices, { error: 'validation.required' }),
  parts: z.enum(['yes', 'no'], { error: 'validation.required' }),
  value: amount()
};

/** A custom term needs its end date, on or after the start (when the form has one). */
function checkEnd(v: { term: string; end: string; start?: string }, ctx: z.RefinementCtx) {
  if (v.term !== 'custom') return;
  if (!isDay(v.end)) ctx.addIssue({ code: 'custom', path: ['end'], message: 'validation.date' });
  else if (v.start && v.end < v.start)
    ctx.addIssue({ code: 'custom', path: ['end'], message: 'svc.rules.amcEndBeforeStart' });
}

/**
 * A new AMC: on one of our handed-over projects, or (`source: external`) on a system another company installed,
 * with the client, the site address and the systems covered.
 */
export const amcSchema = z
  .object({
    source: z.enum(['project', 'external']),
    projectId: optionalText(),
    clientId: optionalText(),
    siteAddress: optionalText(),
    coverage: z.array(z.string()),
    installedBy: optionalText(),
    start: date(),
    ...amcTermFields
  })
  .superRefine((v, ctx) => {
    checkEnd(v, ctx);
    const need = (path: string, message = 'validation.required') =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.source === 'project' && !v.projectId) need('projectId');
    if (v.source === 'external') {
      if (!v.clientId) need('clientId');
      if (v.siteAddress.length < 3) need('siteAddress');
      if (v.coverage.length === 0) need('coverage', 'svc.rules.amcCoverage');
    }
  });

export const amcRenewSchema = z.object(amcTermFields).superRefine((v, ctx) => checkEnd(v, ctx));

/** Correcting the current AMC term: coverage, last covered day and value. */
export const amcEditSchema = (start: string) =>
  z
    .object({
      end: date(),
      visits: quantity(1, 52),
      response: z.enum(amcResponseChoices, { error: 'validation.required' }),
      parts: z.enum(['yes', 'no'], { error: 'validation.required' }),
      value: amount(0)
    })
    .superRefine((v, ctx) => {
      if (start && v.end < start)
        ctx.addIssue({ code: 'custom', path: ['end'], message: 'svc.rules.amcEndBeforeStart' });
    });

/** Cancelling or reopening a ticket: the reason is kept in its history. */
export const ticketReasonSchema = z.object({ reason: minText(3) });

/** The customer's answer to a price, with how it was given. */
export const quoteAnswerSchema = z.object({ answer: z.enum(['accepted', 'refused']), note: minText(3) });

/** Ending an AMC early: why, and from which day. */
export const amcCancelSchema = z.object({ reason: minText(3), effectiveDate: date() });

/** An installed device: the serial number is the one on it. */
export const deviceSchema = z.object({ projectId: choice(), system: choice(), model: text(), serial: text() });

/** SRV-01: labour or transport spent on a ticket or a visit. */
export const serviceCostSchema = z.object({
  kind: z.enum(['labor', 'transport'], { error: 'validation.required' }),
  amount: amount(),
  description: text()
});
