import { describe, expect, it } from 'vitest';
import {
  addSurveyAttachment,
  approveBoq,
  approveQuotation,
  assignLead,
  captureLead,
  completeCurrentStep,
  completeSurvey,
  convertLead,
  decideLost,
  moveDeal,
  requestLost,
  generateQuotation,
  proposeScheduleChange,
  reassignClients,
  recordScheduleChangeConsent,
  reviewPaymentSchedule,
  reviewScheduleChange,
  scheduleSurvey,
  setLeadFollowUp,
  submitBoq,
  submitQuotation,
  updateQuotationDiscount,
  type LeadInput
} from './handoff/engine';
import { computeAutomaticAlerts, resetAutomaticAlertsForTests } from './alerts/engine';
import { agingBucket, followUpAging, isLeadFollowUpOverdue } from './sales/followUpAging';
import { costPerLead, returnOnSpend } from './marketing/metrics';
import { paymentSchedule as defaultMilestones } from '../data/settings';
import { clientById } from '../data/clients';
import { followUps } from '../data/salesRecords';
import { workflowCases } from '../data/workflows';
import { campaignMetricsSchema } from './marketing/schemas';
import type { AppNotification } from '../types/domain';
import type { Lead } from '../types/records';

const SALES_MANAGER = 'emp-3';
const SALES_ENGINEER = 'emp-4';
const TECH_MANAGER = 'emp-11';
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const DAY = 86_400_000;

let serial = 0;
const unique = () => `${Date.now()}${++serial}`;

