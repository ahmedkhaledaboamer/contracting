import type { PaymentMilestone } from '../../types/records';
import type { AppSettings, Sequence } from '../../data/settings';
import { formatCode } from '../../utils/recordCodes';
import { retentionError } from '../finance/retention';
import type {
  AutomationSettings,
  FinanceSettings,
  Holiday,
  IntegrationId,
  LeadScoringSettings,
  ProjectTemplate
} from '../../config/settingsDefaults';

/**
 * Checks for Settings › Approvals, Automation, Service & SLA and Finance & tax. The screens show the message as you
 * type; the API (src/mocks/opsSettingsMock.ts) refuses the same input with the same translation key.
 */

/* ---------- Approvals: default payment schedule ---------- */

export const scheduleTotal = (milestones: Pick<PaymentMilestone, 'percent'>[]) =>
  Math.round(milestones.reduce((sum, m) => sum + (Number.isFinite(m.percent) ? m.percent : 0), 0) * 100) / 100;

/** One installment or more (SAL-03), each named and above 0%, together exactly 100%. */
export function scheduleError(milestones: PaymentMilestone[]): string | null {
  if (milestones.length === 0) return 'settings.approvals.schedule.err.rows';
  if (milestones.some((m) => !m.label.en.trim() || !Number.isFinite(m.percent) || m.percent <= 0 || m.percent > 100))
    return 'settings.approvals.schedule.err.line';
  if (Math.abs(scheduleTotal(milestones) - 100) > 0.001) return 'settings.approvals.schedule.err.total';
  return null;
}

/* ---------- Automation ---------- */

/** Allowed range of each number, in days. */
export const automationLimits: Record<Exclude<keyof AutomationSettings, 'minStockDraftRequest'>, [number, number]> = {
  followUpEscalationDays: [1, 30],
  taskEscalationDays: [1, 30],
  approvalEscalationHours: [1, 240],
  ticketEscalationHours: [1, 72],
  creditNoteGmAbove: [0, 10_000_000],
  installmentReminderDaysBefore: [1, 30],
  installmentRepeatEveryDays: [1, 30],
  documentExpiryDays: [1, 180],
  contractExpiryDays: [1, 180],
  paymentLinkDays: [1, 60],
  signingLinkDays: [1, 60],
  directPurchaseLimit: [0, 100_000],
  boqWastePercent: [0, 50],
  billTolerancePercent: [0, 20],
  scoreWeightPrice: [0, 100],
  scoreWeightLead: [0, 100],
  scoreWeightRating: [0, 100],
  scoreWeightWarranty: [0, 100],
  autoApproveValue: [0, 10_000_000],
  autoApproveDiscount: [0, 100],
  autoApproveMargin: [0, 100],
  catalogDefaultMargin: [0, 200]
};

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n);

/** Three alert stages, largest first, all different. */
function stagesError(stages: number[]): string | null {
  const [min, max] = automationLimits.documentExpiryDays;
  if (stages.length !== 3 || stages.some((d) => !whole(d) || d < min || d > max))
    return 'settings.automation.err.stageRange';
  if (!(stages[0] > stages[1] && stages[1] > stages[2])) return 'settings.automation.err.stageOrder';
  return null;
}

export function automationError(input: Partial<AutomationSettings>): string | null {
  for (const [key, value] of Object.entries(input) as [keyof AutomationSettings, unknown][]) {
    if (key === 'minStockDraftRequest') {
      if (typeof value !== 'boolean') return 'settings.automation.err.range';
      continue;
    }
    if (key === 'documentExpiryDays' || key === 'contractExpiryDays') {
      const error = Array.isArray(value) ? stagesError(value as number[]) : 'settings.automation.err.stageRange';
      if (error) return error;
      continue;
    }
    const limits = automationLimits[key];
    if (!limits) return 'settings.automation.err.range';
    if (!whole(value) || value < limits[0] || value > limits[1]) return 'settings.automation.err.range';
  }
  return null;
}

/** PRC-03: the RFQ scoring weights, once saved, add up to 100. */
export function scoreWeightsError(next: Pick<AutomationSettings, ScoreWeightKey>): string | null {
  return scoreWeightKeys.reduce((s, k) => s + (next[k] ?? 0), 0) === 100 ? null : 'settings.automation.err.weights';
}

export const scoreWeightKeys = [
  'scoreWeightPrice',
  'scoreWeightLead',
  'scoreWeightRating',
  'scoreWeightWarranty'
] as const;
export type ScoreWeightKey = (typeof scoreWeightKeys)[number];

/** MKT-01: whole weights that add up to 100, hot above warm, and a sensible value and response time. */
export function leadScoringError(s: LeadScoringSettings): string | null {
  const weights = Object.values(s.weights);
  if (weights.some((n) => !whole(n) || n < 0) || weights.reduce((a, n) => a + n, 0) !== 100)
    return 'settings.leads.err.weights';
  if (!whole(s.hot) || !whole(s.warm) || s.warm < 1 || s.hot <= s.warm || s.hot > 100)
    return 'settings.leads.err.grades';
  if (!(s.highValue >= 1) || !whole(s.responseHours) || s.responseHours < 1 || s.responseHours > 720)
    return 'settings.leads.err.range';
  return null;
}

