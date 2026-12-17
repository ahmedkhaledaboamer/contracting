import { z } from 'zod';
import { choice, minText, optionalEmail, phone } from '../../lib/validation';
import { parseLocation } from '../maps/geo';

export { assignOwnerSchema as reassignSchema } from '../sales/schemas';

/** A company (B2B) gets its signing and payment links by email, so it needs one; an individual (B2C) gets SMS. */
export const clientDetailsSchema = z
  .object({
    name: minText(2),
    contact: minText(2),
    phone: phone(),
    email: optionalEmail(),
    type: z.enum(['individual', 'company'], { error: 'validation.required' }),
    cityId: choice(),
    // Company only: the contact person's job title and the company address.
    jobTitle: z.string().trim(),
    address: z.string().trim(),
    // Company only, optional: the buyer's TRN on its tax and e-invoices.
    trn: z.string().trim().optional(),
    // INT-04: the site, as coordinates or a Google Maps link.
    location: z.string().trim().optional()
  })
  .refine((v) => !v.location || parseLocation(v.location) !== null, {
    path: ['location'],
    message: 'crmForms.blocked.location'
  })
  .refine((v) => v.type !== 'company' || !v.trn || /^\d{15}$/.test(v.trn), {
    path: ['trn'],
    message: 'crmForms.blocked.trn'
  })
  .refine((v) => v.type !== 'company' || v.email !== '', { path: ['email'], message: 'lead.blocked.b2bEmail' })
  .refine((v) => v.type !== 'company' || v.jobTitle.length >= 2, {
    path: ['jobTitle'],
    message: 'lead.blocked.b2bJobTitle'
  })
  .refine((v) => v.type !== 'company' || v.address.length >= 2, {
    path: ['address'],
    message: 'lead.blocked.b2bAddress'
  });
