import type { MockImplementation } from '../lib/api';
import {
  createMaterialFromItem,
  itemLinkReview,
  linkItem,
  saveAlternatives,
  traceItem
} from '../features/items/engine';
import type { CampaignRecord, ContentPost, DesignRequest, Submittal, FollowUp, Partner } from '../types/records';
import { boqs, approvals, leads, projectHandoffs, quotations, surveys } from '../data/chain';
import { campaignById, campaigns } from '../data/campaigns';
import { clientById, clients } from '../data/clients';
import { buildClientRecords, clientBalance } from '../data/clientRecords';
import { deals } from '../data/deals';
import { employeeById, salesEngineers } from '../data/employees';
import { campaignRecords, contentPosts, designRequests, seoKeywords } from '../data/marketing';
import { followUps, partners, submittals } from '../data/salesRecords';
import { workflowCases } from '../data/workflows';
import { leadScoring, nextCode } from '../data/settings';
import { scoredLead } from '../features/sales/leadScore';
import { campaignRows } from './attribution';
import { achievedBy } from '../features/backoffice/metrics';
import {
  addSurveyAttachment,
  approveBoq,
  approveQuotation,
  assignLead,
  captureLead,
  completeCurrentStep,
  completeSurvey,
  contractsWithGate,
  convertLead,
  convertToProject,
  decideStartException,
  requestStartException,
  disqualifyLead,
  generateQuotation,
  logVerbalAcceptance,
  moveDeal,
  reopenDeal,
  requestLost,
  decideLost,
  cancelQuotation,
  proposeScheduleChange,
  reassignClients,
  recordScheduleChangeConsent,
  rateLead,
  rejectBoq,
  rejectQuotation,
  reopenBoq,
  requestSurvey,
  reviewPaymentSchedule,
  reviewScheduleChange,
  reviseQuotation,
  saveBoq,
  scheduleSurvey,
  cancelSurveyVisit,
  setLeadFollowUp,
  startBoq,
  submitBoq,
  submitQuotation,
  updateQuotationDiscount
} from '../features/handoff/engine';
import { paymentFacts } from '../features/backoffice/engine';
import { revokeLink, sendPaymentLink, sendSigningLink, withLinks } from '../features/portal/engine';
import { stepFacts } from '../features/operations/engine';
import type { clientsContract } from '../features/clients/repository';
import type { marketingContract } from '../features/marketing/repository';
import type { presalesContract } from '../features/presales/repository';
import type { salesContract } from '../features/sales/repository';
import type { workflowContract } from '../features/workflow/repository';
import { MockHttpError } from './createHandlers';
import { requireFeature } from './features';
import { adsProvider, adsProviders, applyCampaignMetrics } from './adsMock';
import { closeFollowUp, closeFollowUps, updateFollowUp, updatePartner, validSpecialty } from '../features/sales/engine';
import { updateClient } from '../features/clients/engine';
import {
  cancelDesignRequest,
  deletePost,
  updateCampaign,
  updateDesignRequest,
  updatePost
} from '../features/marketing/engine';
import {
  addSubmittalFile,
  cancelMaterialPriceChange,
  createMaterial,
  listMaterials,
  materialPriceHistory,
  setSubmittalStatus,
  updateMaterial
} from '../features/presales/engine';
import { setWonTarget, wonTargetFor } from '../features/settings/engine';
import { salesPdfMock } from './documentPdfMock';

const setStatus = <T extends { id: string; status: S }, S>(rows: T[], ids: string[], status: S) => {
  rows
    .filter((r) => ids.includes(r.id))
    .forEach((r) => {
      r.status = status;
    });
  return null;
};

const done = <T>(run: () => T) => {
  run();
  return null;
};

