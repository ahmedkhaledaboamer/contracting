import { cityById } from '../../config/cities';
import { clientById, clients } from '../../data/clients';
import { contracts, leads, quotations, surveys } from '../../data/chain';
import { deals } from '../../data/deals';
import { projects } from '../../data/projects';
import { followUps } from '../../data/salesRecords';
import { nextCode } from '../../data/settings';
import { digits, type SalesLookups } from '../../features/migration/history/sales';
import type { ImportRowResult } from '../../features/migration/contracts';
import { auditSensitive } from '../../features/security/audit';
import type { Client, Deal, DealStage, ProjectType, SystemId } from '../../types/domain';
import type { FollowUpChannel, QuotationStatus } from '../../types/records';
import type { HistoryMock } from './types';

/*
 * Sales and pre-sales history in the mock (features/migration/history/sales.ts checks the rows): each record is marked
 * migrated and audited. A quotation, contract or survey without an enquiry opens a migrated deal of its own.
 */

const normalized = (value?: string) => value?.trim().toLowerCase() ?? '';
const dubaiMidnight = (day: string) => new Date(`${day}T00:00:00+04:00`).toISOString();
const list = (value: string) => (value ? (value.split(';') as SystemId[]) : []);
const round2 = (n: number) => Math.round(n * 100) / 100;
const has = (rows: { code: string }[], code: string) => rows.some((r) => normalized(r.code) === normalized(code));

function lookups(): SalesLookups {
  return {
    leads: leads.map((l) => ({ code: l.code, dealId: l.dealId, clientId: l.clientId })),
    deals: deals.map((d) => ({ id: d.id, code: d.code, clientId: d.clientId })),
    quotations: quotations.map((q) => ({
      id: q.id,
      code: q.code,
      clientId: q.clientId,
      dealId: q.dealId,
      contracted: contracts.some((c) => c.quotationId === q.id)
    })),
    clientPhones: clients.flatMap((c) => c.contacts.map((x) => ({ clientId: c.id, phone: digits(x.phone ?? '') })))
  };
}

/** The deal a history record belongs to when the file named none: migrated, so no pipeline figure counts it. */
function historyDeal(
  key: string,
  input: { clientId: string; ownerId: string; stage: DealStage; title: string; value: number; at: string }
): Deal {
  const client = clientById[input.clientId];
  const deal: Deal = {
    id: `dl-import-${key}`,
    code: nextCode('opportunity'),
    title: { en: input.title, ar: input.title },
    clientId: input.clientId,
    ownerId: input.ownerId,
    stage: input.stage,
    value: input.value,
    currency: 'AED',
    systems: [...(client?.systems ?? [])],
    campaignId: '',
    score: 0,
    createdAt: input.at,
    expectedClose: input.at,
    daysInStage: 0,
    migrated: true
  };
  deals.push(deal);
  return deal;
}

const ownerOf = (v: Record<string, string>, clientId: string) => v.ownerId || clientById[clientId]?.ownerId || '';

