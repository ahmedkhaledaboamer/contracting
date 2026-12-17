import { describe, expect, it } from 'vitest';
import { contracts, leads, quotations } from '../../data/chain';
import { defaultLeadScoring } from '../../config/settingsDefaults';
import { opsSettingsMock } from '../../mocks/opsSettingsMock';
import {
  approveBoq,
  approveQuotation,
  cancelQuotation,
  captureLead,
  completeSurvey,
  contractsWithGate,
  convertLead,
  disqualifyLead,
  generateQuotation,
  rateLead,
  reopenBoq,
  reviewPaymentSchedule,
  reviseQuotation,
  saveBoq,
  submitBoq,
  submitQuotation
} from '../handoff/engine';
import { getSignView, sendSigningLink, signPageByToken } from '../portal/engine';
import { compareItems } from './compareQuotations';
import { leadGrade, leadResponse, leadScore, scoredLead } from './leadScore';

const SALES = 'emp-4';
let n = 0;
function newLead(value = 20_000) {
  n += 1;
  return captureLead(
    {
      name: `Versions client ${n}`,
      contact: `Contact ${n}`,
      phone: `+971 55 100 ${String(1000 + n)}`,
      email: `versions${n}@example.com`,
      cityId: 'dubai',
      campaignId: 'MKT-002',
      systems: ['masonry'],
      projectType: 'fitout',
      value,
      ownerId: SALES,
      nextFollowUp: new Date(Date.now() + 86_400_000).toISOString()
    },
    SALES
  ).lead;
}

function approve(id: string) {
  submitQuotation(id, SALES);
  reviewPaymentSchedule(id, 'emp-13', true);
  return approveQuotation(id, 'emp-2').contract;
}

function approvedQuote() {
  const { boq } = completeSurvey(convertLead(newLead().id).survey.id);
  submitBoq(boq.code);
  approveBoq(boq.code, 'emp-11');
  const q = generateQuotation(boq.code, SALES);
  return { boq, q, contract: approve(q.id) };
}

describe('quotation versions (SAL-07)', () => {
  it('keeps the replaced version, closes the signing link and reprices into the same quotation and contract', () => {
    const { boq, q, contract } = approvedQuote();
    const token = sendSigningLink(contract.id, SALES, { otp: false }).path.split('/').pop() ?? '';
    signPageByToken({ token, pageId: contract.pages[0].id, signerName: 'Client', method: 'typed' });
    const was = { net: q.net, items: structuredClone(q.items) };

    expect(() => reviseQuotation(q.id, SALES)).toThrow('quotes.blocked.reason');
    reviseQuotation(q.id, SALES, 'Customer adds a floor');
    expect(q).toMatchObject({ status: 'draft', version: 2 });
    expect(q.revisions?.[0]).toMatchObject({ version: 1, status: 'approved', net: was.net, signedPages: 1 });
    expect(q.revisions?.[0]).not.toHaveProperty('cost');
    expect(() => getSignView(token)).toThrow('portal.revoked');
    expect(contract.pages.every((p) => !p.signedAt)).toBe(true);
    expect(contractsWithGate().find((c) => c.id === contract.id)?.onHold).toBe(true);
    expect(() => sendSigningLink(contract.id, SALES)).toThrow('contracts.blocked.onHold');

    reopenBoq(boq.code);
    expect(() => submitQuotation(q.id, SALES)).toThrow('quotes.blocked.boqOpen');
    const edited = structuredClone(boq);
    edited.items[0].qty += 5;
    saveBoq(edited);
    submitBoq(boq.code);
    approveBoq(boq.code, 'emp-11');
    expect(generateQuotation(boq.code, SALES).id).toBe(q.id);
    expect(q.version).toBe(2);
    expect(q.net).toBeGreaterThan(was.net);
    expect(compareItems(was.items, q.items).length).toBeGreaterThan(0);

    const next = approve(q.id);
    expect(next.id).toBe(contract.id);
    expect(next).toMatchObject({ version: 2, total: q.total, status: 'draft' });
    expect(contracts.filter((c) => c.quotationId === q.id)).toHaveLength(1);
  });

  it('is only for a quotation the customer has not signed', () => {
    const { q, contract } = approvedQuote();
    contract.status = 'signed';
    expect(() => reviseQuotation(q.id, SALES, 'Cheaper')).toThrow('quotes.blocked.signed');
    expect(() => cancelQuotation(q.id, 'Postponed', SALES)).toThrow('quotes.cancel.blocked.signed');
    contract.status = 'draft';
    expect(cancelQuotation(q.id, 'Postponed', SALES).status).toBe('cancelled');
  });

  it('lists priced items that add up to the subtotal, without cost (SAL-08)', () => {
    quotations.forEach((q) => {
      const sum = (q.items ?? []).reduce((s, i) => s + i.amount, 0);
      expect(sum).toBeCloseTo(q.subtotal, 1);
    });
    expect(quotations[0].items?.[0]).not.toHaveProperty('unitCost');
  });
});

describe('lead grading (MKT-01)', () => {
  it('scores what is known and grades by the settings', () => {
    const lead = newLead(400_000);
    // 30 value + 5 for one system + 10 phone and email + 10 planned follow-up
    expect(leadScore(lead, undefined, defaultLeadScoring)).toBe(55);
    expect(leadScore(lead, '2026-01-01', defaultLeadScoring)).toBe(70);
    expect(leadGrade(lead, 55, defaultLeadScoring)).toBe('warm');
    expect(leadGrade(lead, 70, defaultLeadScoring)).toBe('hot');
    expect(
      leadResponse({ ...lead, createdAt: new Date(Date.now() - 90_000_000).toISOString() }, defaultLeadScoring).late
    ).toBe(true);
  });

  it('lets a person set the grade with a reason, and keeps invalid apart from not a fit', () => {
    const lead = newLead();
    const grade = () =>
      scoredLead(
        leads.find((l) => l.id === lead.id)!,
        [],
        defaultLeadScoring
      ).grade;
    expect(() => rateLead(lead.id, 'hot', ' ', SALES)).toThrow('lead.blocked.gradeReason');
    rateLead(lead.id, 'hot', 'Asked for a visit today', SALES);
    expect(grade()).toBe('hot');
    rateLead(lead.id, null, '', SALES);
    expect(grade()).toBe('cold');
    disqualifyLead(lead.id, 'price', true);
    expect(grade()).toBe('invalid');
  });

  it('refuses weights that do not add up to 100', () => {
    const ctx = {} as Parameters<typeof opsSettingsMock.setLeadScoring>[1];
    const weights = { ...defaultLeadScoring.weights, value: 50 };
    expect(() => opsSettingsMock.setLeadScoring({ weights }, ctx)).toThrow('settings.leads.err.weights');
    expect(() => opsSettingsMock.setLeadScoring({ hot: 30 }, ctx)).toThrow('settings.leads.err.grades');
  });
});
