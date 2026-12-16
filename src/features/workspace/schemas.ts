import { z } from 'zod';
import { date, minText, optionalText } from '../../lib/validation';
import { calendarEventTypes } from '../../types/records';

export const rejectQuotationSchema = z.object({ comment: minText(3) });

const clockTime = z
  .string()
  .trim()
  .regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/, 'calendar.event.blocked.time');

/** A staff calendar event. Leave both times empty for an all-day event; an end time needs a start before it. */
export const calendarEventSchema = z
  .object({
    title: z.string().trim().min(2, 'calendar.event.blocked.title').max(120, 'calendar.event.blocked.title'),
    type: z.enum(calendarEventTypes, { error: 'validation.required' }),
    date: date(),
    start: clockTime,
    end: clockTime,
    location: z.string().trim().max(200, 'calendar.event.blocked.location'),
    attendeeIds: z.array(z.string()),
    notes: optionalText()
  })
  .superRefine((value, context) => {
    if (value.end && !value.start)
      context.addIssue({ code: 'custom', path: ['start'], message: 'calendar.event.blocked.time' });
    if (value.start && value.end && value.end <= value.start)
      context.addIssue({ code: 'custom', path: ['end'], message: 'calendar.event.blocked.endBeforeStart' });
  });