function importLead({ values: v }: ImportRowResult, actorId: string) {
  if (has(leads, v.code)) return;
  const phone = digits(v.phone);
  let client =
    clientById[v.clientId] ??
    clients.find((c) => c.contacts.some((x) => phone.length >= 7 && digits(x.phone ?? '').endsWith(phone.slice(-9))));
  const at = dubaiMidnight(v.createdAt);
  const name = { en: v.name, ar: v.name };
  const contact = v.contact || v.name;
  if (!client) {
    client = {
      id: `cl-import-${v.code}`,
      code: nextCode('customer'),
      name,
      type: 'individual',
      status: 'prospect',
      cityId: v.city,
      country: cityById[v.city]?.country ?? 'AE',
      currency: 'AED',
      ownerId: v.ownerId ?? '',
      contacts: [
        { name: { en: contact, ar: contact }, role: { en: 'Owner', ar: 'المالك' }, phone: v.phone, email: v.email }
      ],
      systems: list(v.systems),
      lifetimeValue: 0,
      outstanding: 0,
      since: at,
      lastActivity: at,
      campaignId: '',
      vat: 5
    } satisfies Client;
    clients.push(client);
    clientById[client.id] = client;
  }
  const stage = v.stage as DealStage;
  const ownerId = v.ownerId ?? '';
  const deal: Deal = {
    id: `dl-import-${v.code}`,
    code: nextCode('opportunity'),
    title: name,
    clientId: client.id,
    ownerId,
    stage,
    value: Number(v.value),
    currency: 'AED',
    systems: list(v.systems),
    projectType: (v.projectType || undefined) as ProjectType | undefined,
    campaignId: '',
    score: 0,
    createdAt: at,
    expectedClose: at,
    daysInStage: 0,
    migrated: true
  };
  deals.push(deal);
  leads.push({
    id: `ld-import-${v.code}`,
    code: v.code,
    name,
    clientId: client.id,
    dealId: deal.id,
    campaignId: '',
    contact: { en: contact, ar: contact },
    phone: v.phone,
    email: v.email,
    cityId: v.city,
    systems: deal.systems,
    projectType: deal.projectType,
    value: deal.value,
    currency: 'AED',
    ownerId,
    score: 0,
    status:
      stage === 'lost'
        ? 'disqualified'
        : ['new', 'contacted', 'meeting'].includes(stage)
          ? ownerId
            ? 'assigned'
            : 'new'
          : 'converted',
    createdAt: at,
    clientType: client.type === 'individual' ? 'individual' : 'company',
    assignmentHistory: [],
    createdBy: actorId,
    source: v.source || undefined,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a lead and its deal', v.code);
}

function importQuotation({ values: v }: ImportRowResult, actorId: string) {
  if (has(quotations, v.number)) return;
  const status = v.status as QuotationStatus;
  const net = Number(v.net);
  const rate = Number(v.vatRate);
  const at = dubaiMidnight(v.issueDate);
  const title = v.title || v.number;
  const ownerId = ownerOf(v, v.clientId);
  const dealId =
    v.dealId ||
    historyDeal(v.number, {
      clientId: v.clientId,
      ownerId,
      stage: status === 'approved' ? 'won' : 'lost',
      title,
      value: net,
      at
    }).id;
  quotations.push({
    id: `qt-import-${v.number}`,
    code: v.number,
    version: 1,
    title: { en: title, ar: title },
    clientId: v.clientId,
    dealId,
    ownerId,
    boqCode: '',
    boqVersion: 0,
    surveyCode: '',
    currency: 'AED',
    paymentSchedule: [],
    // Outside the approval flow: nobody reviews or approves a closed quotation of the old system.
    paymentReview: status === 'approved' ? 'approved' : 'draft',
    lines: [],
    items: [],
    subtotal: net,
    discount: 0,
    net,
    vat: rate,
    total: round2(net * (1 + rate / 100)),
    cost: 0,
    status,
    createdAt: at,
    validUntil: v.validUntil ? dubaiMidnight(v.validUntil) : undefined,
    rejection: status === 'rejected' && v.reason ? { en: v.reason, ar: v.reason } : undefined,
    cancellation: status === 'cancelled' ? { at, by: actorId, reason: v.reason || 'Imported' } : undefined,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a past quotation', v.number);
}

function importFollowUp({ values: v }: ImportRowResult, actorId: string) {
  if (has(followUps, v.code)) return;
  const at = dubaiMidnight(v.date);
  const ownerId = v.ownerId || actorId;
  followUps.push({
    id: `fu-import-${v.code}`,
    code: v.code,
    clientId: v.clientId,
    dealId: v.dealId ?? '',
    ownerId,
    channel: v.channel as FollowUpChannel,
    subject: { en: v.subject, ar: v.subject },
    dueDate: at,
    status: 'done',
    outcome: v.outcome || undefined,
    closedAt: at,
    closedBy: ownerId,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a past follow-up', v.code);
}

/** Signed as history: no signing link, hand-over or advance invoice follows; a project, if named, is its own. */
function importContract({ values: v }: ImportRowResult, actorId: string) {
  if (has(contracts, v.number)) return;
  const quote = quotations.find((q) => q.id === v.quotationId);
  if (quote && contracts.some((c) => c.quotationId === quote.id)) return;
  const value = Number(v.value);
  const at = dubaiMidnight(v.signedDate);
  const title = v.title || quote?.title.en || v.number;
  const ownerId = ownerOf(v, v.clientId);
  const dealId =
    v.dealId ||
    historyDeal(v.number, {
      clientId: v.clientId,
      ownerId,
      stage: v.projectId ? 'handover' : 'won',
      title,
      value,
      at
    }).id;
  contracts.push({
    id: `ct-import-${v.number}`,
    code: v.number,
    title: { en: title, ar: title },
    clientId: v.clientId,
    dealId,
    ownerId,
    quotationId: quote?.id ?? '',
    quotationCode: quote?.code ?? '',
    currency: 'AED',
    value,
    total: round2(value * (1 + Number(v.vatRate) / 100)),
    milestones: [],
    version: 1,
    pages: [],
    events: [],
    status: v.projectId ? 'converted' : 'signed',
    createdAt: at,
    signedAt: at,
    projectCode: projects.find((p) => p.id === v.projectId)?.code,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a signed contract', v.number);
}

function importSurvey({ values: v }: ImportRowResult, actorId: string) {
  if (has(surveys, v.code)) return;
  const client = clientById[v.clientId];
  const completedAt = dubaiMidnight(v.completedDate);
  const title = v.title || v.code;
  const ownerId = ownerOf(v, v.clientId);
  const dealId =
    v.dealId ||
    historyDeal(v.code, { clientId: v.clientId, ownerId, stage: 'survey', title, value: 0, at: completedAt }).id;
  surveys.push({
    id: `ss-import-${v.code}`,
    code: v.code,
    title: { en: title, ar: title },
    clientId: v.clientId,
    dealId,
    ownerId,
    engineerId: v.engineerId || actorId,
    cityId: v.city || client?.cityId || 'dubai',
    systems: v.systems ? list(v.systems) : [...(client?.systems ?? [])],
    status: 'completed',
    requestedAt: v.requestedDate ? dubaiMidnight(v.requestedDate) : completedAt,
    scheduledAt: completedAt,
    completedAt,
    floors: Number(v.floors),
    areaSqm: Number(v.areaSqm),
    points: {},
    notes: v.notes || undefined,
    siteAddress: v.siteAddress || undefined,
    migrated: true
  });
  auditSensitive(actorId, 'dataImport', 'imported a completed site survey', v.code);
}

export const salesHistoryMock: HistoryMock = {
  context: () => ({ ...lookups() }),
  known: () => ({
    leads: leads.map((l) => l.code),
    quotations: quotations.map((q) => q.code),
    followUps: followUps.map((f) => f.code),
    salesContracts: contracts.map((c) => c.code),
    siteSurveys: surveys.map((s) => s.code)
  }),
  apply: (entity, row, actorId) => {
    if (entity === 'leads') importLead(row, actorId);
    else if (entity === 'quotations') importQuotation(row, actorId);
    else if (entity === 'followUps') importFollowUp(row, actorId);
    else if (entity === 'salesContracts') importContract(row, actorId);
    else if (entity === 'siteSurveys') importSurvey(row, actorId);
    else return false;
    return true;
  }
};