export const salesMock: MockImplementation<typeof salesContract> = {
  ...salesPdfMock,
  listLeads: () => leads.map((l) => scoredLead(l, followUps, leadScoring)),
  // A deal carries its lead's score.
  listDeals: () =>
    deals.map((d) => {
      const lead = leads.find((l) => l.dealId === d.id);
      return lead ? { ...d, score: scoredLead(lead, followUps, leadScoring).score } : d;
    }),
  listQuotations: () => quotations,
  listApprovals: () => approvals,
  listContracts: () => withLinks(contractsWithGate()),
  listHandoffs: () => projectHandoffs,
  listPartners: () => partners,
  listFollowUps: () => followUps,
  // The month's won-value target comes from Settings › Targets (the engineer's own, else the defaults).
  listTeam: () => salesEngineers.map((e) => ({ ...e, monthlyTarget: wonTargetFor(e.id), achieved: achievedBy(e.id) })),

  createLead: (input, { actorId }) => captureLead(input, actorId).deal,
  assignLeads: ({ ids, ownerId }, { actorId }) => done(() => ids.forEach((id) => assignLead(id, ownerId, actorId))),
  convertLeads: ({ ids }) => ids.map((id) => convertLead(id)),
  disqualifyLeads: ({ ids, reason, invalid }) => done(() => ids.forEach((id) => disqualifyLead(id, reason, invalid))),
  rateLead: ({ id, grade, reason }, { actorId }) =>
    scoredLead(rateLead(id, grade, reason, actorId), followUps, leadScoring),
  moveDeal: ({ id, stage, lostReason }) => moveDeal(id, stage, lostReason),
  reopenDeal: ({ id, reason }, { actorId }) => reopenDeal(id, reason, actorId),
  requestLost: ({ id, reason, details }, { actorId }) => requestLost(id, reason, details, actorId),
  decideLost: ({ id, approve, comment }, { actorId }) => decideLost(id, approve, actorId, comment),
  cancelQuotation: ({ id, reason }, { actorId }) => cancelQuotation(id, reason, actorId),
  updateDiscount: ({ id, value }, { actorId }) => done(() => updateQuotationDiscount(id, value, actorId)),
  submitQuotations: ({ ids }, { actorId }) => done(() => ids.forEach((id) => submitQuotation(id, actorId))),
  reviewPaymentSchedule: ({ id, approve, comment }, { actorId }) =>
    done(() => reviewPaymentSchedule(id, actorId, approve, comment)),
  proposeScheduleChange: ({ id, schedule, reason }, { actorId }) =>
    proposeScheduleChange(id, schedule, reason, actorId),
  reviewScheduleChange: ({ id, changeId, approve, comment }, { actorId }) =>
    reviewScheduleChange(id, changeId, approve, actorId, comment),
  recordScheduleChangeConsent: ({ id, changeId, evidence }, { actorId }) =>
    recordScheduleChangeConsent(id, changeId, evidence, actorId),
  reviseQuotation: ({ id, reason }, { actorId }) => done(() => reviseQuotation(id, actorId, reason)),
  approveQuotations: ({ ids }, { actorId }) => ids.map((id) => approveQuotation(id, actorId)),
  rejectQuotation: ({ id, comment }, { actorId }) => done(() => rejectQuotation(id, actorId, comment)),
  sendContractLink: ({ id, kind, otp }, { actorId }) =>
    kind === 'sign' ? sendSigningLink(id, actorId, { otp }) : sendPaymentLink(id, actorId),
  revokeContractLink: ({ id, kind }, { actorId }) => revokeLink({ contractId: id }, kind, actorId),
  logVerbalAcceptance: ({ id, note }, { actorId }) => done(() => logVerbalAcceptance(id, actorId, note)),
  requestStartException: ({ id, reason, payBy }, { actorId }) =>
    done(() => requestStartException(id, reason ?? '', payBy, actorId)),
  decideStartException: ({ id, approve, note }, { actorId }) =>
    done(() => decideStartException(id, Boolean(approve), note ?? '', actorId)),
  convertToProject: ({ id }) => convertToProject(id),
  createPartner: (input) => {
    const n = partners.length + 1;
    const created: Partner = {
      ...input,
      id: `pt-${n}`,
      code: nextCode(input.type === 'contractor' ? 'contractor' : 'consultant'),
      rating: 0,
      activeProjects: 0,
      status: 'active',
      specialty: validSpecialty(input.specialty)
    };
    partners.unshift(created);
    return created;
  },
  setPartnerStatus: ({ ids, status }) => setStatus(partners, ids, status),
  updatePartner: ({ id, ...changes }) => updatePartner(id, changes),
  createFollowUp: (input) => {
    const n = followUps.length + 1;
    const dealId = deals.find((d) => d.clientId === input.clientId)?.id ?? '';
    const created: FollowUp = { ...input, dealId, id: `fu-${n}`, code: nextCode('followUp') };
    followUps.unshift(created);
    const client = clientById[input.clientId];
    if (client) client.lastActivity = new Date().toISOString();
    return created;
  },
  setLeadFollowUp: ({ id, date }, { actorId }) => setLeadFollowUp(id, date, actorId),
  completeFollowUps: ({ ids, outcome, note }, { actorId }) => {
    closeFollowUps(ids, outcome, note, actorId);
    return null;
  },
  updateFollowUp: ({ id, ...changes }) => updateFollowUp(id, changes),
  closeFollowUp: ({ id, outcome }, { actorId }) => closeFollowUp(id, outcome, undefined, actorId),
  setTarget: ({ id, target }) => {
    if (!employeeById[id]) throw new MockHttpError(404, 'Employee not found');
    return setWonTarget(id, target);
  },
  reassignClients: ({ ids, ownerId }, { actorId }) => done(() => reassignClients(ids, ownerId, actorId))
};

