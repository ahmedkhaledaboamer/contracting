import { catalog } from '../../data/catalog';
import type {
  AppNotification,
  Client,
  Deal,
  DealStage,
  DeptId,
  L,
  LostRequest,
  NotificationType,
  ProjectType,
  RoleId,
  SystemId,
  WorkflowCase
} from '../../types/domain';
import type {
  Contract,
  ContractEventType,
  ContractPage,
  FollowUp,
  Lead,
  PaymentMilestone,
  ProjectHandoff,
  Quotation,
  QuotationRevision,
  ScheduleChange,
  SiteSurvey,
  SurveyAttachment
} from '../../types/records';
import type { BoqDocument, BoqVersion } from '../../data/boq';
import {
  approvals,
  boqs,
  contractPages,
  contracts,
  leads,
  partnersFor,
  projectHandoffs,
  quotations,
  surveyEngineerFor,
  surveys
} from '../../data/chain';
import { clientById, clients } from '../../data/clients';
import { cityById } from '../../config/cities';
import { deals } from '../../data/deals';
import { nextCode } from '../../data/settings';
import { ownerFor, workflowCases } from '../../data/workflows';
import { workflowSteps } from '../../config/workflowSteps';
import { daysFromNow } from '../../lib/dates';
import { store } from '../../store';
import { pushNotification, settleApprovals } from '../../store/notificationsSlice';
import { applyDiscount, quotationFromBoq } from '../../utils/boq';
import { isBoqMaker, isQuotationMaker } from '../../utils/makerChecker';
import { boqFromSurvey } from '../../data/boqDraft';
import { stampSkus } from '../items/itemCodes';
import { createContractInvoice } from '../backoffice/engine';
import { assertMayContract, isOnHold } from '../finance/creditControl';
import { must, nextSerial } from '../engineUtils';
import { can, roles, roleOfUser } from '../../lib/permissions';
import { gateBlocker, projectGate } from './gate';
import { appSettings, automationSettings, paymentSchedule } from '../../data/settings';
import { auditSensitive } from '../security/audit';
import { projectTypeLabels, systemsByProjectType } from '../../config/projectTypes';
import { scheduleChangeRoles } from '../../config/scheduleChangeApprovers';
import { isAllowedSurveyFile, SURVEY_ATTACHMENT_MAX_BYTES } from '../../config/surveyAttachments';
import { employeeById } from '../../data/employees';
import { followUps } from '../../data/salesRecords';
import { publicLinks } from '../../data/portal';

/**
 * The Phase 1 hand-off chain. Every department action goes through here, whether it is
 * triggered from its own screen, the pipeline board or the Workflow Tracker, so a record
 * created at one step always carries its data into the next without re-entry.
 */

const STEP = { receive: 0, register: 1, survey: 2, boq: 3, quote: 4, approval: 5, contract: 6, materials: 7 } as const;

const nowIso = () => new Date().toISOString();
export const duplicateLeadAudit: { at: string; actorId: string; clientId: string; reason: string }[] = [];

export const normalizePhone = (value: string) => value.replace(/\D/g, '').replace(/^00/, '').replace(/^0+/, '');
export const normalizeEmail = (value: string) => value.trim().toLowerCase();
function duplicateClient(phone: string, email: string): Client | undefined {
  const normalizedPhone = normalizePhone(phone);
  const normalizedEmail = normalizeEmail(email);
  return clients.find((client) =>
    client.contacts.some(
      (contact) =>
        (normalizedPhone && normalizePhone(contact.phone) === normalizedPhone) ||
        (normalizedEmail && normalizeEmail(contact.email) === normalizedEmail)
    )
  );
}

const dealOf = (id: string): Deal =>
  must(
    deals.find((d) => d.id === id),
    'Deal'
  );
const clientOf = (id: string): Client => must(clientById[id], 'Client');

/** `link` opens the record the notification is about. */
function notify(type: NotificationType, dept: DeptId, title: L, body: L, link: string) {
  const item: AppNotification = { id: `n-${nextSerial()}`, type, dept, title, body, link, time: nowIso(), read: false };
  store.dispatch(pushNotification(item));
}

const enc = encodeURIComponent;
const boqLink = (code: string) => `/presales/boq/${enc(code)}`;
/** Where a quotation waits for Accounts or the GM: Approvals, opened on that quotation. */
const quotationApprovalLink = (code: string) => `/approvals?quotation=${enc(code)}`;
/** Sales follows its quotation on the quotations list, with its details open (the latest version of the code). */
const quotationLink = (code: string) => `/sales/quotations?open=${enc(code)}`;

/**
 * The actor's role. Demo users map through `roles`; other staff take the working role of their department, so a
 * second sales engineer is still treated as a sales engineer.
 */
const deptRole: Partial<Record<DeptId, RoleId>> = {
  sales: 'salesEngineer',
  marketing: 'marketingManager',
  presales: 'presalesEngineer'
};
function actorRole(actorId: string): RoleId | undefined {
  return roleOfUser(actorId) ?? deptRole[employeeById[actorId]?.dept];
}

/* ---------- workflow case ---------- */

function ensureCase(deal: Deal): WorkflowCase {
  const existing = workflowCases.find((c) => c.dealId === deal.id);
  if (existing) return existing;
  const client = clientOf(deal.clientId);
  const n = nextSerial();
  const wf: WorkflowCase = {
    id: `wf-${n}`,
    code: nextCode('workflowCase'),
    title: deal.title,
    clientId: client.id,
    dealId: deal.id,
    value: deal.value,
    currency: deal.currency,
    startedAt: nowIso(),
    health: 'onTrack',
    // Only the deal's owner is known at the start; a later step gets its person when the case reaches it.
    steps: workflowSteps.map((_, index) => ({
      index,
      status: 'pending',
      ownerId: index <= STEP.register ? deal.ownerId : ''
    }))
  };
  workflowCases.unshift(wf);
  return wf;
}

/** Codes of the records already on the chain, used to backfill a case that is opened mid-way. */
function chainCode(deal: Deal, index: number): string | undefined {
  const q = quotations.find((x) => x.dealId === deal.id);
  if (index === STEP.receive) return leads.find((x) => x.dealId === deal.id)?.code;
  if (index === STEP.register) return clientOf(deal.clientId).code;
  if (index === STEP.survey) return surveys.find((x) => x.dealId === deal.id)?.code;
  if (index === STEP.boq) return boqs.find((x) => x.dealId === deal.id)?.code;
  if (index === STEP.quote) return q?.code;
  if (index === STEP.approval) return approvals.find((x) => x.quotationId === q?.id)?.code;
  if (index === STEP.contract) return contracts.find((x) => x.dealId === deal.id)?.code;
  return undefined;
}

/** Who took a step: the person on its record (survey engineer, quotation owner, GM…), else nobody yet. */
function chainOwner(deal: Deal, index: number): string | undefined {
  if (index <= STEP.register) return deal.ownerId;
  if (index === STEP.survey) return surveys.find((x) => x.dealId === deal.id)?.engineerId;
  if (index === STEP.boq) return boqs.find((x) => x.dealId === deal.id)?.surveyBy;
  if (index === STEP.quote) return quotations.find((x) => x.dealId === deal.id)?.ownerId;
  if (index === STEP.approval) return roles.find((r) => r.id === 'gm')?.userId;
  if (index === STEP.contract) return contracts.find((x) => x.dealId === deal.id)?.ownerId ?? deal.ownerId;
  return undefined;
}

function moveCase(deal: Deal, index: number, note?: L) {
  const wf = ensureCase(deal);
  const now = nowIso();
  const client = clientOf(deal.clientId);
  wf.value = deal.value;
  wf.steps = wf.steps.map((s, i) => {
    const recordCode = chainCode(deal, i) ?? s.recordCode;
    // A step reached now gets its person: from its record, else the department's person on duty.
    const ownerId = s.ownerId || chainOwner(deal, i) || ownerFor(workflowSteps[i].dept, client, i);
    if (i < index)
      return { ...s, ownerId, status: 'done', date: s.status === 'done' ? s.date : now, recordCode, note: undefined };
    if (i === index)
      return {
        ...s,
        ownerId,
        status: 'active',
        date: now,
        recordCode: recordCode ?? (i >= STEP.materials ? nextCode(workflowSteps[i].sequence) : undefined),
        note
      };
    return { ...s, status: 'pending', date: undefined, recordCode: undefined, note: undefined, ownerId: '' };
  });
}

function setStage(deal: Deal, stage: DealStage) {
  if (deal.stage !== stage) deal.daysInStage = 0;
  deal.stage = stage;
  deal.lostReason = undefined;
}

/* ---------- Campaign → Lead ---------- */

