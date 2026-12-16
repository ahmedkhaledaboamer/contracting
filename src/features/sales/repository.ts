import type { Deal, DealStage, Employee } from '../../types/domain';
import type {
  ApprovalRequest,
  Contract,
  FollowUp,
  Lead,
  Partner,
  ProjectHandoff,
  PaymentMilestone,
  Quotation,
  ScheduleChange
} from '../../types/records';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  clientKeys,
  contractKeys,
  dealKeys,
  followUpKeys,
  leadKeys,
  partnerKeys,
  projectKeys,
  salesChainKeys,
  summaryKeys,
  teamKeys,
  salesTargetKeys
} from '../../lib/api/queryKeys';
import type { approveQuotation, convertLead, LeadInput, moveDeal } from '../handoff/engine';
import type { FollowUpChanges, PartnerChanges } from './engine';
import type { PublicLinkSummary } from '../../types/portal';
import type { IssuedPdf } from '../documents/issuedPdf';

export type NewLeadInput = LeadInput;
export type NewPartner = Omit<Partner, 'id' | 'code' | 'rating' | 'activeProjects' | 'status'>;
export type NewFollowUp = Omit<FollowUp, 'id' | 'code' | 'dealId'>;

export interface MoveDealInput {
  id: string;
  stage: DealStage;
  lostReason?: string;
}

