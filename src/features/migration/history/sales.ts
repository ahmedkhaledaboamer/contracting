import { systems } from '../../../config/systems';
import type { RowTools } from '../legacyRows';
import {
  clientAndProject,
  clientOf,
  compact,
  employeeField,
  normalized,
  notFuture,
  oneOf,
  type HistoryContext,
  type HistorySpec,
  type Row
} from './spec';

/*
 * Sales and pre-sales history (the backend's History/SalesHistory.php): leads with their pipeline deals, past
 * quotations, follow-ups, signed contracts and completed site surveys. All are marked migrated: they are shown in
 * their lists but left out of the pipeline, conversion and turnaround figures and the sales targets, sit outside the
 * approval flow (a quotation comes in closed and read-only), raise no hand-off or invoice and post nothing.
 *
 * A quotation, contract or survey names its enquiry in `deal` (a lead or opportunity code of the same client); without
 * one, a migrated deal is opened for it: won for an accepted quotation or a contract (in hand-over once it has a
 * project), lost for a rejected, expired or cancelled one, at survey for a survey.
 */

type SalesHistoryEntity = 'leads' | 'quotations' | 'followUps' | 'salesContracts' | 'siteSurveys';

/** What the sales records hold now (mocks/historyImport/sales.ts builds it). */
export interface SalesLookups {
  leads: { code: string; dealId: string; clientId: string }[];
  deals: { id: string; code: string; clientId: string }[];
  quotations: { id: string; code: string; clientId: string; dealId: string; contracted: boolean }[];
  /** Client contacts' phones, digits only, to link a lead to the client it already is. */
  clientPhones: { clientId: string; phone: string }[];
}

const noLookups: SalesLookups = { leads: [], deals: [], quotations: [], clientPhones: [] };
const lookups = (context: HistoryContext) => (context.sales as SalesLookups | undefined) ?? noLookups;

export const dealStages = [
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'lost',
  'handover'
] as const;
/** The closed statuses a past quotation comes in with; `accepted` reads as approved, `lost` as rejected. */
export const historyQuoteStatuses = ['approved', 'rejected', 'expired', 'cancelled'] as const;
const QUOTE_ALIASES: Record<string, string> = { accepted: 'approved', won: 'approved', lost: 'rejected' };
export const followUpChannels = ['call', 'visit', 'email'] as const;
/** What an old system may call each kind of job, compacted (lower case, no spaces or punctuation). */
const PROJECT_TYPES: Record<string, string> = {
  construction: 'construction',
  building: 'construction',
  buildingconstruction: 'construction',
  newbuild: 'construction',
  fitout: 'fitout',
  renovation: 'fitout',
  fitoutrenovation: 'fitout',
  infrastructure: 'infrastructure',
  siteworks: 'infrastructure',
  infrastructuresiteworks: 'infrastructure'
};

export const digits = (value: string) => value.replace(/\D/g, '');

/** Systems separated by ";" or ","; null when one is not a system. */
function systemsOf(value: string): string[] | null {
  const out: string[] = [];
  for (const part of value
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter(Boolean)) {
    const id = systems.find((s) => s.id.toLowerCase() === compact(part))?.id;
    if (!id) return null;
    out.push(id);
  }
  return [...new Set(out)];
}

function checkSystems(v: Row, errors: string[]) {
  const list = systemsOf(v.systems ?? '');
  if (list === null) errors.push('migration.errors.system');
  else v.systems = list.join(';');
}

function checkProjectType(v: Row, errors: string[]) {
  if (!v.projectType) return;
  const type = PROJECT_TYPES[compact(v.projectType)];
  if (type) v.projectType = type;
  else errors.push('migration.errors.projectType');
}

function whole(v: Row, field: string, errors: string[], fallback: string) {
  v[field] ||= fallback;
  const text = v[field].replace(/,/g, '');
  if (!/^\d{1,9}$/.test(text)) errors.push('migration.errors.count');
  else v[field] = String(Number(text));
}