export interface LeadInput {
  name: string;
  contact: string;
  phone: string;
  email: string;
  cityId: string;
  campaignId: string;
  systems: SystemId[];
  value: number;
  ownerId: string;
  projectType: import('../../types/domain').ProjectType;
  /** B2C (individual) or B2B (company): decides whether portal links go by SMS or email. Defaults to B2C. */
  clientType?: 'individual' | 'company';
  /** First planned contact with the lead. */
  nextFollowUp?: string;
  linkClientId?: string;
  overrideDuplicateReason?: string;
  /** B2B: the contact person's job title (required for a company). */
  jobTitle?: string;
  /** B2B: the company's address (required for a company). */
  address?: string;
  notes?: string;
  /** MKT-02: beyond the campaign. */
  source?: string;
  referredBy?: string;
  referralPercent?: number;
  utm?: Lead['utm'];
}

function attribution({ source, referredBy, referralPercent, utm }: LeadInput) {
  const links = Object.entries(utm ?? {}).filter(([, v]) => v?.trim());
  const by = referredBy?.trim();
  if (referralPercent !== undefined && !(referralPercent >= 0 && referralPercent <= 100))
    throw new Error('validation.invalid');
  return {
    ...(source?.trim() ? { source: source.trim() } : {}),
    ...(by ? { referredBy: by, ...(referralPercent === undefined ? {} : { referralPercent }) } : {}),
    ...(links.length ? { utm: Object.fromEntries(links.map(([k, v]) => [k, v?.trim()])) } : {})
  };
}

/** Roles that enter leads: Sales and Marketing staff, plus the CEO / GM. */
const leadCreators: RoleId[] = ['salesManager', 'salesEngineer', 'marketingManager', 'ceo', 'gm'];

export function captureLead(input: LeadInput, actorId = input.ownerId): { deal: Deal; lead: Lead } {
  const city = cityById[input.cityId];
  const currency = 'AED' as const;
  const creator = actorRole(actorId);
  if (!creator || !leadCreators.includes(creator)) throw new Error('lead.blocked.role');
  // The project type is chosen on the form; it is never assumed.
  if (!input.projectType) throw new Error('lead.blocked.projectType');
  // A company (B2B) receives its signing and payment links by email, so it needs one.
  const isCompany = input.clientType === 'company';
  if (isCompany && !input.email.trim()) throw new Error('lead.blocked.b2bEmail');
  // B2B: a named contact with a job title, and the company address. B2C: the person is the contact.
  if (isCompany && !input.contact.trim()) throw new Error('lead.blocked.b2bContact');
  if (isCompany && !input.jobTitle?.trim()) throw new Error('lead.blocked.b2bJobTitle');
  if (isCompany && !input.address?.trim()) throw new Error('lead.blocked.b2bAddress');
  const contactName = isCompany ? input.contact.trim() : input.contact.trim() || input.name.trim();
  const jobTitle = isCompany ? input.jobTitle?.trim() : undefined;
  const address = isCompany ? input.address?.trim() : undefined;
  const notes = input.notes?.trim() || undefined;
  // Who owns the new lead (proposal p.8, p.34): the Sales Manager assigns. A Sales Engineer's own lead is theirs;
  // Marketing and others enter it unassigned, waiting for the Sales Manager.
  const ownerId =
    creator === 'salesEngineer'
      ? actorId
      : creator === 'salesManager' || creator === 'ceo' || creator === 'gm'
        ? input.ownerId
        : '';
  input = { ...input, ownerId };
  const existing = duplicateClient(input.phone, input.email);
  const projectType = input.projectType;
  if (
    !appSettings.allowMixedProjects &&
    input.systems.some((system) => !systemsByProjectType[projectType].includes(system))
  ) {
    throw new Error('validation.projectTypeSystems');
  }
  if (input.linkClientId && existing?.id !== input.linkClientId) throw new Error('lead.duplicate.linkMismatch');
  if (existing && !input.linkClientId && !input.overrideDuplicateReason?.trim()) {
    throw new Error(`lead.duplicate:${existing.id}`);
  }
  if (existing && input.overrideDuplicateReason?.trim()) {
    const role = roleOfUser(actorId);
    if (role !== 'salesManager') throw new Error('lead.duplicate.overrideManagerOnly');
    duplicateLeadAudit.unshift({
      at: nowIso(),
      actorId,
      clientId: existing.id,
      reason: input.overrideDuplicateReason.trim()
    });
  }
  const linked = input.linkClientId ? clientById[input.linkClientId] : undefined;
  const n = clients.length + 1;
  const created: Client = {
    id: `cl-${n}`,
    code: linked ? linked.code : nextCode('customer'),
    name: { en: input.name, ar: input.name },
    type: input.clientType ?? 'individual',
    status: 'prospect',
    cityId: input.cityId,
    country: city.country,
    currency,
    ownerId: input.ownerId,
    contacts: [
      {
        name: { en: contactName, ar: contactName },
        role: jobTitle ? { en: jobTitle, ar: jobTitle } : { en: 'Owner', ar: 'المالك' },
        phone: input.phone,
        email: input.email
      }
    ],
    systems: input.systems,
    lifetimeValue: 0,
    outstanding: 0,
    since: nowIso(),
    lastActivity: nowIso(),
    campaignId: input.campaignId,
    vat: 5,
    ...(address ? { address } : {})
  };
  const client = linked ?? created;
  if (!linked) {
    clients.push(client);
    clientById[client.id] = client;
  }
  const deal: Deal = {
    id: `dl-${deals.length + 1}`,
    code: nextCode('opportunity'),
    // The client is shown beside the deal everywhere; the title names the request so the name is not repeated.
    title: enquiryTitle(input.projectType),
    clientId: client.id,
    ownerId: input.ownerId,
    stage: 'new',
    value: input.value,
    currency,
    systems: input.systems,
    projectType,
    campaignId: input.campaignId,
    score: 60,
    createdAt: nowIso(),
    expectedClose: daysFromNow(45),
    daysInStage: 0
  };
  deals.unshift(deal);
  const lead: Lead = {
    id: `ld-${leads.length + 1}`,
    code: nextCode('lead'),
    name: client.name,
    clientId: client.id,
    dealId: deal.id,
    campaignId: input.campaignId,
    contact: { en: contactName, ar: contactName },
    phone: input.phone,
    email: input.email,
    cityId: input.cityId,
    systems: input.systems,
    projectType,
    value: input.value,
    currency,
    ownerId: input.ownerId,
    score: deal.score,
    status: ownerId ? 'assigned' : 'new',
    createdAt: nowIso(),
    clientType: client.type === 'individual' ? 'individual' : 'company',
    nextFollowUp: input.nextFollowUp,
    assignmentHistory: ownerId ? [{ at: nowIso(), by: actorId, to: ownerId }] : [],
    createdBy: actorId,
    ...(jobTitle ? { jobTitle } : {}),
    ...(address ? { address } : {}),
    ...(notes ? { notes } : {}),
    ...attribution(input)
  };
  leads.unshift(lead);
  moveCase(deal, STEP.register);
  notify(
    'lead',
    'sales',
    ownerId
      ? { en: `New lead ${lead.code}`, ar: `عميل محتمل جديد ${lead.code}` }
      : { en: `New lead ${lead.code} to assign`, ar: `عميل محتمل جديد ${lead.code} بانتظار التوزيع` },
    client.name,
    `/sales/leads?open=${enc(lead.id)}`
  );
  return { deal, lead };
}

/* ---------- Lead → Client ---------- */

/** Only the Sales Manager assigns or reassigns a lead. Every change is kept on the lead: who, from, to, when. */
function assertLeadAssigner(actorId: string): void {
  if (actorRole(actorId) !== 'salesManager') throw new Error('lead.blocked.assignManagerOnly');
}

function recordAssignment(lead: Lead, ownerId: string, actorId: string) {
  if (lead.ownerId === ownerId && lead.status !== 'new') return;
  lead.assignmentHistory = [
    { at: nowIso(), by: actorId, from: lead.ownerId || undefined, to: ownerId },
    ...(lead.assignmentHistory ?? [])
  ];
}

export function assignLead(id: string, ownerId: string, actorId: string): Lead {
  assertLeadAssigner(actorId);
  const lead = must(
    leads.find((l) => l.id === id),
    'Lead'
  );
  if (!employeeById[ownerId]) throw new Error('lead.blocked.unknownOwner');
  const deal = dealOf(lead.dealId);
  recordAssignment(lead, ownerId, actorId);
  lead.ownerId = ownerId;
  deal.ownerId = ownerId;
  clientOf(lead.clientId).ownerId = ownerId;
  if (lead.status === 'new') lead.status = 'assigned';
  if (lead.status === 'assigned') moveCase(deal, STEP.register);
  return lead;
}

/** Moves whole clients (with their deals and open leads) to another owner. Sales Manager only. */
export function reassignClients(ids: string[], ownerId: string, actorId: string): void {
  assertLeadAssigner(actorId);
  if (!employeeById[ownerId]) throw new Error('lead.blocked.unknownOwner');
  ids.forEach((id) => {
    const client = clientById[id];
    if (client) client.ownerId = ownerId;
  });
  deals
    .filter((d) => ids.includes(d.clientId))
    .forEach((d) => {
      d.ownerId = ownerId;
    });
  leads
    .filter((l) => ids.includes(l.clientId))
    .forEach((l) => {
      recordAssignment(l, ownerId, actorId);
      l.ownerId = ownerId;
    });
}