export const presalesMock: MockImplementation<typeof presalesContract> = {
  listSurveys: () => surveys,
  listBoqs: () => boqs,
  getBoq: ({ code }) => {
    const doc = boqs.find((b) => b.code === code);
    if (!doc) throw new MockHttpError(404, 'BOQ not found');
    return doc;
  },
  listSubmittals: () => submittals,
  listMaterials: () => listMaterials(),

  requestSurvey: (input, { actorId }) => requestSurvey(input, actorId),
  startBoq: ({ surveyId }) => startBoq(surveyId),
  scheduleSurvey: ({ id, date, engineerId }) => done(() => scheduleSurvey(id, date, engineerId)),
  cancelSurveyVisit: ({ id, reason }, { actorId }) => cancelSurveyVisit(id, reason, actorId),
  addSurveyAttachment: ({ id, ...file }, { actorId }) => addSurveyAttachment(id, file, actorId),
  completeSurvey: ({ id, result }) => completeSurvey(id, result),
  saveBoq: ({ doc }, { actorId }) => done(() => saveBoq(doc, actorId)),
  submitBoq: ({ code, doc }, { actorId }) =>
    done(() => {
      saveBoq(doc, actorId);
      return submitBoq(code, actorId);
    }),
  approveBoq: ({ code }, { actorId }) => done(() => approveBoq(code, actorId)),
  rejectBoq: ({ code, reason }, { actorId }) => done(() => rejectBoq(code, actorId, reason)),
  reopenBoq: ({ code }) => done(() => reopenBoq(code)),
  generateQuotation: ({ code }, { actorId }) => generateQuotation(code, actorId),
  createSubmittal: (input) => {
    const n = submittals.length + 1;
    const created: Submittal = {
      ...input,
      id: `sb-${n}`,
      code: nextCode('submittal'),
      revision: 1,
      status: 'draft',
      date: new Date().toISOString()
    };
    submittals.unshift(created);
    return created;
  },
  setSubmittalStatus: ({ ids, status, reason }, { actorId }) =>
    done(() => setSubmittalStatus(ids, status, actorId, reason)),
  createMaterial: (input, { actorId }) => createMaterial(input, actorId),
  updateMaterial: ({ id, ...changes }, { actorId }) => updateMaterial(id, changes, actorId),
  materialPriceHistory: ({ id }, { actorId }) => materialPriceHistory(id, actorId),
  cancelMaterialPriceChange: ({ id, changeId }, { actorId }) => cancelMaterialPriceChange(id, changeId, actorId),
  listItemLinks: () => itemLinkReview(),
  traceItem: ({ sku }) => traceItem(sku),
  linkItem: ({ materialId, itemId }, { actorId }) => linkItem(materialId, itemId, actorId),
  createMaterialFromItem: ({ itemId, ...input }, { actorId }) => createMaterialFromItem(itemId, input, actorId),
  saveMaterialAlternatives: ({ id, alternatives }, { actorId }) => saveAlternatives(id, alternatives, actorId),
  addSubmittalFile: ({ id, ...file }, { actorId }) => addSubmittalFile(id, file, actorId)
};