export const salesContract = {
  listLeads: read<Lead[]>('/sales/leads'),
  listDeals: read<Deal[]>('/sales/deals'),
  listQuotations: read<Quotation[]>('/sales/quotations'),
  listApprovals: read<ApprovalRequest[]>('/sales/approvals'),
  listContracts: read<Contract[]>('/sales/contracts'),
  /** INT-03: the server PDF of an approved quotation, kept as issued (the screens print in the browser). */
  quotationPdf: read<IssuedPdf, { id: string }>('/sales/quotations/:id/pdf'),
  /** INT-03: the server PDF of a contract, kept as issued. */
  contractPdf: read<IssuedPdf, { id: string }>('/sales/contracts/:id/pdf'),
  listHandoffs: read<ProjectHandoff[]>('/sales/handoffs'),
  listPartners: read<Partner[]>('/sales/partners'),
  listFollowUps: read<FollowUp[]>('/sales/follow-ups'),
  listTeam: read<Employee[]>('/sales/team'),

  /** SAL-03: start before the first payment; only the GM or CEO allow it, never whoever asked. */
  requestStartException: write<null, { id: string; reason: string; payBy?: string }>(
    'POST',
    '/sales/contracts/:id/start-exception',
    salesChainKeys
  ),
  decideStartException: write<null, { id: string; approve: boolean; note: string }>(
    'POST',
    '/sales/contracts/:id/start-exception/decide',
    salesChainKeys
  ),

  createLead: write<Deal, NewLeadInput>('POST', '/sales/leads', salesChainKeys),
  assignLeads: write<null, { ids: string[]; ownerId: string }>('POST', '/sales/leads/assign', salesChainKeys),
  convertLeads: write<ReturnType<typeof convertLead>[], { ids: string[] }>(
    'POST',
    '/sales/leads/convert',
    salesChainKeys
  ),
  /** `invalid`: a wrong number or spam, as opposed to a customer who is not a fit. */
  disqualifyLeads: write<null, { ids: string[]; reason: string; invalid?: boolean }>(
    'POST',
    '/sales/leads/disqualify',
    salesChainKeys
  ),
  /** Grades a lead by hand, with the reason; no grade goes back to its score. */
  rateLead: write<Lead, { id: string; grade: 'hot' | 'warm' | 'cold' | null; reason: string }>(
    'PATCH',
    '/sales/leads/:id/rating',
    [leadKeys.all]
  ),
  moveDeal: write<ReturnType<typeof moveDeal>, MoveDealInput>('PATCH', '/sales/deals/:id/stage', [
    ...salesChainKeys,
    projectKeys.all
  ]),
  /** Reopens a lost deal with a reason; it returns to the stage its records support. */
  reopenDeal: write<Deal, { id: string; reason: string }>('POST', '/sales/deals/:id/reopen', salesChainKeys),
  /** Asks to close the deal as Lost; it stays in its stage until the Sales Manager decides. */
  requestLost: write<Deal, { id: string; reason: string; details?: string }>(
    'POST',
    '/sales/deals/:id/lost-request',
    salesChainKeys
  ),
  /** The Sales Manager's decision on a Lost request; `comment` is required to reject. */
  decideLost: write<Deal, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/sales/deals/:id/lost-decision',
    salesChainKeys
  ),
  /** Cancels a quotation before the customer signs, with a reason; its approval and signing link are withdrawn. */
  cancelQuotation: write<Quotation, { id: string; reason: string }>(
    'POST',
    '/sales/quotations/:id/cancel',
    salesChainKeys
  ),
  updateDiscount: write<null, { id: string; value: number }>('PATCH', '/sales/quotations/:id/discount', salesChainKeys),
  submitQuotations: write<null, { ids: string[] }>('POST', '/sales/quotations/submit', salesChainKeys),
  reviewPaymentSchedule: write<null, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/sales/quotations/:id/payment-review',
    salesChainKeys
  ),
  /** Sales proposes a new payment schedule; it applies only after Accounts, the GM and the customer approve. */
  proposeScheduleChange: write<ScheduleChange, { id: string; schedule: PaymentMilestone[]; reason: string }>(
    'POST',
    '/sales/quotations/:id/schedule-changes',
    salesChainKeys
  ),
  /** Accounts, then the GM. A rejection needs a reason. */
  reviewScheduleChange: write<ScheduleChange, { id: string; changeId: string; approve: boolean; comment?: string }>(
    'POST',
    '/sales/quotations/:id/schedule-changes/:changeId/review',
    salesChainKeys
  ),
  /** Sales documents the customer approval; the new schedule applies now. */
  recordScheduleChangeConsent: write<ScheduleChange, { id: string; changeId: string; evidence: string }>(
    'POST',
    '/sales/quotations/:id/schedule-changes/:changeId/consent',
    salesChainKeys
  ),
  /** The next version, approved again; before the customer signs. An approved one needs the reason. */
  reviseQuotation: write<null, { id: string; reason?: string }>('POST', '/sales/quotations/:id/revise', salesChainKeys),
  approveQuotations: write<ReturnType<typeof approveQuotation>[], { ids: string[] }>(
    'POST',
    '/sales/quotations/approve',
    salesChainKeys
  ),
  rejectQuotation: write<null, { id: string; comment: string }>('POST', '/sales/quotations/:id/reject', salesChainKeys),
  /** Sends the customer a signing or payment link: SMS for individuals (B2C), email for companies (B2B). */
  sendContractLink: write<PublicLinkSummary, { id: string; kind: 'sign' | 'pay'; otp?: boolean }>(
    'POST',
    '/sales/contracts/:id/links',
    [contractKeys.all]
  ),
  /** Closes the active link of that kind at once. Signed pages stay signed. */
  revokeContractLink: write<PublicLinkSummary, { id: string; kind: 'sign' | 'pay' }>(
    'POST',
    '/sales/contracts/:id/links/revoke',
    [contractKeys.all]
  ),
  /** Progress only: records that the customer agreed verbally. It is not a signature and unlocks nothing. */
  logVerbalAcceptance: write<null, { id: string; note: string }>('POST', '/sales/contracts/:id/verbal-acceptance', [
    contractKeys.all
  ]),
  convertToProject: write<ProjectHandoff, { id: string }>('POST', '/sales/contracts/:id/convert', [
    ...salesChainKeys,
    projectKeys.all
  ]),
  createPartner: write<Partner, NewPartner>('POST', '/sales/partners', [partnerKeys.all]),
  setPartnerStatus: write<null, { ids: string[]; status: Partner['status'] }>('PATCH', '/sales/partners/status', [
    partnerKeys.all
  ]),
  /** Corrects a contractor's or consultant's name, type, city, contact and phone. */
  updatePartner: write<Partner, { id: string } & PartnerChanges>('PATCH', '/sales/partners/:id', [partnerKeys.all]),
  createFollowUp: write<FollowUp, NewFollowUp>('POST', '/sales/follow-ups', [
    followUpKeys.all,
    clientKeys.all,
    ...summaryKeys
  ]),
  setLeadFollowUp: write<Lead, { id: string; date: string }>('PATCH', '/sales/leads/:id/follow-up', [
    leadKeys.all,
    ...summaryKeys
  ]),
  /** Closes the chosen open follow-ups with one outcome and an optional note. */
  completeFollowUps: write<null, { ids: string[]; outcome: string; note?: string }>(
    'POST',
    '/sales/follow-ups/complete',
    [followUpKeys.all, ...summaryKeys]
  ),
  /** Reschedules an open follow-up or changes its channel and subject. */
  updateFollowUp: write<FollowUp, { id: string } & FollowUpChanges>('PATCH', '/sales/follow-ups/:id', [
    followUpKeys.all,
    ...summaryKeys
  ]),
  /** Closes one follow-up with its outcome. */
  closeFollowUp: write<FollowUp, { id: string; outcome: string }>('POST', '/sales/follow-ups/:id/close', [
    followUpKeys.all,
    clientKeys.all,
    ...summaryKeys
  ]),
  /** This month's won-value target: saved as the engineer's own targets in Settings › Targets. */
  setTarget: write<null, { id: string; target: number }>('PATCH', '/sales/team/:id/target', [
    teamKeys.all,
    salesTargetKeys.all,
    ...summaryKeys
  ]),
  reassignClients: write<null, { ids: string[]; ownerId: string }>('POST', '/clients/reassign', [
    clientKeys.all,
    dealKeys.all,
    leadKeys.all,
    contractKeys.all,
    ...summaryKeys
  ])
};

export const salesRepository = createRepository(salesContract, apiClient, 'sales');