/** Sets the next planned contact with a lead. Once it passes, the lead shows as overdue and escalates. */
export function setLeadFollowUp(id: string, date: string, actorId: string): Lead {
  const lead = must(
    leads.find((l) => l.id === id),
    'Lead'
  );
  if (lead.status === 'disqualified') throw new Error('lead.blocked.closed');
  if (!date || Number.isNaN(new Date(date).getTime())) throw new Error('lead.blocked.followUpDate');
  const role = actorRole(actorId);
  // A sales engineer plans follow-ups on their own leads; the Sales Manager (and management) on any.
  if (role === 'salesEngineer' && lead.ownerId !== actorId) throw new Error('lead.blocked.notOwner');
  lead.nextFollowUp = new Date(date).toISOString();
  return lead;
}

/** MKT-01: sets the grade by hand, with the reason; no grade goes back to the score. */
export function rateLead(id: string, grade: 'hot' | 'warm' | 'cold' | null, reason: string, actorId: string): Lead {
  const lead = must(
    leads.find((l) => l.id === id),
    'Lead'
  );
  if (lead.status === 'disqualified') throw new Error('lead.blocked.closed');
  if (actorRole(actorId) === 'salesEngineer' && lead.ownerId !== actorId) throw new Error('lead.blocked.notOwner');
  const note = reason.trim();
  if (grade && note.length < 3) throw new Error('lead.blocked.gradeReason');
  lead.grade = grade ?? undefined;
  lead.gradeSet = grade ? { reason: note, by: actorId, at: nowIso() } : undefined;
  return lead;
}

/** `invalid`: a wrong number or spam, as opposed to a customer who is not a fit. */
export function disqualifyLead(id: string, reason: string, invalid = false): Lead {
  const lead = must(
    leads.find((l) => l.id === id),
    'Lead'
  );
  lead.status = 'disqualified';
  lead.grade = invalid ? 'invalid' : undefined;
  lead.gradeSet = undefined;
  const deal = dealOf(lead.dealId);
  deal.stage = 'lost';
  deal.lostReason = reason;
  const at = workflowCases.findIndex((c) => c.dealId === deal.id);
  if (at !== -1) workflowCases.splice(at, 1);
  return lead;
}

export function convertLead(id: string): { lead: Lead; client: Client; survey: SiteSurvey } {
  const lead = must(
    leads.find((l) => l.id === id),
    'Lead'
  );
  if (lead.status === 'converted' || lead.status === 'disqualified') throw new Error('Lead is closed');
  const deal = dealOf(lead.dealId);
  const client = clientOf(lead.clientId);
  lead.status = 'converted';
  if (client.status === 'prospect') client.status = 'active';
  client.lastActivity = nowIso();
  const survey: SiteSurvey = {
    id: `ss-${nextSerial()}`,
    code: nextCode('survey'),
    title: deal.title,
    clientId: client.id,
    dealId: deal.id,
    ownerId: deal.ownerId,
    engineerId: surveyEngineerFor(client.cityId),
    cityId: client.cityId,
    systems: deal.systems,
    projectType: deal.projectType,
    status: 'requested',
    requestedAt: nowIso(),
    floors: 1,
    areaSqm: 0,
    points: Object.fromEntries(deal.systems.map((s) => [s, 8]))
  };
  surveys.unshift(survey);
  setStage(deal, 'survey');
  moveCase(deal, STEP.survey);
  notify(
    'lead',
    'presales',
    { en: `Site survey requested ${survey.code}`, ar: `طلب معاينة موقع ${survey.code}` },
    client.name,
    `/presales/surveys?open=${enc(survey.id)}`
  );
  return { lead, client, survey };
}

/* ---------- Client → Site Survey → BOQ ---------- */

/** Open Pre-Sales tasks raised by a survey. They appear on the engineer's My Work page and in the calendar. */
const surveyTasks = (surveyId: string, kind?: FollowUp['kind']) =>
  followUps.filter((x) => x.surveyId === surveyId && x.status !== 'done' && (!kind || x.kind === kind));

const surveyTaskSubject = (kind: 'surveyVisit' | 'boqPrep', code: string): L =>
  kind === 'surveyVisit'
    ? { en: `Site survey visit ${code}`, ar: `زيارة معاينة الموقع ${code}` }
    : { en: `Prepare the BOQ from survey ${code}`, ar: `إعداد جدول الكميات من المعاينة ${code}` };

/** Raises a task for the pre-sales engineer that carries the survey, client, location and attachments. */
function raiseSurveyTask(s: SiteSurvey, kind: 'surveyVisit' | 'boqPrep', dueDate: string): FollowUp {
  const task: FollowUp = {
    id: `fu-s${nextSerial()}`,
    code: nextCode('followUp'),
    clientId: s.clientId,
    dealId: s.dealId,
    ownerId: s.engineerId,
    channel: 'visit',
    subject: surveyTaskSubject(kind, s.code),
    dueDate,
    status: 'pending',
    kind,
    surveyId: s.id,
    surveyCode: s.code,
    cityId: s.cityId,
    attachmentIds: (s.attachments ?? []).map((a) => a.id)
  };
  followUps.unshift(task);
  return task;
}

export function scheduleSurvey(id: string, date: string, engineerId: string): SiteSurvey {
  const s = must(
    surveys.find((x) => x.id === id),
    'Survey'
  );
  if (s.status === 'completed') throw new Error('Survey already completed');
  s.status = 'scheduled';
  s.scheduledAt = date;
  s.engineerId = engineerId;
  // A reschedule moves the existing visit task instead of raising a second one.
  const open = surveyTasks(s.id, 'surveyVisit')[0];
  if (open) Object.assign(open, { dueDate: date, ownerId: engineerId });
  else raiseSurveyTask(s, 'surveyVisit', date);
  return s;
}

/**
 * Cancels a scheduled survey visit with a reason: the survey goes back to "requested" so it can be scheduled again,
 * and the engineer's open visit task closes with the reason. The cancelled date is kept on the survey.
 */
export function cancelSurveyVisit(id: string, reason: string, actorId: string): SiteSurvey {
  const s = must(
    surveys.find((x) => x.id === id),
    'Survey'
  );
  if (s.status !== 'scheduled' || !s.scheduledAt) throw new Error('surveys.cancel.blocked.notScheduled');
  const note = reason?.trim() ?? '';
  if (note.length < 3) throw new Error('surveys.cancel.blocked.reason');
  const at = nowIso();
  s.cancellations = [{ at, by: actorId, date: s.scheduledAt, reason: note }, ...(s.cancellations ?? [])];
  s.status = 'requested';
  s.scheduledAt = undefined;
  surveyTasks(s.id, 'surveyVisit').forEach((task) => {
    task.status = 'done';
    task.outcome = note;
    task.closedAt = at;
  });
  return s;
}

export interface NewSurveyAttachment {
  name: string;
  type: string;
  size: number;
  /** Data URL (mock) or a URL returned by the file store. */
  url: string;
}

/** Adds a site photo or document to a survey: images or PDF, up to 5 MB. */
export function addSurveyAttachment(id: string, file: NewSurveyAttachment, actorId: string): SurveyAttachment {
  const s = must(
    surveys.find((x) => x.id === id),
    'Survey'
  );
  if (!file.name?.trim() || !file.url) throw new Error('surveys.attachment.missing');
  if (!isAllowedSurveyFile(file.type)) throw new Error('surveys.attachment.type');
  if (!(file.size > 0) || file.size > SURVEY_ATTACHMENT_MAX_BYTES) throw new Error('surveys.attachment.size');
  const attachment: SurveyAttachment = {
    id: `sa-${nextSerial()}`,
    name: file.name.trim(),
    type: file.type,
    size: file.size,
    url: file.url,
    uploadedBy: actorId,
    uploadedAt: nowIso()
  };
  s.attachments = [...(s.attachments ?? []), attachment];
  surveyTasks(s.id).forEach((task) => {
    task.attachmentIds = [...(task.attachmentIds ?? []), attachment.id];
  });
  return attachment;
}

export interface SurveyResult {
  floors: number;
  areaSqm: number;
  points: Partial<Record<SystemId, number>>;
  notes?: string;
}

export function completeSurvey(id: string, result?: SurveyResult): { survey: SiteSurvey; boq: BoqDocument } {
  const s = must(
    surveys.find((x) => x.id === id),
    'Survey'
  );
  if (s.status === 'completed') throw new Error('Survey already completed');
  Object.assign(s, result ?? {}, { status: 'completed', completedAt: nowIso() });
  surveyTasks(s.id, 'surveyVisit').forEach((task) => {
    task.status = 'done';
  });
  raiseSurveyTask(s, 'boqPrep', daysFromNow(3));
  const deal = dealOf(s.dealId);
  const wf = ensureCase(deal);
  const boq = boqFromSurvey(s, clientOf(s.clientId), deal, nextCode('boq'), wf.id);
  boqs.unshift(boq);
  moveCase(deal, STEP.boq);
  return { survey: s, boq };
}

