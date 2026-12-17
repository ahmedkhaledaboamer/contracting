'use server';

import { z } from 'zod';
import { budgetIds, budgets, emirateIds, emirates, enquiryTypeIds, enquiryTypes } from '@/content/options';

/** Fields the visitor can get wrong; each has a message in `contact.fieldErrors`. */
export type EnquiryField = 'name' | 'email' | 'phone' | 'type' | 'message' | 'consent';

/** What the form sent back, so the fields keep their values after a failed attempt. */
export type EnquiryValues = Partial<
  Record<'name' | 'company' | 'email' | 'phone' | 'type' | 'emirate' | 'budget' | 'message', string>
> & { consent?: boolean };

export type EnquiryState =
  | { status: 'idle' }
  | { status: 'invalid'; errors: EnquiryField[]; values: EnquiryValues }
  | { status: 'failed'; values: EnquiryValues }
  | { status: 'sent'; ref: string };

const fields: EnquiryField[] = ['name', 'email', 'phone', 'type', 'message', 'consent'];

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  company: z.string().trim().max(160),
  email: z.string().trim().max(200).pipe(z.email()),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{7,20}$/),
  type: z.enum(enquiryTypeIds),
  emirate: z.union([z.enum(emirateIds), z.literal('')]),
  budget: z.union([z.enum(budgetIds), z.literal('')]),
  message: z.string().trim().min(10).max(4000),
  consent: z.literal('on'),
  lang: z.enum(['en', 'ar'])
});

const uaeDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dubai',
  year: '2-digit',
  month: '2-digit',
  day: '2-digit'
});

/** ENQ-YYMMDD-XXXX (the date in the UAE): short enough to read out on the phone. */
function reference() {
  const day = uaeDay.format(new Date()).replaceAll('-', '');
  return `ENQ-${day}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

/**
 * Receives the contact form. A valid enquiry is posted as JSON to LEADS_WEBHOOK_URL (a CRM, an automation tool or
 * the ERP); in development, without that address, it is only logged. In production without it the visitor is told
 * that sending failed, so an enquiry is never silently lost.
 */
export async function sendEnquiry(_previous: EnquiryState, form: FormData): Promise<EnquiryState> {
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value : '';
  };

  // A field people never see: only bots fill it in. They get a normal-looking answer and nothing is sent.
  if (text('website')) return { status: 'sent', ref: reference() };

  const entered = {
    name: text('name'),
    company: text('company'),
    email: text('email'),
    phone: text('phone'),
    type: text('type'),
    emirate: text('emirate'),
    budget: text('budget'),
    message: text('message')
  };
  const consent = text('consent');
  const values: EnquiryValues = { ...entered, consent: consent === 'on' };

  const parsed = schema.safeParse({ ...entered, consent, lang: text('lang') });
  if (!parsed.success) {
    const errors = fields.filter((field) => parsed.error.issues.some((issue) => issue.path[0] === field));
    return errors.length ? { status: 'invalid', errors, values } : { status: 'failed', values };
  }

  const data = parsed.data;
  const ref = reference();
  const lead = {
    ref,
    receivedAt: new Date().toISOString(),
    source: 'website',
    language: data.lang,
    name: data.name,
    company: data.company || null,
    email: data.email,
    phone: data.phone,
    type: data.type,
    typeLabel: enquiryTypes[data.type].en,
    emirate: data.emirate || null,
    emirateLabel: data.emirate ? emirates[data.emirate].en : null,
    budget: data.budget || null,
    budgetLabel: data.budget ? budgets[data.budget].en : null,
    message: data.message
  };

  const hook = process.env.LEADS_WEBHOOK_URL;
  if (!hook) {
    if (process.env.NODE_ENV === 'production') {
      console.error(`[enquiry] LEADS_WEBHOOK_URL is not set: enquiry ${ref} was not delivered.`);
      return { status: 'failed', values };
    }
    console.info('[enquiry] Development mode, LEADS_WEBHOOK_URL not set. Received:', lead);
    return { status: 'sent', ref };
  }

  try {
    const response = await fetch(hook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(lead),
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    console.error(`[enquiry] Delivery of ${ref} failed:`, error);
    return { status: 'failed', values };
  }
  return { status: 'sent', ref };
}