/** PRJ-01: named phases whose shares add up to 100, each waiting only for earlier ones. */
export function projectTemplatesError(templates: ProjectTemplate[]): string | null {
  if (templates.length === 0 || templates.length > 20 || new Set(templates.map((x) => x.id)).size !== templates.length)
    return 'settings.phases.err.rows';
  for (const x of templates) {
    if (!x.name.en.trim() || x.phases.length === 0 || x.phases.length > 30) return 'settings.phases.err.rows';
    if (x.phases.some((ph) => !ph.name.en.trim() || !whole(ph.share) || ph.share < 1))
      return 'settings.phases.err.phase';
    if (x.phases.some((ph, i) => ph.after.some((k) => !whole(k) || k < 0 || k >= i)))
      return 'settings.phases.err.after';
    if (x.phases.reduce((sum, ph) => sum + ph.share, 0) !== 100) return 'settings.phases.err.total';
  }
  return null;
}

/* ---------- Service & SLA ---------- */

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime());

export function holidaysError(holidays: Holiday[]): string | null {
  if (holidays.some((x) => !isDay(x.date))) return 'settings.service.holidays.err.date';
  if (holidays.some((x) => !x.name.en.trim() || !x.name.ar.trim())) return 'settings.service.holidays.err.name';
  if (new Set(holidays.map((x) => x.date)).size !== holidays.length) return 'settings.service.holidays.err.duplicate';
  return null;
}

/**
 * Saved business hours with a change on top, as the backend merges them: a day no longer worked drops its own hours.
 */
export function mergeBusinessHours(
  saved: AppSettings['businessHours'],
  input: Partial<AppSettings['businessHours']>
): AppSettings['businessHours'] {
  const merged = { ...saved, ...input };
  const days = Object.fromEntries(
    Object.entries(merged.days ?? {}).filter(([d]) => merged.weekdays.includes(Number(d)))
  ) as AppSettings['businessHours']['days'];
  return { start: merged.start, end: merged.end, weekdays: [...new Set(merged.weekdays)], days };
}

/** Business hours, working days, SLA hours, holidays and the AMC visit default. */
export function serviceError(input: Partial<AppSettings>): string | null {
  const hours = input.businessHours;
  if (hours) {
    if (!whole(hours.start) || !whole(hours.end) || hours.start < 0 || hours.end > 24 || hours.start >= hours.end)
      return 'settings.service.err.hours';
    if (hours.weekdays.length === 0 || hours.weekdays.some((d) => !whole(d) || d < 0 || d > 6))
      return 'settings.service.err.weekdays';
    // ROL-05: a working weekday may keep hours of its own (Friday 08:00–13:00), each a valid span.
    if (
      Object.values(hours.days ?? {}).some(
        (x) => !x || !whole(x.start) || !whole(x.end) || x.start < 0 || x.end > 24 || x.start >= x.end
      )
    )
      return 'settings.service.err.dayHours';
  }
  if (input.slaHours && Object.values(input.slaHours).some((h) => !whole(h) || h < 1 || h > 72))
    return 'settings.service.err.sla';
  if (input.holidays) {
    const error = holidaysError(input.holidays);
    if (error) return error;
  }
  if (input.amcVisitsPerYear !== undefined) {
    const v = input.amcVisitsPerYear;
    if (!whole(v) || v < 1 || v > 52) return 'settings.service.err.visits';
  }
  return null;
}

/* ---------- Finance & tax ---------- */

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export function financeError(input: Partial<FinanceSettings>): string | null {
  if (input.paymentMethods && !Object.values(input.paymentMethods).some(Boolean))
    return 'settings.finance.err.noMethod';
  if (input.receiptAccountIds && input.receiptAccountIds.length === 0) return 'settings.finance.err.noAccount';
  if (input.invoiceDueDays !== undefined) {
    const v = input.invoiceDueDays;
    if (!whole(v) || v < 0 || v > 180) return 'settings.finance.err.dueDays';
  }
  if (input.retentionYears !== undefined) {
    const error = retentionError(input.retentionYears);
    if (error) return error;
  }
  if (input.alertEmails && (input.alertEmails.length > 10 || !input.alertEmails.every(isEmail)))
    return 'settings.finance.err.alertEmails';
  if (input.creditControl) {
    // ACC-07: hold after 0 (off) to 365 days overdue; each provision rate 0–100%.
    const { holdOverdueDays: days, holdOverLimit, eclRates } = input.creditControl;
    if (days !== undefined && (!whole(days) || days < 0 || days > 365)) return 'settings.finance.err.creditControl';
    if (holdOverLimit !== undefined && typeof holdOverLimit !== 'boolean') return 'settings.finance.err.creditControl';
    if (eclRates && Object.values(eclRates).some((r) => typeof r !== 'number' || !(r >= 0 && r <= 100)))
      return 'settings.finance.err.creditControl';
  }
  return null;
}

