import type { L } from '../../types/domain';
import type { MessageTemplate, TemplateChannel, TemplateInput, TemplateUse } from '../../types/settings';

/** What each channel is used for. WhatsApp is out of scope in the proposal: companies get email, individuals SMS. */
export const templateUses: Record<TemplateChannel, TemplateUse[]> = {
  email: [
    'signingLink',
    'paymentLink',
    'installmentBefore',
    'installmentDue',
    'installmentOverdue',
    'surveyFollowUp',
    'quotationSent',
    'handoverLink',
    'ticketConfirmation',
    'amcRenewal'
  ],
  sms: [
    'signingLink',
    'paymentLink',
    'installmentBefore',
    'installmentDue',
    'installmentOverdue',
    'surveyFollowUp',
    'quotationSent',
    'handoverLink',
    'ticketConfirmation',
    'amcRenewal'
  ],
  document: ['quotationTerms', 'contractTerms', 'handoverText', 'invoiceNotes']
};

/** Variables a template can use, in the order the "Insert variable" menu lists them. */
export const templateVariables = [
  'client.name',
  'client.firstName',
  'client.phone',
  'client.email',
  'company.name',
  'agent.name',
  'agent.firstName',
  'quotation.number',
  'quotation.total',
  'contract.number',
  'contract.total',
  'installment.amount',
  'installment.dueDate',
  'link',
  'project.code',
  'project.name',
  'ticket.code',
  'ticket.subject',
  'amc.code',
  'amc.endDate',
  'warranty.months'
] as const;

const VARIABLE = /\{\{\s*([a-zA-Z]+(?:\.[a-zA-Z]+)?)\s*\}\}/g;

export interface RenderedPart {
  text: string;
  /** Set on a part that came from a variable. */
  variable?: string;
  /** The variable has no value for this record (or is not a known variable). */
  missing?: boolean;
}

export interface RenderedTemplate {
  text: string;
  parts: RenderedPart[];
  /** Variables used but empty for this record, once each, in order of first use. */
  missing: string[];
  /** Names in braces that are not variables at all (typos). */
  unknown: string[];
}

/**
 * Fills `{{variables}}` from the values given. An empty or unknown variable is kept as `{{name}}` in the text and
 * reported, so nothing is sent with a hole in it unnoticed.
 */
export function renderTemplate(body: string, values: Record<string, string | undefined>): RenderedTemplate {
  const parts: RenderedPart[] = [];
  const missing: string[] = [];
  const unknown: string[] = [];
  let last = 0;
  for (const match of body.matchAll(VARIABLE)) {
    const [raw, name] = match;
    const at = match.index;
    if (at > last) parts.push({ text: body.slice(last, at) });
    const known = (templateVariables as readonly string[]).includes(name);
    const value = known ? values[name]?.trim() : undefined;
    if (value) parts.push({ text: value, variable: name });
    else {
      parts.push({ text: raw, variable: name, missing: true });
      const list = known ? missing : unknown;
      if (!list.includes(name)) list.push(name);
    }
    last = at + raw.length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return { text: parts.map((p) => p.text).join(''), parts, missing, unknown };
}

/** The variables a text uses, once each. */
export const variablesIn = (body: string): string[] => [...new Set([...body.matchAll(VARIABLE)].map((m) => m[1]))];

/* ---------- SMS length ---------- */

const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXTENDED = '^{}\\[~]|€\f';

export interface SmsLength {
  encoding: 'gsm' | 'unicode';
  /** Characters as the network counts them (extended GSM characters count twice). */
  units: number;
  segments: number;
  /** Characters left in the last segment. */
  remaining: number;
  perSegment: number;
}

/**
 * SMS segments: GSM-7 fits 160 characters in one message and 153 per part when split; anything outside GSM-7
 * (Arabic, for one) is sent as UCS-2: 70 in one message, 67 per part.
 */
export function smsLength(text: string): SmsLength {
  const chars = [...text];
  const gsm = chars.every((c) => GSM_BASIC.includes(c) || GSM_EXTENDED.includes(c));
  const units = gsm ? chars.reduce((n, c) => n + (GSM_EXTENDED.includes(c) ? 2 : 1), 0) : text.length;
  const single = gsm ? 160 : 70;
  const multi = gsm ? 153 : 67;
  const segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi);
  const perSegment = segments > 1 ? multi : single;
  const remaining = segments === 0 ? single : segments * perSegment - units;
  return { encoding: gsm ? 'gsm' : 'unicode', units, segments, remaining, perSegment };
}

/* ---------- Choosing and saving templates ---------- */

/** The template the system uses: the active default for the channel and use, else the first active one. */
export function templateFor(
  templates: MessageTemplate[],
  channel: TemplateChannel,
  usedFor: TemplateUse
): MessageTemplate | undefined {
  const usable = templates.filter((x) => x.channel === channel && x.usedFor === usedFor && x.active);
  return usable.find((x) => x.isDefault) ?? usable[0];
}

/** Renders a template in both languages; `null` when any variable is empty, so callers can fall back. */
export function renderBoth(
  template: MessageTemplate,
  values: { en: Record<string, string | undefined>; ar: Record<string, string | undefined> }
): L | null {
  const en = renderTemplate(template.body.en, values.en);
  const ar = renderTemplate(template.body.ar || template.body.en, values.ar);
  if (en.missing.length || ar.missing.length || en.unknown.length || ar.unknown.length) return null;
  return { en: en.text, ar: ar.text };
}

function validateTemplate(input: TemplateInput): void {
  if (!input.name.trim()) throw new Error('settings.templates.err.name');
  if (!templateUses[input.channel].includes(input.usedFor)) throw new Error('settings.templates.err.use');
  if (!input.body.en.trim() && !input.body.ar.trim()) throw new Error('settings.templates.err.body');
  if (input.channel === 'email' && !(input.subject?.en.trim() || input.subject?.ar.trim()))
    throw new Error('settings.templates.err.subject');
  if (input.isDefault && !input.active) throw new Error('settings.templates.err.inactiveDefault');
}

/**
 * Saves a template into the list. Making it the default clears the default from the others of the same channel and
 * use; a use always keeps one default while it has an active template.
 */
export function upsertTemplate(templates: MessageTemplate[], saved: MessageTemplate): MessageTemplate[] {
  validateTemplate(saved);
  const exists = templates.some((x) => x.id === saved.id);
  let next = exists ? templates.map((x) => (x.id === saved.id ? saved : x)) : [...templates, saved];
  const sameUse = (x: MessageTemplate) => x.channel === saved.channel && x.usedFor === saved.usedFor;
  if (saved.isDefault) next = next.map((x) => (x.id !== saved.id && sameUse(x) ? { ...x, isDefault: false } : x));
  const group = next.filter(sameUse);
  if (!group.some((x) => x.isDefault)) {
    const first = group.find((x) => x.active);
    if (first) next = next.map((x) => (x.id === first.id ? { ...x, isDefault: true } : x));
  }
  return next;
}