/* ---------- BOQ → Quotation ---------- */

const boqOf = (code: string) =>
  must(
    boqs.find((b) => b.code === code),
    'BOQ'
  );

/** Who may approve or reject a BOQ: roles with approval rights over Technical (Technical Manager, CEO, GM). */
function canApproveBoq(actorId: string): boolean {
  const role = roleOfUser(actorId);
  return role ? can(role, 'technical', 'approve') : false;
}

const editableFields = (d: BoqDocument) => ({
  // PRE-03: each line with the code of its item (worked out, never as sent).
  items: stampSkus(d.items, false),
  costs: d.costs,
  discount: d.discount,
  serviceMargin: d.serviceMargin
});

/**
 * Saves BOQ edits. Every saved change keeps the previous state in `history` and raises the version.
 * Only a draft or a rejected BOQ can change; saving a rejected one reopens it as a draft.
 */
export function saveBoq(doc: BoqDocument, actorId?: string): BoqDocument {
  const current = boqOf(doc.code);
  if (current.status !== 'draft' && current.status !== 'rejected') throw new Error('boq.blocked.locked');
  if (JSON.stringify(editableFields(current)) === JSON.stringify(editableFields(doc))) return current;
  const previous: BoqVersion = {
    version: current.version,
    replacedAt: nowIso(),
    replacedBy: actorId,
    status: current.status,
    ...structuredClone(editableFields(current))
  };
  Object.assign(current, structuredClone(editableFields(doc)), {
    version: current.version + 1,
    history: [previous, ...current.history],
    status: 'draft',
    rejectionReason: undefined,
    rejectedBy: undefined
  });
  return current;
}

export function submitBoq(code: string, actorId?: string): BoqDocument {
  const doc = boqOf(code);
  if (doc.status !== 'draft' && doc.status !== 'rejected') throw new Error('boq.blocked.locked');
  if (doc.items.length === 0) throw new Error('boq.blocked.noLines');
  doc.status = 'submitted';
  doc.firstSubmittedAt ??= nowIso();
  doc.submittedBy = actorId;
  followUps
    .filter((x) => x.kind === 'boqPrep' && x.surveyCode === doc.surveyCode && x.status !== 'done')
    .forEach((task) => {
      task.status = 'done';
    });
  notify(
    'approval',
    'technical',
    { en: `BOQ ${doc.code} needs approval`, ar: `جدول الكميات ${doc.code} بانتظار الاعتماد` },
    doc.title,
    boqLink(doc.code)
  );
  return doc;
}

/** Notes someone who set or sent the price: they cannot approve it later. */
const addMaker = (q: Quotation, employeeId?: string): void => {
  if (employeeId && !q.makers?.includes(employeeId)) q.makers = [...(q.makers ?? []), employeeId];
};

export function approveBoq(code: string, actorId: string): BoqDocument {
  const doc = boqOf(code);
  if (!canApproveBoq(actorId)) throw new Error('boq.blocked.approver');
  if (doc.status !== 'submitted') throw new Error('boq.blocked.notSubmitted');
  if (isBoqMaker(doc, actorId)) throw new Error('boq.blocked.ownBoq');
  Object.assign(doc, {
    status: 'approved',
    approvedBy: actorId,
    approvedAt: nowIso(),
    rejectionReason: undefined,
    rejectedBy: undefined
  });
  notify(
    'approval',
    'sales',
    { en: `BOQ ${doc.code} approved for quotation`, ar: `اعتُمد جدول الكميات ${doc.code} لعرض السعر` },
    doc.title,
    boqLink(doc.code)
  );
  store.dispatch(settleApprovals(boqLink(doc.code)));
  return doc;
}

export function rejectBoq(code: string, actorId: string, reason: string): BoqDocument {
  const doc = boqOf(code);
  if (!canApproveBoq(actorId)) throw new Error('boq.blocked.approver');
  if (doc.status !== 'submitted') throw new Error('boq.blocked.notSubmitted');
  if (!reason.trim()) throw new Error('boq.blocked.reason');
  Object.assign(doc, {
    status: 'rejected',
    rejectionReason: reason.trim(),
    rejectedBy: actorId,
    approvedBy: undefined,
    rejections: [...(doc.rejections ?? []), { version: doc.version, at: nowIso(), by: actorId, reason: reason.trim() }]
  });
  notify(
    'approval',
    'presales',
    { en: `BOQ ${doc.code} returned for changes`, ar: `أُعيد جدول الكميات ${doc.code} للتعديل` },
    { en: reason, ar: reason },
    boqLink(doc.code)
  );
  store.dispatch(settleApprovals(boqLink(doc.code)));
  return doc;
}

/** SAL-07: reopens the BOQ of a quotation being revised; it is approved and priced again into the same quotation. */
export function reopenBoq(code: string): BoqDocument {
  const doc = boqOf(code);
  if (doc.status !== 'quoted' || quotations.find((q) => q.boqCode === code)?.status !== 'draft')
    throw new Error('boq.blocked.notReopenable');
  Object.assign(doc, { status: 'draft', approvedBy: undefined, approvedAt: undefined });
  return doc;
}

export function generateQuotation(code: string, actorId?: string): Quotation {
  const doc = must(
    boqs.find((b) => b.code === code),
    'BOQ'
  );
  if (doc.status === 'quoted') throw new Error('boq.blocked.quoted');
  if (doc.status !== 'approved') throw new Error('boq.blocked.notApproved');
  const deal = dealOf(doc.dealId);
  // SAL-07: a revised quotation whose BOQ was reopened is repriced; it keeps its number and payment schedule.
  const existing = quotations.find((x) => x.boqCode === code);
  if (existing) {
    if (existing.status !== 'draft') throw new Error('quotes.blocked.reviseFirst');
    const priced = quotationFromBoq(doc, existing.id, existing.code, 'draft', existing.version, undefined, catalog);
    Object.assign(existing, {
      boqVersion: priced.boqVersion,
      lines: priced.lines,
      items: priced.items,
      subtotal: priced.subtotal,
      discount: priced.discount,
      net: priced.net,
      vat: priced.vat,
      total: priced.total,
      cost: priced.cost
    });
    addMaker(existing, actorId);
    doc.status = 'quoted';
    deal.value = existing.net;
    return existing;
  }
  // The default payment schedule of a new quotation: Settings › Approvals.
  const q = quotationFromBoq(doc, `qt-${nextSerial()}`, nextCode('quotation'), 'draft', 1, paymentSchedule, catalog);
  addMaker(q, actorId);
  quotations.unshift(q);
  doc.status = 'quoted';
  deal.value = q.net;
  setStage(deal, 'quotePrep');
  moveCase(deal, STEP.quote);
  return q;
}

/* ---------- Quotation → Management Approval ---------- */

export function updateQuotationDiscount(id: string, discount: number, actorId?: string): Quotation {
  const at = quotations.findIndex((x) => x.id === id);
  if (at === -1) throw new Error('Quotation not found');
  if (quotations[at].status !== 'draft') throw new Error('Only drafts can be edited');
  quotations[at] = applyDiscount(quotations[at], discount);
  addMaker(quotations[at], actorId);
  dealOf(quotations[at].dealId).value = quotations[at].net;
  return quotations[at];
}

export function submitQuotation(id: string, actorId: string): Quotation {
  const q = must(
    quotations.find((x) => x.id === id),
    'Quotation'
  );
  if (q.status !== 'draft') throw new Error('Only drafts can be submitted');
  // SAL-07: its BOQ was reopened and is not priced again yet.
  if (boqs.find((b) => b.code === q.boqCode)?.status !== 'quoted') throw new Error('quotes.blocked.boqOpen');
  addMaker(q, actorId);
  q.status = 'pendingApproval';
  q.paymentReview = 'accountsPending';
  q.rejection = undefined;
  approvals.unshift({
    id: `ap-${nextSerial()}`,
    code: nextCode('quotationApproval'),
    quotationId: id,
    stage: 'accounts',
    requestedBy: actorId,
    requestedAt: nowIso(),
    status: 'pending'
  });
  moveCase(dealOf(q.dealId), STEP.approval);
  notify(
    'approval',
    'finance',
    { en: `Quotation ${q.code} payment schedule needs review`, ar: `جدول سداد عرض السعر ${q.code} بانتظار المراجعة` },
    clientOf(q.clientId).name,
    quotationApprovalLink(q.code)
  );
  return q;
}