/** A VAT rate in percent, 5 when empty. */
function vatRate(v: Row, errors: string[]) {
  v.vatRate ||= '5';
  const text = v.vatRate.replace('%', '').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(text) || Number(text) > 100) errors.push('migration.errors.vatRate');
  else v.vatRate = String(Number(text));
}

/**
 * `deal` (a lead or opportunity code) as dealId, when it is the client's; without it the row opens a migrated deal
 * on apply. Checked after the client.
 */
function dealOf(v: Row, errors: string[], context: HistoryContext) {
  if (!v.deal) return;
  const { leads, deals } = lookups(context);
  const key = normalized(v.deal);
  const lead = leads.find((l) => normalized(l.code) === key);
  const deal = lead
    ? deals.find((d) => d.id === lead.dealId)
    : deals.find((d) => normalized(d.code) === key || normalized(d.id) === key);
  if (!deal) errors.push('migration.errors.unknownDeal');
  else if (v.clientId && deal.clientId !== v.clientId) errors.push('migration.errors.dealClient');
  else {
    v.dealId = deal.id;
    v.clientId ||= deal.clientId;
  }
}

function requireClient(v: Row, errors: string[], context: HistoryContext) {
  if (!v.client) return;
  const client = clientOf(v.client, context);
  if (client) v.clientId = client.id;
  else errors.push('migration.errors.unknownClient');
}

function leadRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  // A client named in the file must exist; otherwise the lead links to the client with its phone, or becomes one.
  if (v.client) requireClient(v, errors, context);
  else if (v.phone) {
    const phone = digits(v.phone);
    const known = lookups(context).clientPhones.find((c) => phone.length >= 7 && c.phone.endsWith(phone.slice(-9)));
    if (known) v.clientId = known.clientId;
  }
  if (v.phone && !/^\+?[\d\s-]{7,}$/.test(v.phone)) errors.push('migration.errors.phone');
  if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) errors.push('migration.errors.email');
  tools.city(v, errors);
  checkProjectType(v, errors);
  checkSystems(v, errors);
  v.value ||= '0';
  tools.amount(v, 'value', errors);
  oneOf(v, 'stage', dealStages, 'new', 'migration.errors.dealStage', errors);
  employeeField(v, 'owner', errors, context);
  tools.date(v, 'createdAt', errors);
  notFuture(v, 'createdAt', errors, context);
}

function quotationRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  requireClient(v, errors, context);
  dealOf(v, errors, context);
  const issued = tools.date(v, 'issueDate', errors);
  const valid = tools.date(v, 'validUntil', errors);
  if (issued && valid && valid < issued) errors.push('migration.errors.dateOrder');
  notFuture(v, 'issueDate', errors, context);
  tools.amount(v, 'net', errors, true);
  vatRate(v, errors);
  if (v.status) v.status = QUOTE_ALIASES[compact(v.status)] ?? v.status;
  oneOf(v, 'status', historyQuoteStatuses, undefined, 'migration.errors.quoteStatus', errors);
  employeeField(v, 'owner', errors, context);
}

function followUpRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  requireClient(v, errors, context);
  dealOf(v, errors, context);
  oneOf(v, 'channel', followUpChannels, 'call', 'migration.errors.channel', errors);
  tools.date(v, 'date', errors);
  notFuture(v, 'date', errors, context);
  employeeField(v, 'owner', errors, context);
}

function contractRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  clientAndProject(v, errors, context);
  if (v.quotation) {
    const key = normalized(v.quotation);
    const quote = lookups(context).quotations.find((q) => normalized(q.code) === key);
    if (!quote) errors.push('migration.errors.unknownQuotation');
    else if (v.clientId && quote.clientId !== v.clientId) errors.push('migration.errors.quotationClient');
    else if (quote.contracted) errors.push('migration.errors.quotationHasContract');
    else {
      v.quotationId = quote.id;
      v.dealId = quote.dealId;
    }
  }
  if (!v.quotationId) dealOf(v, errors, context);
  tools.date(v, 'signedDate', errors);
  notFuture(v, 'signedDate', errors, context);
  tools.amount(v, 'value', errors, true);
  vatRate(v, errors);
  employeeField(v, 'owner', errors, context);
}

function surveyRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  requireClient(v, errors, context);
  dealOf(v, errors, context);
  employeeField(v, 'engineer', errors, context);
  tools.city(v, errors);
  checkSystems(v, errors);
  const completed = tools.date(v, 'completedDate', errors);
  const requested = tools.date(v, 'requestedDate', errors);
  if (requested && completed && completed < requested) errors.push('migration.errors.dateOrder');
  notFuture(v, 'completedDate', errors, context);
  whole(v, 'floors', errors, '1');
  v.areaSqm ||= '0';
  tools.amount(v, 'areaSqm', errors);
}

export const salesHistory: Record<SalesHistoryEntity, HistorySpec> = {
  leads: {
    template: [
      'code',
      'name',
      'client',
      'contact',
      'phone',
      'email',
      'city',
      'projectType',
      'systems',
      'value',
      'stage',
      'owner',
      'createdAt',
      'source'
    ],
    required: ['code', 'name', 'phone', 'city', 'createdAt'],
    example: [
      [
        'LD-L-0001',
        'Example Villa Owner',
        '',
        'Sam Example',
        '+971501113344',
        'villa.owner@example.com',
        'dubai',
        'fitout',
        'finishes;plumbing',
        '85000',
        'quoteSent',
        '',
        '2025-04-12',
        'Exhibition'
      ]
    ],
    roles: ['salesManager'],
    key: 'code',
    check: (v, errors, _all, context, tools) => leadRow(v, errors, context, tools)
  },
  quotations: {
    template: [
      'number',
      'client',
      'deal',
      'title',
      'issueDate',
      'validUntil',
      'net',
      'vatRate',
      'status',
      'owner',
      'reason'
    ],
    required: ['number', 'client', 'issueDate', 'net', 'status'],
    example: [
      [
        'QT-L-0001',
        'CUS-002',
        '',
        'Villa renovation (legacy)',
        '2025-05-02',
        '2025-06-01',
        '120000',
        '5',
        'rejected',
        '',
        'Client went with a lower offer'
      ]
    ],
    roles: ['salesManager'],
    key: 'number',
    check: (v, errors, _all, context, tools) => quotationRow(v, errors, context, tools)
  },
  followUps: {
    template: ['code', 'client', 'deal', 'channel', 'subject', 'date', 'owner', 'outcome'],
    required: ['code', 'client', 'subject', 'date'],
    example: [
      ['FU-L-0001', 'CUS-002', '', 'call', 'Follow-up on the quotation', '2025-05-10', '', 'Asked for a site visit']
    ],
    roles: ['salesManager'],
    key: 'code',
    check: (v, errors, _all, context, tools) => followUpRow(v, errors, context, tools)
  },
  salesContracts: {
    template: ['number', 'client', 'quotation', 'deal', 'title', 'signedDate', 'value', 'vatRate', 'project', 'owner'],
    required: ['number', 'client', 'signedDate', 'value'],
    example: [
      ['CTR-L-0001', 'CUS-002', '', '', 'Villa renovation works (legacy)', '2025-06-15', '480000', '5', '', '']
    ],
    roles: ['salesManager'],
    key: 'number',
    check: (v, errors, _all, context, tools) => contractRow(v, errors, context, tools)
  },
  siteSurveys: {
    template: [
      'code',
      'client',
      'deal',
      'title',
      'engineer',
      'city',
      'systems',
      'requestedDate',
      'completedDate',
      'floors',
      'areaSqm',
      'siteAddress',
      'notes'
    ],
    required: ['code', 'client', 'completedDate'],
    example: [
      [
        'SV-L-0001',
        'CUS-002',
        '',
        'Villa site survey (legacy)',
        '',
        'dubai',
        'finishes;plumbing',
        '2025-03-01',
        '2025-03-04',
        '2',
        '650',
        'Villa 12, Example Street',
        'Existing services and levels confirmed'
      ]
    ],
    // Pre-sales has no manager of its own: the Technical Manager, who reviews its BOQs, heads it.
    roles: ['technicalManager'],
    key: 'code',
    check: (v, errors, _all, context, tools) => surveyRow(v, errors, context, tools)
  }
};
