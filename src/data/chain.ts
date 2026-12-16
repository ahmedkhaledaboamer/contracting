import type { DealStage, SystemId, WorkflowCase } from '../types/domain';
import type {
  ApprovalRequest,
  Contract,
  ContractPage,
  Lead,
  ProjectHandoff,
  Quotation,
  QuotationStatus,
  SiteSurvey
} from '../types/records';
import { initialBoq, type BoqDocument } from './boq';
import { clientById } from './clients';
import { deals } from './deals';
import { workflowCases } from './workflows';
import { between } from './seed';
import { cityById } from '../config/cities';
import { featureOn, nextCode, type SequenceId } from './settings';
import { daysAgo, daysFromNow } from '../lib/dates';
import { applyDiscount, boqTotals, quotationFromBoq } from '../utils/boq';
import { boqFromSurvey } from './boqDraft';
import { defaultPaymentSchedule } from '../config/settingsDefaults';
import { branchForCity } from '../config/cities';

/** Live Phase 1 records. The hand-off engine mutates these arrays in place so every screen stays in sync. */
export const leads: Lead[] = [];
export const surveys: SiteSurvey[] = [];
export const boqs: BoqDocument[] = [];
export const quotations: Quotation[] = [];
export const approvals: ApprovalRequest[] = [];
export const contracts: Contract[] = [];
export const projectHandoffs: ProjectHandoff[] = [];

/** The pages a client signs. A contract counts as signed only when every page is. */
export function contractPages(signedAt?: string, signedBy?: string): ContractPage[] {
  const pages: Pick<ContractPage, 'id' | 'document' | 'label'>[] = [
    { id: 'q-price', document: 'quotation', label: { en: 'Price summary', ar: 'ملخص السعر' } },
    { id: 'q-scope', document: 'quotation', label: { en: 'Scope & quantities', ar: 'النطاق والكميات' } },
    { id: 'q-validity', document: 'quotation', label: { en: 'Validity & exclusions', ar: 'الصلاحية والاستثناءات' } },
    { id: 'c-parties', document: 'contract', label: { en: 'Parties & site', ar: 'الأطراف والموقع' } },
    { id: 'c-payment', document: 'contract', label: { en: 'Payment schedule', ar: 'جدول الدفعات' } },
    { id: 'c-obligations', document: 'contract', label: { en: 'Timeline & obligations', ar: 'الجدول والالتزامات' } },
    { id: 'c-terms', document: 'contract', label: { en: 'Terms & conditions', ar: 'الشروط والأحكام' } },
    { id: 'c-warranty', document: 'contract', label: { en: 'Warranty & handover', ar: 'الضمان والتسليم' } }
  ];
  return pages.map((p) => ({
    ...p,
    signedAt,
    signedBy,
    method: signedAt ? ('typed' as const) : undefined,
    version: signedAt ? 1 : undefined
  }));
}

/** The consultant and contractor on a deal; Sales links them while the deal is open. */
export function partnersFor(dealId: string): { consultantId: string; contractorId: string } {
  const n = Number(dealId.split('-')[1]) || 1;
  return { consultantId: `pt-${7 + (n % 6)}`, contractorId: `pt-${1 + (n % 6)}` };
}

/**
 * Abu Dhabi emirate surveys go to the Abu Dhabi pre-sales engineer, the rest to Dubai; with one branch (Settings ›
 * Features, GEN-02) all go to the head office's.
 */
export function surveyEngineerFor(cityId: string): string {
  return featureOn('multiBranch') && branchForCity(cityId) === 'abuDhabi' ? 'emp-18' : 'emp-10';
}

const followUpDate = (offset: number) => (offset < 0 ? daysAgo(-offset) : daysFromNow(offset));

/** How far a deal has travelled: 0 lead · 1 assigned · 2 survey · 3 BOQ · 4 quote · 5 approval · 6 contract · 7 signed · 8 project. */
const levelByStage: Record<DealStage, number> = {
  new: 0,
  contacted: 1,
  meeting: 1,
  survey: 2,
  quotePrep: 4,
  quoteSent: 5,
  negotiation: 6,
  won: 7,
  handover: 8,
  lost: 4
};
const stageByCaseIndex: DealStage[] = ['new', 'new', 'survey', 'survey', 'quotePrep', 'quoteSent', 'negotiation'];

function activeIndex(wf: WorkflowCase): number {
  const i = wf.steps.findIndex((s) => s.status === 'active' || s.status === 'blocked');
  return i === -1 ? wf.steps.length - 1 : i;
}

const boqRejectReasons = [
  'Blockwork and plaster quantities do not match the survey drawings.',
  'Labour hours are too low for the number of floors.',
  'Add the waterproofing of the roof and wet areas.'
];

/**
 * An approved (quoted) BOQ: first submitted a few days after the survey and approved by the Technical Manager.
 * Every third one was returned once and resubmitted as version 2, so the revision report has history to show.
 */