export function reviewPaymentSchedule(id: string, actorId: string, approve: boolean, comment?: string): Quotation {
  const q = must(
    quotations.find((item) => item.id === id),
    'Quotation'
  );
  const role = roleOfUser(actorId);
  // Accounts' own step: the GM approves after it, so the GM cannot also stand in for Accounts.
  if (role !== 'accountant') throw new Error('quotes.accountsOnly');
  if (q.paymentReview !== 'accountsPending') throw new Error('quotes.notAwaitingAccounts');
  // B15: never a quotation one made or priced.
  if (isQuotationMaker(q, actorId)) throw new Error('quotes.blocked.ownQuote');
  if (!approve && !comment?.trim()) throw new Error('quotes.commentRequired');
  // The Accounts notice is done; any notice to the GM is sent after this.
  store.dispatch(settleApprovals(quotationApprovalLink(q.code)));
  const request = must(
    approvals.find((item) => item.quotationId === id && item.stage === 'accounts' && item.status === 'pending'),
    'Approval'
  );
  Object.assign(request, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    comment
  });
  if (!approve) {
    q.status = 'draft';
    q.paymentReview = 'accountsReturned';
    q.paymentReviewComment = comment!.trim();
    return q;
  }
  q.paymentReview = 'gmPending';
  const gmApproval: (typeof approvals)[number] = {
    id: `ap-${nextSerial()}`,
    code: nextCode('quotationApproval'),
    quotationId: id,
    stage: 'gm',
    requestedBy: actorId,
    requestedAt: nowIso(),
    status: 'pending'
  };
  approvals.unshift(gmApproval);
  const rule = lowRiskRule(q);
  if (rule) {
    Object.assign(gmApproval, { status: 'approved', decidedBy: LOW_RISK, decidedAt: nowIso(), comment: rule });
    finishApproval(q, LOW_RISK);
    return q;
  }
  notify(
    'approval',
    'management',
    { en: `Quotation ${q.code} needs GM approval`, ar: `عرض السعر ${q.code} بانتظار اعتماد الإدارة` },
    q.title,
    quotationApprovalLink(q.code)
  );
  return q;
}

const LOW_RISK = 'system:low-risk';

/**
 * SAL-06: a standard quotation within the limits of Settings › Automation needs no GM; the approval says which rule
 * let it through. Off while the value limit is zero.
 */
function lowRiskRule(q: Quotation): string | undefined {
  const { autoApproveValue: value, autoApproveDiscount: discount, autoApproveMargin: margin } = automationSettings;
  const earned = q.net > 0 ? ((q.net - q.cost) / q.net) * 100 : 0;
  if (!(value > 0) || q.total > value || q.discount > discount || earned < margin) return undefined;
  // ACC-07: a customer on credit hold waits for the GM, whatever the rule says.
  if (isOnHold(q.clientId) && !contracts.some((c) => c.quotationId === q.id)) return undefined;
  return `total ≤ ${value} AED, discount ≤ ${discount}%, margin ≥ ${margin}%`;
}

export function approveQuotation(
  id: string,
  actorId: string,
  comment?: string
): { quotation: Quotation; contract: Contract } {
  const approverRole = roleOfUser(actorId);
  if (approverRole !== 'gm' && approverRole !== 'ceo') throw new Error('quotes.gmOnly');
  const q = must(
    quotations.find((x) => x.id === id),
    'Quotation'
  );
  if (q.status !== 'pendingApproval') throw new Error('Quotation is not awaiting approval');
  if (q.paymentReview !== 'gmPending') throw new Error('quotes.accountsReviewRequired');
  if (isQuotationMaker(q, actorId)) throw new Error('quotes.blocked.ownQuote');
  // ACC-07: no new contract for a customer on credit hold, unless the GM approved an override (used up here).
  if (!contracts.some((c) => c.quotationId === q.id)) assertMayContract(q.clientId, `quotation ${q.code}`, actorId);
  store.dispatch(settleApprovals(quotationApprovalLink(q.code)));
  const a = must(
    approvals.find((x) => x.quotationId === id && x.stage === 'gm' && x.status === 'pending'),
    'Approval'
  );
  Object.assign(a, { status: 'approved', decidedBy: actorId, decidedAt: nowIso(), comment });
  return finishApproval(q, actorId);
}

function finishApproval(q: Quotation, actorId: string): { quotation: Quotation; contract: Contract } {
  q.status = 'approved';
  q.paymentReview = 'approved';
  // SAL-07: a revised quotation keeps its contract, as a new version nobody has signed yet.
  const kept = contracts.find((c) => c.quotationId === q.id);
  const contract: Contract = kept ?? {
    id: `ct-${nextSerial()}`,
    code: nextCode('contract'),
    title: q.title,
    clientId: q.clientId,
    dealId: q.dealId,
    ownerId: q.ownerId,
    quotationId: q.id,
    quotationCode: q.code,
    currency: q.currency,
    value: q.net,
    total: q.total,
    milestones: structuredClone(q.paymentSchedule),
    version: 1,
    pages: contractPages(),
    events: [],
    status: 'draft',
    createdAt: nowIso()
  };
  if (kept) {
    Object.assign(kept, {
      value: q.net,
      total: q.total,
      milestones: structuredClone(q.paymentSchedule),
      version: kept.version + 1,
      pages: contractPages(),
      verbalAcceptance: undefined,
      status: 'draft'
    });
    logContractEvent(kept, 'revised', actorId, `v${q.version}`);
  } else contracts.unshift(contract);
  const deal = dealOf(q.dealId);
  setStage(deal, 'quoteSent');
  moveCase(deal, STEP.contract);
  notify(
    'approval',
    'sales',
    { en: `Quotation ${q.code} approved`, ar: `تم اعتماد عرض السعر ${q.code}` },
    { en: `Contract ${contract.code} drafted`, ar: `تم إعداد مسودة العقد ${contract.code}` },
    quotationLink(q.code)
  );
  return { quotation: q, contract };
}

export function rejectQuotation(id: string, actorId: string, comment: string): Quotation {
  const q = must(
    quotations.find((x) => x.id === id),
    'Quotation'
  );
  if (q.status !== 'pendingApproval') throw new Error('Quotation is not awaiting approval');
  store.dispatch(settleApprovals(quotationApprovalLink(q.code)));
  const a = must(
    approvals.find((x) => x.quotationId === id && x.status === 'pending'),
    'Approval'
  );
  Object.assign(a, { status: 'rejected', decidedBy: actorId, decidedAt: nowIso(), comment });
  q.status = 'rejected';
  q.rejection = { en: comment, ar: comment };
  moveCase(dealOf(q.dealId), STEP.quote, { en: comment, ar: comment });
  notify(
    'approval',
    'sales',
    { en: `Quotation ${q.code} rejected`, ar: `تم رفض عرض السعر ${q.code}` },
    { en: comment, ar: comment },
    quotationLink(q.code)
  );
  return q;
}

/** The customer can no longer sign this version: its link closes and pages already signed are cleared. */
function withdrawContract(c: Contract, actorId: string): void {
  publicLinks
    .filter((l) => l.contractId === c.id && l.kind === 'sign' && !l.revokedAt)
    .forEach((l) => Object.assign(l, { revokedAt: nowIso(), revokedBy: actorId }));
  Object.assign(c, { status: 'draft', pages: contractPages(), verbalAcceptance: undefined });
  logContractEvent(c, 'withdrawn', actorId);
}

/**
 * SAL-07: the next draft version of a rejected, expired or cancelled quotation, or of an approved one the customer
 * has not finished signing. The version it replaces is kept, its signing link stops working, and it is approved again
 * from the start. After signing only a project variation changes the price.
 */
export function reviseQuotation(id: string, actorId = '', reason = ''): Quotation {
  const q = must(
    quotations.find((x) => x.id === id),
    'Quotation'
  );
  if (q.migrated) throw new Error('quotes.blocked.migrated');
  if (!['rejected', 'expired', 'cancelled', 'approved'].includes(q.status))
    throw new Error('quotes.blocked.notRevisable');
  const note = reason.trim();
  const contract = contracts.find((c) => c.quotationId === q.id);
  if (contract && !awaitingSignature(contract)) throw new Error('quotes.blocked.signed');
  if (q.status === 'approved' && note.length < 3) throw new Error('quotes.blocked.reason');
  const revision: QuotationRevision = structuredClone({
    version: q.version,
    replacedAt: nowIso(),
    replacedBy: actorId || undefined,
    reason: note || q.rejection?.en || q.cancellation?.reason,
    status: q.status,
    boqVersion: q.boqVersion,
    lines: q.lines,
    items: q.items,
    subtotal: q.subtotal,
    discount: q.discount,
    net: q.net,
    vat: q.vat,
    total: q.total,
    paymentSchedule: q.paymentSchedule,
    signedPages: contract?.pages.filter((p) => p.signedAt).length
  });
  q.revisions = [revision, ...(q.revisions ?? [])];
  if (contract) withdrawContract(contract, actorId);
  q.scheduleChanges = q.scheduleChanges?.map((c) =>
    c.status === 'applied' || c.status === 'rejected' ? c : { ...c, status: 'rejected' as const }
  );
  q.paymentReview = 'draft';
  q.paymentReviewComment = undefined;
  q.rejection = undefined;
  q.cancellation = undefined;
  addMaker(q, actorId);
  q.status = 'draft';
  q.version += 1;
  q.validUntil = undefined;
  const deal = dealOf(q.dealId);
  if (deal.stage === 'lost' || contract) setStage(deal, 'quotePrep');
  moveCase(deal, STEP.quote);
  return q;
}