/* ---------- Document numbering ---------- */

/** The next code a sequence will issue, as Settings shows it: this year's for a sequence reset every year. */
export const previewCode = (
  s: Pick<Sequence, 'prefix' | 'width' | 'yearly' | 'last'>,
  year = new Date().getFullYear()
): string => formatCode(s, s.last + 1, year);

/* ---------- Integrations ---------- */

export interface IntegrationField {
  key: string;
  /** Kept by the backend only: shown masked after save, never sent back as typed. */
  secret?: boolean;
  /** A choice from a list of providers or models. */
  options?: string[];
  /** Needed before a connection test can succeed. */
  required?: boolean;
  /** Shown, not typed: the address the provider calls (filled in by the backend). */
  readOnly?: boolean;
  /** A yes / no confirmation. */
  confirm?: boolean;
}

/** The fields each integration needs (proposal p.35), in the order shown. */
export const integrationFields: Record<IntegrationId, IntegrationField[]> = {
  paymentGateway: [
    {
      key: 'provider',
      options: ['Network International (N-Genius)', 'Telr', 'PayTabs', 'Checkout.com', 'Stripe'],
      required: true
    },
    { key: 'merchantId', required: true },
    { key: 'apiKey', secret: true, required: true },
    { key: 'webhookSecret', secret: true, required: true },
    { key: 'webhookUrl', readOnly: true }
  ],
  sms: [
    { key: 'provider', options: ['e& (Etisalat) Business SMS', 'du Bulk SMS', 'Unifonic', 'Twilio'], required: true },
    { key: 'senderId', required: true },
    { key: 'apiKey', secret: true, required: true }
  ],
  email: [
    {
      key: 'provider',
      options: ['Microsoft 365', 'Google Workspace', 'Amazon SES', 'SendGrid', 'SMTP'],
      required: true
    },
    { key: 'domain', required: true },
    { key: 'fromAddress', required: true },
    // The mail server: known for the big providers, needed for Amazon SES and SMTP. Port 587 unless given.
    { key: 'host' },
    { key: 'port' },
    { key: 'username' },
    { key: 'apiKey', secret: true, required: true }
  ],
  pbx: [
    { key: 'provider', options: ['3CX', 'Yeastar', 'Grandstream', 'Avaya', 'Cisco'], required: true },
    { key: 'serverUrl', required: true },
    { key: 'apiKey', secret: true, required: true },
    { key: 'consentAnnouncement', confirm: true, required: true }
  ],
  biometric: [
    { key: 'provider', options: ['ZKTeco', 'Suprema', 'Hikvision', 'Anviz'], required: true },
    { key: 'deviceModel', required: true },
    { key: 'deviceSerials', required: true },
    { key: 'apiKey', secret: true, required: true }
  ],
  // UAE-03 / INT-05: the Accredited Service Provider that exchanges e-invoices (PINT AE) and reports them to the FTA.
  eInvoicing: [
    { key: 'provider', required: true },
    { key: 'apiUrl', required: true },
    { key: 'participantId', required: true },
    { key: 'apiKey', secret: true, required: true }
  ]
};

/** How a stored secret is shown: never the value; the last four characters only of a long one (16+), as the API does. */
export const maskSecret = (value: string) => (!value ? '' : value.length >= 16 ? `••••${value.slice(-4)}` : '••••••••');

/** S-4: the fields a stored secret is tied to; changing one drops the secrets (they must be typed again). */
export const secretBoundTo = ['provider', 'host', 'port', 'username', 'serverUrl', 'apiUrl'];

const internalName = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|arpa)$/;

/** S-4 (SSRF): a public host name — not an IP address, "localhost" or an internal name. */
export const safeHostName = (host: string): boolean => {
  const h = host.trim().toLowerCase();
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h) && !internalName.test(h);
};

/** S-4: a provider URL — https, a public host name, port 443 (or a mail port), no user info. */
export const safeProviderUrl = (value: string): boolean => {
  try {
    const url = new URL(value.trim());
    const port = url.port ? Number(url.port) : 443;
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      safeHostName(url.hostname) &&
      [443, 465, 587, 2525].includes(port)
    );
  } catch {
    return false;
  }
};

export const isMasked = (value: string | undefined) => Boolean(value?.startsWith('••••'));

const knownMailServers = ['Microsoft 365', 'Google Workspace', 'SendGrid'];
const mailPorts = ['465', '587', '2525'];

/** Whether the mail server to connect to is known: the provider's own, or a full host name; on a mail port. */
export const mailServerKnown = (fields: Record<string, string>): boolean =>
  (knownMailServers.includes(fields.provider) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(fields.host?.trim() ?? '')) &&
  mailPorts.includes(fields.port?.trim() || '587');

/** The required fields still empty, for the connection test. */
export function missingIntegrationFields(id: IntegrationId, fields: Record<string, string>): string[] {
  return integrationFields[id]
    .filter((f) => f.required && !f.readOnly)
    .filter((f) => (f.confirm ? fields[f.key] !== 'yes' : !fields[f.key]?.trim()))
    .map((f) => f.key);
}