function seedApprovedBoq(boq: BoqDocument, i: number, surveyDoneAgo: number) {
  const submittedAgo = surveyDoneAgo - between(i * 47, 1, 3);
  const approvedAgo = submittedAgo - between(i * 53, 2, 4);
  boq.approvedBy = 'emp-11';
  boq.firstSubmittedAt = daysAgo(submittedAgo);
  boq.approvedAt = daysAgo(approvedAgo);
  if (i % 3 !== 0) return;
  const rejectedAgo = submittedAgo - 1;
  boq.history = [
    {
      version: 1,
      replacedAt: daysAgo(rejectedAgo),
      replacedBy: boq.surveyBy,
      status: 'rejected',
      items: boq.items.map((it) => ({ ...it, qty: Math.max(1, Math.round(it.qty * 0.85)) })),
      costs: { ...boq.costs, labor: Math.round(boq.costs.labor * 0.8) },
      discount: boq.discount,
      serviceMargin: boq.serviceMargin
    }
  ];
  boq.version = 2;
  boq.rejections = [
    { version: 1, at: daysAgo(rejectedAgo), by: 'emp-11', reason: boqRejectReasons[i % boqRejectReasons.length] }
  ];
}

deals.forEach((d, i) => {
  const wf = workflowCases.find((c) => c.dealId === d.id);
  const idx = wf ? activeIndex(wf) : -1;
  if (wf) {
    d.stage = stageByCaseIndex[idx] ?? 'handover';
    d.lostReason = undefined;
  }
  const level = wf ? (idx >= 7 ? 8 : idx) : d.stage === 'new' && i % 2 ? 1 : levelByStage[d.stage];
  const lost = d.stage === 'lost';
  const client = clientById[d.clientId];
  // A deal on a workflow case uses the codes on its steps; the others take the next number of each sequence.
  const code = (step: number, sequence: SequenceId) => wf?.steps[step]?.recordCode ?? nextCode(sequence);
  const contact = client.contacts[0];
  const leadCode = code(0, 'lead');

  leads.push({
    id: `ld-${i + 1}`,
    code: leadCode,
    name: client.name,
    clientId: client.id,
    dealId: d.id,
    campaignId: d.campaignId,
    contact: contact.name,
    phone: contact.phone,
    email: contact.email,
    cityId: client.cityId,
    systems: d.systems,
    projectType: d.projectType,
    value: d.value,
    currency: d.currency,
    ownerId: d.ownerId,
    score: d.score,
    status: level === 0 ? 'new' : level === 1 ? 'assigned' : 'converted',
    createdAt: d.createdAt,
    clientType: client.type === 'individual' ? 'individual' : 'company',
    // Open leads carry a next follow-up date; some are already past due so the aging report has data.
    nextFollowUp: level < 2 ? followUpDate(between(i * 43 + 5, -18, 10)) : undefined,
    assignmentHistory: level === 0 ? [] : [{ at: d.createdAt, by: 'emp-3', to: d.ownerId }]
  });
  if (level < 2) return;
  if (client.status === 'prospect') client.status = 'active';

  const points = Object.fromEntries(d.systems.map((s: SystemId, k) => [s, between(i * 11 + k, 6, 48)])) as Partial<
    Record<SystemId, number>
  >;
  // Completed surveys: requested, scheduled, then done a few days later, so turnaround reports have a spread.
  const doneAgo = level > 3 ? between(i * 7, 9, 30) : between(i * 7, 3, 5);
  const scheduledAgo = doneAgo + between(i * 5, 0, 2);
  const requestedAgo = scheduledAgo + between(i * 3, 1, 5);
  const survey: SiteSurvey = {
    id: `ss-${i + 1}`,
    code: code(2, 'survey'),
    title: d.title,
    clientId: client.id,
    dealId: d.id,
    ownerId: d.ownerId,
    engineerId: surveyEngineerFor(client.cityId),
    cityId: client.cityId,
    systems: d.systems,
    projectType: d.projectType,
    status: level > 2 ? 'completed' : i % 2 ? 'scheduled' : 'requested',
    requestedAt: daysAgo(level > 2 ? requestedAgo : between(i * 3, 12, 40)),
    scheduledAt: level > 2 ? daysAgo(scheduledAgo) : i % 2 ? daysFromNow(between(i, 1, 9)) : undefined,
    completedAt: level > 2 ? daysAgo(doneAgo) : undefined,
    floors: between(i * 13, 1, 12),
    areaSqm: between(i * 17, 240, 6800),
    points,
    notes: level > 2 ? 'Levels and setting-out confirmed with the site engineer.' : undefined,
    siteAddress: `Plot ${between(i * 7, 10, 480)}, ${cityById[client.cityId]?.name.en ?? 'Dubai'}`
  };
  surveys.push(survey);
  if (level < 3) return;

  let boq: BoqDocument;
  if (wf && wf.id === initialBoq.workflowId) {
    boq = initialBoq;
    boq.dealId = d.id;
    boq.ownerId = d.ownerId;
    boq.clientId = client.id;
    boq.surveyCode = survey.code;
    boq.surveyBy = survey.engineerId;
    boq.currency = client.currency;
    boq.vat = client.vat;
  } else {
    boq = boqFromSurvey(survey, client, d, code(3, 'boq'), wf?.id ?? '');
    const sell = boqTotals(boq).net;
    const factor = sell > 0 ? d.value / sell : 1;
    boq.items = boq.items.map((it) => ({ ...it, qty: Math.max(1, Math.round(it.qty * factor)) }));
    boq.costs = {
      labor: Math.round(boq.costs.labor * factor),
      programming: Math.round(boq.costs.programming * factor),
      other: Math.round(boq.costs.other * factor)
    };
    // Deals preparing a quote: every other BOQ still waits for the Technical Manager's review (no quotation yet).
    const awaitingReview = level === 4 && !lost && i % 2 === 0;
    boq.status = awaitingReview ? 'submitted' : level > 3 ? 'quoted' : 'draft';
    if (awaitingReview) boq.firstSubmittedAt = daysAgo(between(i * 5, 1, 3));
    if (level > 3 && !awaitingReview) seedApprovedBoq(boq, i, doneAgo);
    boq.discount = level > 3 ? between(i * 19, 0, 14) : 0;
  }
  boqs.push(boq);
  if (level < 4 || boq.status === 'submitted') {
    d.value = Math.round(boqTotals(boq).net);
    return;
  }

  const status: QuotationStatus = lost
    ? 'rejected'
    : level === 4
      ? 'draft'
      : level === 5
        ? 'pendingApproval'
        : 'approved';
  const q = applyDiscount(
    quotationFromBoq(boq, `qt-${i + 1}`, code(4, 'quotation'), status, level >= 6 ? 2 : 1),
    boq.discount
  );
  q.createdAt = daysAgo(between(i * 23, 2, 30));
  // Sent quotations: every other one has passed the Accounts review and waits for the GM, so both steps have work.
  const awaitingGm = level === 5 && i % 2 === 1;
  q.paymentReview = level === 4 ? 'draft' : level === 5 ? (awaitingGm ? 'gmPending' : 'accountsPending') : 'approved';
  if (lost) q.rejection = { en: 'Client went with a lower offer.', ar: 'اختار العميل عرضاً أقل سعراً.' };
  quotations.push(q);
  d.value = q.net;
  if (level < 5) return;

  if (awaitingGm) {
    approvals.push({
      id: `ap-${i + 1}-acc`,
      code: code(5, 'quotationApproval'),
      quotationId: q.id,
      stage: 'accounts',
      requestedBy: d.ownerId,
      requestedAt: daysAgo(between(i * 31, 3, 6)),
      status: 'approved',
      decidedBy: 'emp-13',
      decidedAt: daysAgo(2)
    });
  }
  approvals.push({
    id: `ap-${i + 1}`,
    code: code(5, 'quotationApproval'),
    quotationId: q.id,
    stage: level === 5 && !awaitingGm ? 'accounts' : 'gm',
    requestedBy: d.ownerId,
    requestedAt: daysAgo(between(i * 31, 1, 6)),
    status: level === 5 ? 'pending' : 'approved',
    decidedBy: level === 5 ? undefined : i % 2 ? 'emp-1' : 'emp-2',
    decidedAt: level === 5 ? undefined : daysAgo(1)
  });
  if (level < 6) return;

  const contract: Contract = {
    id: `ct-${i + 1}`,
    code: code(6, 'contract'),
    title: q.title,
    clientId: client.id,
    dealId: d.id,
    ownerId: d.ownerId,
    quotationId: q.id,
    quotationCode: q.code,
    currency: q.currency,
    value: q.net,
    total: q.total,
    milestones: defaultPaymentSchedule,
    version: 1,
    pages: [],
    events: [],
    status: level === 6 ? 'draft' : level === 7 ? 'signed' : 'converted',
    createdAt: daysAgo(between(i * 37, 1, 20)),
    signedAt: level > 6 ? daysAgo(between(i * 41, 1, 15)) : undefined
  };
  contract.pages = contractPages(contract.signedAt, contract.signedAt ? client.contacts[0]?.name.en : undefined);
  contracts.push(contract);
  if (level < 8) return;

  contract.projectCode = code(10, 'project');
  projectHandoffs.push({
    id: `ph-${i + 1}`,
    code: contract.projectCode,
    title: q.title,
    clientId: client.id,
    ownerId: d.ownerId,
    dealId: d.id,
    ...partnersFor(d.id),
    leadCode,
    surveyCode: survey.code,
    boqCode: boq.code,
    quotationCode: q.code,
    contractCode: contract.code,
    currency: q.currency,
    value: q.net,
    systems: d.systems,
    boqItems: boq.items,
    milestones: contract.milestones,
    projectType: q.projectType,
    createdAt: contract.signedAt ?? contract.createdAt,
    status: 'readyForTechnical'
  });
});