/* ---------- Payment schedule changes: Sales → Accounts → GM → customer ---------- */

/** A schedule must have at least one installment, each above 0%, and total exactly 100%. */
function validateSchedule(schedule: PaymentMilestone[]): void {
  if (schedule.length === 0) throw new Error('quotes.schedule.empty');
  if (schedule.some((m) => !(m.percent > 0) || !m.label.en.trim())) throw new Error('quotes.schedule.invalidLine');
  const total = schedule.reduce((sum, m) => sum + m.percent, 0);
  if (Math.abs(total - 100) > 0.001) throw new Error('quotes.schedule.totalRule');
}

/** A quotation to change: one imported from an old system (migrated) is closed history and stays as it is. */
function quotationOf(id: string): Quotation {
  const q = must(
    quotations.find((x) => x.id === id),
    'Quotation'
  );
  if (q.migrated) throw new Error('quotes.blocked.migrated');
  return q;
}

/** Once the customer has signed (or the quotation is closed), the schedule changes only through a project variation. */
function scheduleLocked(q: Quotation): boolean {
  if (q.status === 'rejected' || q.status === 'expired' || q.status === 'cancelled') return true;
  const c = contracts.find((x) => x.quotationId === q.id);
  return c ? !awaitingSignature(c) : false;
}

/**
 * Sales cancels a quotation the customer no longer wants, with a reason, before the customer signs. A pending
 * Management approval and any signing link are withdrawn. The deal stays
 * open at quotation preparation; Sales can revise the quotation later or mark the deal lost.
 */
export function cancelQuotation(id: string, reason: string, actorId: string): Quotation {
  const q = quotationOf(id);
  if (q.status === 'cancelled') throw new Error('quotes.cancel.blocked.already');
  const note = reason?.trim() ?? '';
  if (note.length < 3) throw new Error('quotes.cancel.blocked.reason');
  const c = contracts.find((x) => x.quotationId === q.id);
  if (c && !awaitingSignature(c)) throw new Error('quotes.cancel.blocked.signed');
  if (c) {
    withdrawContract(c, actorId);
    setStage(dealOf(q.dealId), 'quotePrep');
  }
  for (let i = approvals.length - 1; i >= 0; i -= 1) {
    if (approvals[i].quotationId === id && approvals[i].status === 'pending') approvals.splice(i, 1);
  }
  q.status = 'cancelled';
  q.cancellation = { at: nowIso(), by: actorId, reason: note };
  moveCase(dealOf(q.dealId), STEP.quote, { en: note, ar: note });
  return q;
}

const changeOf = (q: Quotation, changeId: string) =>
  must(
    q.scheduleChanges?.find((x) => x.id === changeId),
    'Schedule change'
  );

export function proposeScheduleChange(
  quotationId: string,
  proposed: PaymentMilestone[],
  reason: string,
  actorId: string
): ScheduleChange {
  const q = quotationOf(quotationId);
  const role = actorRole(actorId);
  if (!role || !scheduleChangeRoles.propose.includes(role)) throw new Error('quotes.schedule.salesOnly');
  if (scheduleLocked(q)) throw new Error('quotes.schedule.locked');
  if (!reason.trim()) throw new Error('quotes.schedule.reasonRequired');
  if (q.scheduleChanges?.some((x) => x.status !== 'applied' && x.status !== 'rejected'))
    throw new Error('quotes.schedule.openChange');
  validateSchedule(proposed);
  const change: ScheduleChange = {
    id: `sc-${nextSerial()}`,
    code: nextCode('scheduleChange'),
    quotationId,
    previous: structuredClone(q.paymentSchedule),
    proposed: proposed.map((m) => ({
      label: { en: m.label.en.trim(), ar: m.label.ar.trim() || m.label.en.trim() },
      percent: m.percent
    })),
    reason: reason.trim(),
    proposedBy: actorId,
    proposedAt: nowIso(),
    status: 'accountsPending',
    steps: [
      { stage: 'accounts', status: 'pending' },
      { stage: 'gm', status: 'pending' },
      { stage: 'customer', status: 'pending' }
    ]
  };
  q.scheduleChanges = [change, ...(q.scheduleChanges ?? [])];
  notify(
    'approval',
    'finance',
    {
      en: `Payment schedule change ${change.code} needs review`,
      ar: `تعديل جدول السداد ${change.code} بانتظار المراجعة`
    },
    q.title,
    quotationApprovalLink(q.code)
  );
  return change;
}

/** Accounts reviews first, then the GM. A rejection needs a reason; nobody approves their own proposal. */
export function reviewScheduleChange(
  quotationId: string,
  changeId: string,
  approve: boolean,
  actorId: string,
  comment?: string
): ScheduleChange {
  const q = quotationOf(quotationId);
  const change = changeOf(q, changeId);
  const stage = change.status === 'accountsPending' ? 'accounts' : change.status === 'gmPending' ? 'gm' : undefined;
  if (!stage) throw new Error('quotes.schedule.wrongStage');
  const role = actorRole(actorId);
  if (!role || !scheduleChangeRoles[stage].includes(role)) throw new Error('quotes.schedule.wrongApprover');
  if (change.proposedBy === actorId) throw new Error('quotes.schedule.ownProposal');
  const reason = comment?.trim() ?? '';
  if (!approve && !reason) throw new Error('quotes.schedule.reasonRequired');
  const step = must(
    change.steps.find((x) => x.stage === stage),
    'Step'
  );
  Object.assign(step, {
    status: approve ? 'approved' : 'rejected',
    by: actorId,
    at: nowIso(),
    comment: reason || undefined
  });
  if (!approve) {
    change.status = 'rejected';
    notify(
      'approval',
      'sales',
      { en: `Payment schedule change ${change.code} rejected`, ar: `رُفض تعديل جدول السداد ${change.code}` },
      { en: reason, ar: reason },
      quotationLink(q.code)
    );
    return change;
  }
  change.status = stage === 'accounts' ? 'gmPending' : 'customerPending';
  notify(
    'approval',
    stage === 'accounts' ? 'management' : 'sales',
    stage === 'accounts'
      ? {
          en: `Payment schedule change ${change.code} needs GM approval`,
          ar: `تعديل جدول السداد ${change.code} بانتظار اعتماد الإدارة`
        }
      : {
          en: `Record the customer approval of ${change.code}`,
          ar: `سجّل موافقة العميل على ${change.code}`
        },
    q.title,
    stage === 'accounts' ? quotationApprovalLink(q.code) : quotationLink(q.code)
  );
  return change;
}

/**
 * Sales records how the customer approved (signed letter, email reference…). Only now does the schedule change on
 * the quotation and on its unsigned contract; the contract's payment page must then be signed again.
 */
export function recordScheduleChangeConsent(
  quotationId: string,
  changeId: string,
  evidence: string,
  actorId: string
): ScheduleChange {
  const q = quotationOf(quotationId);
  const change = changeOf(q, changeId);
  if (change.status !== 'customerPending') throw new Error('quotes.schedule.wrongStage');
  const role = actorRole(actorId);
  if (!role || !scheduleChangeRoles.customer.includes(role)) throw new Error('quotes.schedule.salesOnly');
  if (!evidence.trim()) throw new Error('quotes.schedule.evidenceRequired');
  if (scheduleLocked(q)) throw new Error('quotes.schedule.locked');
  const step = must(
    change.steps.find((x) => x.stage === 'customer'),
    'Step'
  );
  Object.assign(step, { status: 'approved', by: actorId, at: nowIso(), comment: evidence.trim() });
  change.status = 'applied';
  q.paymentSchedule = structuredClone(change.proposed);
  const c = contracts.find((x) => x.quotationId === q.id);
  if (c && awaitingSignature(c)) {
    c.milestones = structuredClone(change.proposed);
    c.version += 1;
    c.pages
      .filter((page) => page.id === 'c-payment')
      .forEach((page) => {
        Object.assign(page, {
          signedAt: undefined,
          signedBy: undefined,
          method: undefined,
          signatureData: undefined,
          version: undefined
        });
      });
  }
  return change;
}

/* ---------- Contract → Project ---------- */

const contractOf = (id: string) =>
  must(
    contracts.find((x) => x.id === id),
    'Contract'
  );

/** Still waiting for the customer's signature: no page or only some pages signed, or signing not completed. */
export const awaitingSignature = (c: Pick<Contract, 'status'>) =>
  c.status === 'draft' || c.status === 'signaturePending';

/** SAL-07: its quotation is being revised or was cancelled, so nobody signs it until the next approval. */
export const contractOnHold = (c: Contract): boolean =>
  awaitingSignature(c) && quotations.find((q) => q.id === c.quotationId)?.status !== 'approved';