/** Content calendar, design requests and website & SEO answer only while Settings › Features has digital marketing on. */
const digital = <T>(run: () => T): T => {
  requireFeature('digitalMarketing');
  return run();
};

export const marketingMock: MockImplementation<typeof marketingContract> = {
  listCampaigns: () => campaignRows(),
  listContent: () => digital(() => contentPosts),
  listDesignRequests: () => digital(() => designRequests),
  listSeoKeywords: () => digital(() => seoKeywords),

  createCampaign: ({ name, channel, budget, startDate, endDate }) => {
    const id = nextCode('campaign');
    const campaign = { id, name: { en: name, ar: name }, channel };
    campaigns.push(campaign);
    campaignById[id] = campaign;
    campaignRecords.push({ id, status: 'planned', budget, spent: 0, impressions: 0, clicks: 0, startDate, endDate });
    return campaign;
  },
  updateCampaign: ({ id, ...changes }) => updateCampaign(id, changes),
  updateCampaignMetrics: ({ id, spent, impressions, clicks }) =>
    done(() => applyCampaignMetrics(id, { spent, impressions, clicks }, 'manual')),
  listAdsIntegrations: () => Object.values(adsProviders).map((p) => p.status()),
  testAdsIntegration: ({ provider, accountId }) => adsProvider(provider).connect(accountId),
  disconnectAdsIntegration: ({ provider }) => adsProvider(provider).disconnect(),
  // Campaign metrics only: the provider reads spend, impressions and clicks; no lead is created.
  syncCampaignMetrics: async ({ id, provider, from, to }) => {
    if (!campaignRecords.some((r) => r.id === id)) throw new MockHttpError(404, 'Campaign not found');
    const metrics = await adsProvider(provider).syncCampaignMetrics(id, { from, to });
    applyCampaignMetrics(id, metrics, metrics.source, metrics.fetchedAt);
    return metrics;
  },
  setCampaignStatus: ({ ids, status }) =>
    setStatus<CampaignRecord, CampaignRecord['status']>(campaignRecords, ids, status),
  createPost: (post) =>
    digital(() => {
      const n = contentPosts.length + 1;
      const created = { ...post, id: `cp-${n}`, code: nextCode('contentPost') };
      contentPosts.unshift(created);
      return created;
    }),
  setPostStatus: ({ ids, status }) =>
    digital(() => setStatus<ContentPost, ContentPost['status']>(contentPosts, ids, status)),
  createDesignRequest: (req) =>
    digital(() => {
      const n = designRequests.length + 1;
      const created = { ...req, id: `dr-${n}`, code: nextCode('designRequest') };
      designRequests.unshift(created);
      return created;
    }),
  setDesignStatus: ({ ids, status }) =>
    digital(() => setStatus<DesignRequest, DesignRequest['status']>(designRequests, ids, status)),
  updatePost: ({ id, ...changes }) => digital(() => updatePost(id, changes)),
  deletePost: ({ id }) => digital(() => deletePost(id)),
  updateDesignRequest: ({ id, ...changes }) => digital(() => updateDesignRequest(id, changes)),
  cancelDesignRequest: ({ id }) => digital(() => cancelDesignRequest(id))
};

export const clientsMock: MockImplementation<typeof clientsContract> = {
  // What a client owes comes from its invoices; the figure is never stored.
  list: () => clients.map((c) => ({ ...c, outstanding: clientBalance(c.id) })),
  get360: ({ id }) => {
    const client = clientById[id];
    if (!client) throw new MockHttpError(404, 'Client not found');
    return { client: { ...client, outstanding: clientBalance(id) }, ...buildClientRecords(client) };
  },
  update: ({ id, ...details }) => updateClient(id, details)
};

export const workflowMock: MockImplementation<typeof workflowContract> = {
  listCases: () => workflowCases,
  getFacts: ({ id }) => {
    const wf = workflowCases.find((c) => c.id === id);
    if (!wf) throw new MockHttpError(404, 'Case not found');
    const { project, mr, po, pr, testsDone, testsTotal } = stepFacts(wf, 0);
    const { invoice, amc } = paymentFacts(wf);
    return { project, mr, po, pr, testsDone, testsTotal, invoice, amc };
  },
  advance: ({ id }, { actorId }) => done(() => completeCurrentStep(id, actorId))
};