function leadInput(overrides: Partial<LeadInput> = {}): LeadInput {
  const token = unique();
  return {
    name: `Sales rules ${token}`,
    contact: `Contact ${token}`,
    phone: `+97155${token.slice(-7)}`,
    email: `sales-rules-${token}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-002',
    systems: ['masonry'],
    projectType: 'fitout',
    value: 25_000,
    ownerId: SALES_ENGINEER,
    ...overrides
  };
}

function quotation() {
  const { deal, lead } = captureLead(leadInput());
  const { survey } = convertLead(lead.id);
  const { boq } = completeSurvey(survey.id);
  submitBoq(boq.code);
  approveBoq(boq.code, TECH_MANAGER);
  return { deal, lead, survey, boq, quotation: generateQuotation(boq.code) };
}

const schedule = (...percents: number[]) =>
  percents.map((percent, i) => ({ label: { en: `Part ${i + 1}`, ar: `جزء ${i + 1}` }, percent }));

describe('payment schedule', () => {
  it('defaults to 40 / 40 / 20: 26,250 AED becomes 10,500 / 10,500 / 5,250', () => {
    expect(defaultMilestones.map((m) => m.percent)).toEqual([40, 40, 20]);
    expect(defaultMilestones.map((m) => (26_250 * m.percent) / 100)).toEqual([10_500, 10_500, 5_250]);
    expect(quotation().quotation.paymentSchedule.map((m) => m.percent)).toEqual([40, 40, 20]);
  });

  it('records the BOQ version a quotation was built on', () => {
    const { boq, quotation: q } = quotation();
    expect(q.boqCode).toBe(boq.code);
    expect(q.boqVersion).toBe(boq.version);
  });

  it('changes only after Sales → Accounts → GM → documented customer approval, in that order', () => {
    const { quotation: q } = quotation();
    expect(() => proposeScheduleChange(q.id, schedule(50, 30), 'Customer cash flow', SALES_ENGINEER)).toThrow(
      'quotes.schedule.totalRule'
    );
    expect(() => proposeScheduleChange(q.id, schedule(50, 50), 'Accounts', ACCOUNTANT)).toThrow(
      'quotes.schedule.salesOnly'
    );
    const change = proposeScheduleChange(q.id, schedule(30, 50, 20), 'Customer cash flow', SALES_ENGINEER);
    expect(change.status).toBe('accountsPending');
    expect(q.paymentSchedule.map((m) => m.percent)).toEqual([40, 40, 20]);

    // The GM cannot step in for Accounts, Sales cannot review, and consent cannot come first.
    expect(() => reviewScheduleChange(q.id, change.id, true, GM)).toThrow('quotes.schedule.wrongApprover');
    expect(() => reviewScheduleChange(q.id, change.id, true, SALES_MANAGER)).toThrow('quotes.schedule.wrongApprover');
    expect(() => recordScheduleChangeConsent(q.id, change.id, 'Email', SALES_ENGINEER)).toThrow(
      'quotes.schedule.wrongStage'
    );

    reviewScheduleChange(q.id, change.id, true, ACCOUNTANT);
    expect(change.status).toBe('gmPending');
    expect(() => reviewScheduleChange(q.id, change.id, true, ACCOUNTANT)).toThrow('quotes.schedule.wrongApprover');
    reviewScheduleChange(q.id, change.id, true, GM);
    expect(change.status).toBe('customerPending');
    expect(q.paymentSchedule.map((m) => m.percent)).toEqual([40, 40, 20]);

    expect(() => recordScheduleChangeConsent(q.id, change.id, '  ', SALES_ENGINEER)).toThrow(
      'quotes.schedule.evidenceRequired'
    );
    recordScheduleChangeConsent(q.id, change.id, 'Signed letter 12 Nov', SALES_ENGINEER);
    expect(change.status).toBe('applied');
    expect(q.paymentSchedule.map((m) => m.percent)).toEqual([30, 50, 20]);
  });

  it('a rejection needs a reason and ends the change; only one change is open at a time', () => {
    const { quotation: q } = quotation();
    const change = proposeScheduleChange(q.id, schedule(100), 'Single payment', SALES_ENGINEER);
    expect(() => proposeScheduleChange(q.id, schedule(100), 'Again', SALES_ENGINEER)).toThrow(
      'quotes.schedule.openChange'
    );
    expect(() => reviewScheduleChange(q.id, change.id, false, ACCOUNTANT)).toThrow('quotes.schedule.reasonRequired');
    reviewScheduleChange(q.id, change.id, false, ACCOUNTANT, 'Too risky');
    expect(change.status).toBe('rejected');
    expect(q.paymentSchedule.map((m) => m.percent)).toEqual([40, 40, 20]);
  });
});

describe('workflow tracker', () => {
  it('only completes the GM approval; every other step says who it waits for, as the backend', () => {
    const { deal, quotation: q } = quotation();
    const wf = workflowCases.find((c) => c.dealId === deal.id)!;
    // The quotation step is Sales' own submission on the quotation page; the tracker does not submit for them.
    expect(() => completeCurrentStep(wf.id, GM)).toThrow('workflow.waiting.step');
    expect(q.status).toBe('draft');
    submitQuotation(q.id, SALES_ENGINEER);
    expect(q.paymentReview).toBe('accountsPending');
    expect(() => completeCurrentStep(wf.id, GM)).toThrow('workflow.waiting.accountsReview');
    reviewPaymentSchedule(q.id, ACCOUNTANT, true);
    expect(() => completeCurrentStep(wf.id, SALES_MANAGER)).toThrow('workflow.waiting.step');
    completeCurrentStep(wf.id, GM);
    expect(q.status).toBe('approved');
    expect(() => completeCurrentStep(wf.id, GM)).toThrow('workflow.waiting.customerSignature');
  });

  it('leaves the BOQ to its owner and its approval to the Technical Manager', () => {
    const { lead } = captureLead(leadInput());
    const { survey } = convertLead(lead.id);
    const { boq } = completeSurvey(survey.id);
    const wf = workflowCases.find((c) => c.dealId === lead.dealId)!;
    expect(() => completeCurrentStep(wf.id, GM)).toThrow('workflow.waiting.step');
    expect(boq.status).toBe('draft');
    submitBoq(boq.code);
    expect(() => completeCurrentStep(wf.id, GM)).toThrow('workflow.waiting.boqReview');
    expect(boq.status).toBe('submitted');
  });

  it('GM approval follows the Accounts review', () => {
    const { quotation: q } = quotation();
    submitQuotation(q.id, SALES_ENGINEER);
    expect(() => approveQuotation(q.id, GM)).toThrow('quotes.accountsReviewRequired');
  });

  it('a quotation is never approved by whoever priced or sent it', () => {
    const { quotation: q } = quotation();
    updateQuotationDiscount(q.id, 3, GM);
    submitQuotation(q.id, SALES_ENGINEER);
    reviewPaymentSchedule(q.id, 'emp-13', true);
    expect(() => approveQuotation(q.id, GM)).toThrow('quotes.blocked.ownQuote');
    expect(approveQuotation(q.id, 'emp-1').quotation.status).toBe('approved');
  });
});

describe('closing a deal as Lost', () => {
  it('is a request the Sales Manager approves or rejects, every step kept with who and when', () => {
    const { deal } = captureLead(leadInput());
    const stage = deal.stage;
    expect(() => moveDeal(deal.id, 'lost', 'price')).toThrow('pipeline.lost.needsRequest');

    requestLost(deal.id, 'competitor', 'Signed with another integrator', SALES_ENGINEER);
    expect(deal.stage).toBe(stage);
    expect(deal.lostRequests?.[0]).toMatchObject({ status: 'pending', requestedBy: SALES_ENGINEER, fromStage: stage });
    expect(() => requestLost(deal.id, 'price', undefined, SALES_ENGINEER)).toThrow('pipeline.lost.alreadyPending');
    expect(() => decideLost(deal.id, true, SALES_ENGINEER)).toThrow('pipeline.lost.managerOnly');
    expect(() => decideLost(deal.id, false, SALES_MANAGER)).toThrow('pipeline.lost.commentRequired');

    decideLost(deal.id, false, SALES_MANAGER, 'Call the client once more next week');
    expect(deal.stage).toBe(stage);
    expect(deal.lostRequests?.[0]).toMatchObject({ status: 'rejected', decidedBy: SALES_MANAGER });

    requestLost(deal.id, 'price', undefined, SALES_ENGINEER);
    decideLost(deal.id, true, SALES_MANAGER);
    expect([deal.stage, deal.lostReason, deal.lostRequests?.length]).toEqual(['lost', 'price', 2]);
  });

  it("the Sales Manager's own request closes the deal at once, recorded as requested and approved", () => {
    const { deal } = captureLead(leadInput());
    requestLost(deal.id, 'budget', undefined, SALES_MANAGER);
    expect(deal.stage).toBe('lost');
    expect(deal.lostRequests?.[0]).toMatchObject({
      status: 'approved',
      requestedBy: SALES_MANAGER,
      decidedBy: SALES_MANAGER
    });
  });
});

describe('leads', () => {
  it('only Sales / Marketing staff enter leads, with a chosen project type', () => {
    expect(() => captureLead(leadInput(), ACCOUNTANT)).toThrow('lead.blocked.role');
    expect(() => captureLead({ ...leadInput(), projectType: undefined as never })).toThrow('lead.blocked.projectType');
    captureLead(leadInput(), 'emp-9');
  });

  it('creates a B2B lead as a company client with its email, contact, job title and address', () => {
    const b2b = {
      clientType: 'company' as const,
      jobTitle: 'Facilities Manager',
      address: 'Office 12, Business Bay, Dubai'
    };
    expect(() => captureLead(leadInput({ ...b2b, email: '' }))).toThrow('lead.blocked.b2bEmail');
    expect(() => captureLead(leadInput({ ...b2b, contact: ' ' }))).toThrow('lead.blocked.b2bContact');
    expect(() => captureLead(leadInput({ ...b2b, jobTitle: '' }))).toThrow('lead.blocked.b2bJobTitle');
    expect(() => captureLead(leadInput({ ...b2b, address: '' }))).toThrow('lead.blocked.b2bAddress');
    const { lead } = captureLead(leadInput({ ...b2b, notes: 'Wants a demo first' }));
    const client = clientById[lead.clientId];
    expect(client.type).toBe('company');
    expect(client.address).toBe(b2b.address);
    expect(client.contacts[0].role.en).toBe('Facilities Manager');
    expect(lead).toMatchObject({ clientType: 'company', jobTitle: 'Facilities Manager', notes: 'Wants a demo first' });
  });

  it('a B2C lead is its own contact: name, mobile and an optional email', () => {
    const { lead } = captureLead(leadInput({ clientType: 'individual', contact: '', email: '' }));
    expect(lead.contact.en).toBe(lead.name.en);
    expect(lead.jobTitle).toBeUndefined();
    expect(clientById[lead.clientId].address).toBeUndefined();
  });

  it('only the Sales Manager assigns or reassigns, and every change is logged', () => {
    const { lead } = captureLead(leadInput());
    expect(() => assignLead(lead.id, 'emp-5', SALES_ENGINEER)).toThrow('lead.blocked.assignManagerOnly');
    expect(() => assignLead(lead.id, 'emp-5', GM)).toThrow('lead.blocked.assignManagerOnly');
    assignLead(lead.id, 'emp-5', SALES_MANAGER);
    expect(lead.ownerId).toBe('emp-5');
    expect(lead.assignmentHistory?.[0]).toMatchObject({ by: SALES_MANAGER, from: SALES_ENGINEER, to: 'emp-5' });
    expect(() => reassignClients([lead.clientId], SALES_ENGINEER, GM)).toThrow('lead.blocked.assignManagerOnly');
    reassignClients([lead.clientId], SALES_ENGINEER, SALES_MANAGER);
    expect(lead.assignmentHistory?.[0]).toMatchObject({ from: 'emp-5', to: SALES_ENGINEER });
  });

  it('an overdue follow-up escalates to the Sales Manager', () => {
    resetAutomaticAlertsForTests();
    const { lead } = captureLead(leadInput());
    setLeadFollowUp(lead.id, new Date(Date.now() - 2 * DAY).toISOString(), SALES_ENGINEER);
    expect(isLeadFollowUpOverdue(lead)).toBe(true);
    const notifications: AppNotification[] = [];
    computeAutomaticAlerts({ tasks: [], projects: [], invoices: [], amcs: [], notifications, leads: [lead] });
    expect(notifications.map((n) => n.recipientId)).toEqual(expect.arrayContaining([SALES_ENGINEER, SALES_MANAGER]));
  });

  it('buckets follow-ups by days overdue, per engineer', () => {
    const now = new Date('2026-11-16T12:00:00Z');
    const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
    expect(
      [ago(-2), ago(0), ago(1), ago(3), ago(4), ago(7), ago(8), ago(14), ago(15), ago(40)].map((d) =>
        agingBucket(d, now)
      )
    ).toEqual(['notDue', 'notDue', 'd1to3', 'd1to3', 'd4to7', 'd4to7', 'd8to14', 'd8to14', 'd15plus', 'd15plus']);
    const lead = (ownerId: string, nextFollowUp: string | undefined, status: Lead['status'] = 'assigned') =>
      ({ ownerId, nextFollowUp, status }) as Lead;
    const rows = followUpAging(
      [lead('a', ago(2)), lead('a', ago(20)), lead('a', undefined), lead('b', ago(-1)), lead('b', ago(9), 'converted')],
      now
    );
    expect(rows[0]).toMatchObject({ ownerId: 'a', total: 3, noDate: 1, buckets: { d1to3: 1, d15plus: 1 } });
    expect(rows[1]).toMatchObject({ ownerId: 'b', total: 1, buckets: { notDue: 1 } });
  });
});

describe('site surveys', () => {
  it('scheduling raises a task for the engineer that carries the survey, client, location and files', () => {
    const { lead } = captureLead(leadInput());
    const { survey } = convertLead(lead.id);
    scheduleSurvey(survey.id, new Date(Date.now() + DAY).toISOString(), 'emp-10');
    const task = followUps.find((x) => x.surveyId === survey.id && x.kind === 'surveyVisit')!;
    expect(task).toMatchObject({
      ownerId: 'emp-10',
      clientId: survey.clientId,
      cityId: survey.cityId,
      status: 'pending'
    });
    const file = addSurveyAttachment(
      survey.id,
      { name: 'site.jpg', type: 'image/jpeg', size: 1024, url: 'data:image/jpeg;base64,AAA' },
      'emp-10'
    );
    expect(task.attachmentIds).toContain(file.id);
    expect(() =>
      addSurveyAttachment(
        survey.id,
        { name: 'a.exe', type: 'application/x-msdownload', size: 10, url: 'data:x' },
        'emp-10'
      )
    ).toThrow('surveys.attachment.type');
    expect(() =>
      addSurveyAttachment(
        survey.id,
        { name: 'big.pdf', type: 'application/pdf', size: 6 * 1024 * 1024, url: 'data:x' },
        'emp-10'
      )
    ).toThrow('surveys.attachment.size');
    completeSurvey(survey.id);
    expect(task.status).toBe('done');
    expect(followUps.some((x) => x.surveyId === survey.id && x.kind === 'boqPrep' && x.status === 'pending')).toBe(
      true
    );
  });
});

describe('campaign metrics', () => {
  it('shows CPL and ROI only when the data is complete', () => {
    expect(costPerLead({ spent: 0, leads: 10 })).toBeUndefined();
    expect(costPerLead({ spent: 1000, leads: 0 })).toBeUndefined();
    expect(costPerLead({ spent: 1000, leads: 10 })).toBe(100);
    const row = { spent: 1000, leads: 10, won: 0, revenue: 0, status: 'active' as const };
    expect(returnOnSpend(row)).toBeUndefined();
    expect(returnOnSpend({ ...row, spent: 0, won: 2, revenue: 5000 })).toBeUndefined();
    expect(returnOnSpend({ ...row, won: 2, revenue: 5000 })).toBe(5);
    expect(returnOnSpend({ ...row, status: 'completed' })).toBe(0);
  });

  it('rejects more clicks than impressions', () => {
    expect(campaignMetricsSchema.safeParse({ spent: '100', impressions: '10', clicks: '20' }).success).toBe(false);
    expect(campaignMetricsSchema.safeParse({ spent: '100', impressions: '100', clicks: '20' }).success).toBe(true);
  });
});