/** Appends to the contract's event log, which feeds the staff timeline and the audit log. */
export function logContractEvent(c: Contract, type: ContractEventType, by: string, detail?: string): void {
  c.events.push({ id: `ce-${nextSerial()}`, at: nowIso(), type, by, detail });
}

/** A signing link went out: the contract now waits for the customer, and stays so until signing completes. */
export function markSignaturePending(c: Contract): void {
  if (c.status === 'draft') c.status = 'signaturePending';
}

/** The customer agreed by phone or in a meeting. Recorded as progress; it is not a signature. */
export function logVerbalAcceptance(id: string, actorId: string, note?: string): Contract {
  const c = contractOf(id);
  if (!awaitingSignature(c)) throw new Error('contracts.blocked.alreadySigned');
  if (contractOnHold(c)) throw new Error('contracts.blocked.onHold');
  c.verbalAcceptance = { at: nowIso(), by: actorId, note: note?.trim() || undefined };
  logContractEvent(c, 'verbalAcceptance', actorId, note?.trim() || undefined);
  return c;
}

export interface PageSignature {
  method: Exclude<ContractPage['method'], undefined>;
  signatureData?: string;
  origin?: ContractPage['origin'];
}

/**
 * Records the customer's signature on one page of the quotation or the contract. Only the customer signing link
 * (portal engine) calls this: staff cannot sign on the customer's behalf. It never completes the contract on its
 * own: that is completeSigning, once every page of both documents carries a signature.
 */
export function signContractPage(id: string, pageId: string, signedBy: string, signature: PageSignature): Contract {
  const c = contractOf(id);
  if (!awaitingSignature(c)) throw new Error('contracts.blocked.alreadySigned');
  const page = must(
    c.pages.find((p) => p.id === pageId),
    'Page'
  );
  if (page.signedAt) return c;
  const quotation = quotations.find((q) => q.id === c.quotationId);
  Object.assign(page, {
    signedAt: nowIso(),
    signedBy,
    method: signature.method,
    signatureData: signature.signatureData,
    origin: signature.origin,
    version: page.document === 'quotation' ? (quotation?.version ?? 1) : c.version
  });
  logContractEvent(c, 'pageSigned', 'client', page.id);
  return c;
}

/**
 * Completes signing. Only when every page of both documents is signed does the contract become 'signed':
 * the deal is won and Finance gets the first-installment invoice, which opens the payment link.
 */
export function completeSigning(id: string, by: string): Contract {
  const c = contractOf(id);
  if (!awaitingSignature(c)) return c;
  if (!c.pages.every((p) => p.signedAt)) throw new Error('contracts.blocked.pages');
  c.status = 'signed';
  c.signedAt = nowIso();
  clientOf(c.clientId).lifetimeValue += c.value;
  setStage(dealOf(c.dealId), 'won');
  logContractEvent(c, 'completed', by);
  createContractInvoice(c);
  return c;
}

/** Contracts as the API returns them: each with its project gate worked out. */
export const contractsWithGate = (): Contract[] =>
  contracts.map((c) => ({ ...c, onHold: contractOnHold(c) || undefined, gate: projectGate(c) }));

/** SAL-03: asks the GM / CEO to let a signed contract start before its first payment is in. */
export function requestStartException(id: string, reason: string, payBy: string | undefined, actorId: string) {
  const c = contractOf(id);
  if (c.status !== 'signed' || gateBlocker(projectGate(c)) !== 'contracts.blocked.payment')
    throw new Error('contracts.exception.err.notNeeded');
  if (c.startException?.status === 'pending') throw new Error('contracts.exception.err.waiting');
  if (reason.trim().length < 3) throw new Error('validation.required');
  c.startException = {
    status: 'pending',
    by: actorId,
    at: nowIso(),
    reason: reason.trim(),
    ...(payBy ? { payBy } : {})
  };
  notify(
    'approval',
    'management',
    { en: `${c.code}: start before the first payment?`, ar: `${c.code}: البدء قبل الدفعة الأولى؟` },
    { en: reason.trim(), ar: reason.trim() },
    `/sales/contracts?open=${encodeURIComponent(c.id)}`
  );
}

/** The GM or CEO decide, never whoever asked, and say why. */
export function decideStartException(id: string, approve: boolean, note: string, actorId: string) {
  const c = contractOf(id);
  const role = roleOfUser(actorId);
  if (role !== 'gm' && role !== 'ceo') throw new Error('common.noPermission');
  const x = c.startException;
  if (x?.status !== 'pending') throw new Error('proc.rules.alreadyDecided');
  if (x.by === actorId) throw new Error('contracts.exception.err.own');
  if (note.trim().length < 3) throw new Error('validation.required');
  Object.assign(x, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    note: note.trim()
  });
  auditSensitive(
    actorId,
    'sales',
    `${approve ? 'allowed' : 'refused'} starting before the first payment: ${note.trim()}`,
    c.code
  );
}

export function convertToProject(id: string): ProjectHandoff {
  const c = contractOf(id);
  if (c.migrated) throw new Error('contracts.blocked.migrated');
  if (c.status === 'converted') throw new Error('contracts.blocked.converted');
  const blocked = gateBlocker(projectGate(c));
  if (blocked) throw new Error(blocked);
  const q = must(
    quotations.find((x) => x.id === c.quotationId),
    'Quotation'
  );
  const boq = must(
    boqs.find((b) => b.code === q.boqCode),
    'BOQ'
  );
  const deal = dealOf(c.dealId);
  const project: ProjectHandoff = {
    id: `ph-${nextSerial()}`,
    code: nextCode('project'),
    title: c.title,
    clientId: c.clientId,
    ownerId: c.ownerId,
    dealId: c.dealId,
    ...partnersFor(c.dealId),
    leadCode: leads.find((l) => l.dealId === c.dealId)?.code,
    surveyCode: q.surveyCode,
    boqCode: q.boqCode,
    quotationCode: q.code,
    contractCode: c.code,
    currency: c.currency,
    value: c.value,
    systems: deal.systems,
    projectType: q.projectType,
    boqItems: structuredClone(boq.items),
    milestones: c.milestones,
    createdAt: nowIso(),
    status: 'readyForTechnical'
  };
  projectHandoffs.unshift(project);
  c.status = 'converted';
  c.projectCode = project.code;
  setStage(deal, 'handover');
  moveCase(deal, STEP.materials);
  notify(
    'approval',
    'technical',
    { en: `Project ${project.code} ready for Technical`, ar: `المشروع ${project.code} جاهز للقسم الفني` },
    c.title,
    `/projects/${enc(project.id)}`
  );
  return project;
}

/* ---------- Workflow Tracker & pipeline entry points ---------- */

/**
 * The tracker only does what the caller may do themselves, as the backend does: the GM approves a quotation that
 * waits for them. Every other step is done on its own page (the case follows the records), so the answer says who
 * the step waits for. Nobody is impersonated and no record is made up.
 */
export function completeCurrentStep(caseId: string, actorId: string): void {
  const wf = must(
    workflowCases.find((c) => c.id === caseId),
    'Case'
  );
  const idx = wf.steps.findIndex((s) => s.status === 'active' || s.status === 'blocked');
  if (idx === -1) return;
  const deal = wf.dealId ? deals.find((d) => d.id === wf.dealId) : undefined;
  const waiting = (key: string): never => {
    throw new Error(`workflow.waiting.${key}`);
  };
  if (!deal) waiting('step');
  if (idx === STEP.receive) waiting('leadAssignment');
  if (idx === STEP.boq) waiting(boqs.find((b) => b.dealId === deal!.id)?.status === 'submitted' ? 'boqReview' : 'step');
  if (idx === STEP.approval) {
    const quotation = quotations.find((x) => x.dealId === deal!.id && x.status !== 'cancelled');
    if (quotation?.paymentReview !== 'gmPending') waiting('accountsReview');
    if (roleOfUser(actorId) !== 'gm') waiting('step');
    approveQuotation(quotation!.id, actorId);
    return;
  }
  if (idx === STEP.contract) {
    const c = contracts.find((x) => x.dealId === deal!.id);
    waiting(c && awaitingSignature(c) ? 'customerSignature' : 'step');
  }
  waiting('step');
}

/** A new deal's title: the kind of project asked for, e.g. "Building Construction – New enquiry". */
function enquiryTitle(projectType?: string): L {
  const kind = projectType ? projectTypeLabels[projectType as ProjectType] : undefined;
  return kind
    ? { en: `${kind.en} – New enquiry`, ar: `${kind.ar} – استفسار جديد` }
    : { en: 'New enquiry', ar: 'استفسار جديد' };
}

