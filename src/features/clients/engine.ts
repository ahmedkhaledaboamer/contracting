import type { Client, L } from '../../types/domain';
import { cityById } from '../../config/cities';
import { clientById, clients } from '../../data/clients';
import { leads } from '../../data/chain';
import { must } from '../engineUtils';
import { normalizeEmail, normalizePhone } from '../handoff/engine';
import { parseLocation } from '../maps/geo';
import { featureOn } from '../../data/settings';

/** Client (and lead) details Sales may correct: name, main contact, phone, email, B2C / B2B and city. */
export interface ClientDetails {
  name: string;
  contact: string;
  phone: string;
  email: string;
  /** B2C (individual) or B2B (company): decides whether portal links go by SMS or email. */
  type: 'individual' | 'company';
  cityId: string;
  /** Company only: the contact person's job title and the company address. */
  jobTitle?: string;
  address?: string;
  /** Company only: its Tax Registration Number (15 digits), for tax and e-invoices. */
  trn?: string;
  /** INT-04: the site on the map, as "lat, lng" or a Google Maps link; empty clears it. */
  location?: string;
}

const PHONE = /^\+?[0-9\s]{8,16}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Keeps the stored bilingual text when the value did not change; a new value is used for both languages. */
const relabel = (current: L, next: string): L =>
  next === current.en || next === current.ar ? current : { en: next, ar: next };

/**
 * Updates a client's details and carries them to its open leads, so the lead list, the portal links (SMS for
 * individuals, email for companies) and every document read the same contact. Phone and email stay unique.
 */
export function updateClient(id: string, input: ClientDetails): Client {
  const client = must(clientById[id], 'Client');
  const name = input.name?.trim() ?? '';
  const contact = input.contact?.trim() ?? '';
  const email = input.email?.trim() ?? '';
  if (name.length < 2 || contact.length < 2) throw new Error('crmForms.blocked.name');
  if (!PHONE.test(input.phone?.trim() ?? '')) throw new Error('crmForms.blocked.phone');
  if (email && !EMAIL.test(email)) throw new Error('crmForms.blocked.email');
  if (input.type !== 'individual' && input.type !== 'company') throw new Error('crmForms.blocked.type');
  // A company (B2B) receives its signing and payment links by email, so it needs one.
  if (input.type === 'company' && !email) throw new Error('lead.blocked.b2bEmail');
  const isCompany = input.type === 'company';
  const jobTitle = input.jobTitle?.trim() ?? '';
  const address = input.address?.trim() ?? '';
  if (isCompany && jobTitle.length < 2) throw new Error('lead.blocked.b2bJobTitle');
  if (isCompany && address.length < 2) throw new Error('lead.blocked.b2bAddress');
  const trn = input.trn?.trim() ?? '';
  if (isCompany && trn && !/^\d{15}$/.test(trn)) throw new Error('crmForms.blocked.trn');
  const city = cityById[input.cityId];
  if (!city) throw new Error('crmForms.blocked.city');
  // While Settings › Features has maps off (HR-06 / INT-02) no location is kept: one sent is ignored.
  const mapsOn = featureOn('maps');
  const location = mapsOn ? parseLocation(input.location) : null;
  if (mapsOn && input.location?.trim() && !location) throw new Error('crmForms.blocked.location');
  const phone = normalizePhone(input.phone);
  const clash = clients.find(
    (c) =>
      c.id !== id &&
      c.contacts.some(
        (x) => normalizePhone(x.phone) === phone || (email && normalizeEmail(x.email) === normalizeEmail(email))
      )
  );
  if (clash) throw new Error('crmForms.blocked.duplicate');

  client.name = relabel(client.name, name);
  // Developers and hotels are companies too: keep that finer type when B2B stays B2B.
  if (input.type === 'individual' || client.type === 'individual') client.type = input.type;
  client.cityId = city.id;
  client.country = city.country;
  const main = client.contacts[0] ?? {
    name: { en: contact, ar: contact },
    role: { en: 'Owner', ar: 'المالك' },
    phone: '',
    email: ''
  };
  client.contacts = [
    {
      ...main,
      name: relabel(main.name, contact),
      // A company contact's role is their job title.
      role: isCompany ? relabel(main.role, jobTitle) : main.role,
      phone: input.phone.trim(),
      email
    },
    ...client.contacts.slice(1)
  ];
  if (isCompany) client.address = address;
  else delete client.address;
  if (isCompany && trn) client.trn = trn;
  else delete client.trn;
  // Left out of the request: the location stays as it is.
  if (mapsOn && input.location !== undefined) {
    if (location) client.location = location;
    else delete client.location;
  }
  client.lastActivity = new Date().toISOString();
  leads
    .filter((l) => l.clientId === id && l.status !== 'disqualified')
    .forEach((l) => {
      l.name = client.name;
      l.contact = client.contacts[0].name;
      l.phone = client.contacts[0].phone;
      l.email = email;
      l.cityId = city.id;
      l.clientType = input.type;
      if (isCompany) Object.assign(l, { jobTitle, address });
      else {
        delete l.jobTitle;
        delete l.address;
      }
    });
  return client;
}