/** Why a pipeline drag isn't allowed; the board keeps stages truthful to the underlying records. */
function moveBlockedReason(deal: Deal, stage: DealStage): string | undefined {
  const q = quotations.find((x) => x.dealId === deal.id);
  const c = contracts.find((x) => x.dealId === deal.id);
  if (stage === 'handover') {
    if (c?.status !== 'signed') return 'pipeline.blocked.handover';
    return gateBlocker(projectGate(c));
  }
  if (stage === 'won') {
    if (!c) return 'pipeline.blocked.won';
    // Only the customer's completed signature wins a deal; dragging the card cannot stand in for it.
    return awaitingSignature(c) ? 'pipeline.blocked.signaturePending' : undefined;
  }
  if (stage === 'quoteSent' || stage === 'negotiation')
    return q?.status === 'approved' ? undefined : 'pipeline.blocked.approval';
  if (stage === 'quotePrep') return q ? undefined : 'pipeline.blocked.boq';
  return undefined;
}

export function moveDeal(id: string, stage: DealStage, lostReason?: string): { deal: Deal; project?: ProjectHandoff } {
  const deal = dealOf(id);
  // Lost goes through a request the Sales Manager decides (requestLost / decideLost), never a plain move.
  if (stage === 'lost') throw new Error('pipeline.lost.needsRequest');
  return applyMove(deal, stage, lostReason);
}

function applyMove(deal: Deal, stage: DealStage, lostReason?: string): { deal: Deal; project?: ProjectHandoff } {
  const id = deal.id;
  const reason = moveBlockedReason(deal, stage);
  if (reason) throw new Error(reason);
  const lead = leads.find((l) => l.dealId === id);
  const contract = contracts.find((c) => c.dealId === id);
  if (stage === 'lost') {
    if (lead && lead.status !== 'converted') {
      disqualifyLead(lead.id, lostReason ?? '');
      return { deal };
    }
    deal.stage = 'lost';
    deal.lostReason = lostReason;
    deal.daysInStage = 0;
    return { deal };
  }
  if (stage === 'handover' && contract) return { deal, project: convertToProject(contract.id) };
  if (stage === 'survey' && lead && (lead.status === 'new' || lead.status === 'assigned')) {
    convertLead(lead.id);
    return { deal };
  }
  setStage(deal, stage);
  return { deal };
}

/**
 * Reopens a lost deal, with the reason (kept as the deal's reopen note). A disqualified lead goes back to its owner
 * (or the unassigned queue); otherwise the deal returns to the furthest stage its records still support: quotation
 * preparation when it has a quotation, the site survey when it has one, else "contacted". Approvals are not revived:
 * the quotation is sent for approval again from there.
 */
const pendingLost = (deal: Deal) =>
  deal.lostRequests?.[(deal.lostRequests?.length ?? 0) - 1]?.status === 'pending'
    ? deal.lostRequests[deal.lostRequests.length - 1]
    : undefined;

/**
 * Asks to close a deal as Lost with the reason (and details for "other"). The deal stays in its stage, marked as
 * waiting, until the Sales Manager decides; a request by the Sales Manager is decided at once. Every request and
 * decision is kept on the deal with who and when.
 */
export function requestLost(id: string, reason: string, details: string | undefined, actorId: string): Deal {
  const deal = dealOf(id);
  if (deal.stage === 'lost') throw new Error('pipeline.lost.alreadyLost');
  if (pendingLost(deal)) throw new Error('pipeline.lost.alreadyPending');
  const blocked = moveBlockedReason(deal, 'lost');
  if (blocked) throw new Error(blocked);
  if (!reason?.trim()) throw new Error('pipeline.lost.reasonRequired');
  const note = details?.trim() || undefined;
  if (reason === 'other' && (note?.length ?? 0) < 3) throw new Error('pipeline.lost.detailsRequired');
  const request: LostRequest = {
    reason,
    details: note,
    fromStage: deal.stage,
    requestedBy: actorId,
    requestedAt: nowIso(),
    status: 'pending'
  };
  deal.lostRequests = [...(deal.lostRequests ?? []), request];
  if (actorRole(actorId) === 'salesManager') return decideLost(id, true, actorId);
  notify(
    'approval',
    'sales',
    { en: `Lost request on ${deal.code}`, ar: `طلب إغلاق ${deal.code} كخسارة` },
    { en: 'Waiting for the Sales Manager to approve or reject.', ar: 'بانتظار موافقة مدير المبيعات أو رفضه.' },
    `/sales/pipeline?open=${enc(deal.id)}`
  );
  return deal;
}

/** The Sales Manager approves (the deal becomes Lost with the reason) or rejects with a comment (it stays open). */
export function decideLost(id: string, approve: boolean, actorId: string, comment?: string): Deal {
  const deal = dealOf(id);
  const request = pendingLost(deal);
  if (!request) throw new Error('pipeline.lost.notPending');
  if (actorRole(actorId) !== 'salesManager') throw new Error('pipeline.lost.managerOnly');
  const note = comment?.trim() || undefined;
  if (!approve && (note?.length ?? 0) < 3) throw new Error('pipeline.lost.commentRequired');
  if (approve) applyMove(deal, 'lost', request.reason);
  Object.assign(request, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    comment: note
  });
  if (!approve)
    notify(
      'approval',
      'sales',
      { en: `Lost request on ${deal.code} rejected`, ar: `رُفض طلب إغلاق ${deal.code}` },
      { en: note ?? '', ar: note ?? '' },
      `/sales/pipeline?open=${enc(deal.id)}`
    );
  return deal;
}

export function reopenDeal(id: string, reason: string, actorId: string): Deal {
  const deal = dealOf(id);
  if (deal.stage !== 'lost') throw new Error('pipeline.reopen.blocked.notLost');
  const note = reason?.trim() ?? '';
  if (note.length < 3) throw new Error('pipeline.reopen.blocked.reason');
  const lead = leads.find((l) => l.dealId === id);
  const hasQuote = quotations.some((x) => x.dealId === id);
  const hasSurvey = surveys.some((x) => x.dealId === id);
  if (lead?.status === 'disqualified') {
    lead.status = lead.ownerId ? 'assigned' : 'new';
    setStage(deal, 'new');
    if (lead.status === 'assigned') moveCase(deal, STEP.register);
  } else {
    const stage: DealStage = hasQuote ? 'quotePrep' : hasSurvey ? 'survey' : 'contacted';
    setStage(deal, stage);
    moveCase(deal, hasQuote ? STEP.quote : hasSurvey ? STEP.survey : STEP.register);
  }
  deal.reopened = { at: nowIso(), by: actorId, reason: note };
  return deal;
}

/* ---------- Quick New: survey and BOQ ---------- */

export interface SurveyRequest {
  dealId: string;
  siteAddress: string;
  /** yyyy-mm-dd or ISO date of the visit. */
  date: string;
  engineerId: string;
}

/**
 * Schedules the site survey of a deal: its open survey, or — for a lead Sales has not converted yet — converts the
 * lead first (as moving the deal to "Site survey" does), so the survey always follows the lead → client chain.
 */
export function requestSurvey(input: SurveyRequest, actorId: string): SiteSurvey {
  const deal = dealOf(input.dealId);
  if (deal.stage === 'lost' || deal.stage === 'won' || deal.stage === 'handover') {
    throw new Error('crmForms.blocked.dealClosed');
  }
  if (!input.siteAddress?.trim()) throw new Error('crmForms.blocked.siteAddress');
  if (!input.date || Number.isNaN(new Date(input.date).getTime())) throw new Error('crmForms.blocked.date');
  if (employeeById[input.engineerId]?.dept !== 'presales') throw new Error('crmForms.blocked.engineer');
  let survey = surveys.find((s) => s.dealId === deal.id && s.status !== 'completed');
  if (!survey) {
    if (surveys.some((s) => s.dealId === deal.id)) throw new Error('crmForms.blocked.surveyDone');
    const lead = leads.find((l) => l.dealId === deal.id && (l.status === 'new' || l.status === 'assigned'));
    if (!lead) throw new Error('crmForms.blocked.noLead');
    const role = actorRole(actorId);
    // Converting a lead is a Sales step; Pre-Sales schedules surveys Sales has already requested.
    if (!role || !can(role, 'sales', 'edit')) throw new Error('crmForms.blocked.convertFirst');
    survey = convertLead(lead.id).survey;
  }
  survey.siteAddress = input.siteAddress.trim();
  return scheduleSurvey(survey.id, new Date(input.date).toISOString(), input.engineerId);
}

/**
 * Starts the BOQ of a completed survey that has none yet (completing a survey normally drafts it at once).
 * One BOQ per survey: a later change is a new BOQ version, not a second BOQ.
 */
export function startBoq(surveyId: string): BoqDocument {
  const s = must(
    surveys.find((x) => x.id === surveyId),
    'Survey'
  );
  if (s.status !== 'completed') throw new Error('crmForms.blocked.surveyNotDone');
  if (boqs.some((b) => b.surveyCode === s.code)) throw new Error('crmForms.blocked.boqExists');
  const deal = dealOf(s.dealId);
  if (deal.stage === 'lost') throw new Error('crmForms.blocked.dealClosed');
  const wf = ensureCase(deal);
  const boq = boqFromSurvey(s, clientOf(s.clientId), deal, nextCode('boq'), wf.id);
  boqs.unshift(boq);
  return boq;
}
