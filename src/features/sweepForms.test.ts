import { describe, expect, it } from 'vitest';
import { cancelQuotation, cancelSurveyVisit, reopenDeal, scheduleSurvey } from './handoff/engine';
import { closeFollowUps, validSpecialty } from './sales/engine';
import { correctSiteVisit } from './operations/engine';
import { approvals, contracts, leads, quotations, surveys } from '../data/chain';
import { deals } from '../data/deals';
import { followUps } from '../data/salesRecords';
import { siteVisits } from '../data/projects';
import { partnerSchema } from './sales/schemas';
import { visitCorrectionSchema } from './technical/schemas';

const SALES_ENGINEER = 'emp-4';
const TECH_MANAGER = 'emp-11';
const HOUR = 3_600_000;

describe('partner specialty (multi-select)', () => {
  it('needs at least one known system and keeps the catalogue order', () => {
    expect(validSpecialty(['masonry', 'concrete'])).toEqual(['concrete', 'masonry']);
    expect(() => validSpecialty([])).toThrow('crmForms.blocked.specialty');
    expect(() => validSpecialty(['teleport'])).toThrow('crmForms.blocked.specialty');
    const base = { name: 'Gulf MEP', type: 'contractor', cityId: 'dxb', contact: 'Omar', phone: '+971 50 123 4567' };
    expect(partnerSchema.safeParse({ ...base, specialty: [] }).success).toBe(false);
    expect(partnerSchema.safeParse({ ...base, specialty: ['concrete'] }).success).toBe(true);
  });
});

describe('bulk follow-up close', () => {
  it('applies one outcome and note to every open follow-up, or changes nothing', () => {
    const open = followUps.filter((x) => x.status !== 'done').slice(0, 2);
    expect(open).toHaveLength(2);
    expect(() =>
      closeFollowUps(
        open.map((x) => x.id),
        'ok'
      )
    ).toThrow('crmForms.blocked.outcome');
    expect(open.every((x) => x.status !== 'done')).toBe(true);
    closeFollowUps(
      open.map((x) => x.id),
      'Customer will confirm next week',
      'Call again Sunday'
    );
    expect(open.every((x) => x.status === 'done' && x.outcomeNote === 'Call again Sunday')).toBe(true);
    expect(() => closeFollowUps([open[0].id], 'Again closed')).toThrow('crmForms.blocked.followUpClosed');
  });
});

describe('lost deal reopen', () => {
  it('needs a lost deal and a reason, and records who reopened it', () => {
    const deal = deals.find((d) => d.stage === 'lost');
    expect(deal).toBeDefined();
    if (!deal) return;
    expect(() => reopenDeal(deal.id, 'no', SALES_ENGINEER)).toThrow('pipeline.reopen.blocked.reason');
    reopenDeal(deal.id, 'Customer called back with a new budget', SALES_ENGINEER);
    expect(deal.stage).not.toBe('lost');
    expect(deal.lostReason).toBeUndefined();
    expect(deal.reopened).toMatchObject({ by: SALES_ENGINEER });
    const lead = leads.find((l) => l.dealId === deal.id);
    if (lead) expect(lead.status).not.toBe('disqualified');
    expect(() => reopenDeal(deal.id, 'twice over', SALES_ENGINEER)).toThrow('pipeline.reopen.blocked.notLost');
  });
});

describe('quotation cancel', () => {
  it('cancels and withdraws the pending approval; refused once the contract is signed', () => {
    const q = quotations.find(
      (x) => x.status !== 'cancelled' && !contracts.some((c) => c.quotationId === x.id || c.dealId === x.dealId)
    );
    expect(q).toBeDefined();
    if (!q) return;
    cancelQuotation(q.id, 'Customer postponed the project', SALES_ENGINEER);
    expect(q.status).toBe('cancelled');
    expect(approvals.some((a) => a.quotationId === q.id && a.status === 'pending')).toBe(false);
    expect(() => cancelQuotation(q.id, 'again', SALES_ENGINEER)).toThrow('quotes.cancel.blocked.already');
    const withContract = quotations.find((x) =>
      contracts.some((c) => c.quotationId === x.id && (c.status === 'signed' || c.status === 'converted'))
    );
    if (withContract) expect(() => cancelQuotation(withContract.id, 'too late now', SALES_ENGINEER)).toThrow();
  });
});

describe('survey visit cancel', () => {
  it('sends a scheduled survey back to requested and keeps the cancelled date', () => {
    const s = surveys.find((x) => x.status !== 'completed');
    expect(s).toBeDefined();
    if (!s) return;
    const date = new Date(Date.now() + 48 * HOUR).toISOString();
    scheduleSurvey(s.id, date, s.engineerId);
    expect(() => cancelSurveyVisit(s.id, 'x', SALES_ENGINEER)).toThrow('surveys.cancel.blocked.reason');
    cancelSurveyVisit(s.id, 'Client travelling', SALES_ENGINEER);
    expect(s.status).toBe('requested');
    expect(s.scheduledAt).toBeUndefined();
    expect(s.cancellations?.[0]).toMatchObject({ date, reason: 'Client travelling' });
    expect(followUps.some((x) => x.surveyId === s.id && x.kind === 'surveyVisit' && x.status !== 'done')).toBe(false);
    expect(() => cancelSurveyVisit(s.id, 'Client travelling', SALES_ENGINEER)).toThrow(
      'surveys.cancel.blocked.notScheduled'
    );
  });
});

describe('site visit correction', () => {
  it('lets the employee or a manager correct times with a reason and keeps the old times', () => {
    const checkIn = new Date(Date.now() - 10 * HOUR).toISOString();
    siteVisits.unshift({ employeeId: 'emp-25', projectId: 'p-1', checkIn });
    const input = {
      employeeId: 'emp-25',
      visitCheckIn: checkIn,
      checkIn: new Date(Date.now() - 9 * HOUR).toISOString(),
      checkOut: new Date(Date.now() - 1 * HOUR).toISOString(),
      reason: 'Forgot to check out'
    };
    expect(() => correctSiteVisit(input, SALES_ENGINEER)).toThrow('tech.field.correct.blocked.notYours');
    expect(() => correctSiteVisit({ ...input, checkOut: input.checkIn }, 'emp-25')).toThrow(
      'tech.field.correct.blocked.order'
    );
    expect(() => correctSiteVisit({ ...input, checkOut: new Date(Date.now() + HOUR).toISOString() }, 'emp-25')).toThrow(
      'tech.field.correct.blocked.future'
    );
    const visit = correctSiteVisit(input, TECH_MANAGER);
    expect(visit.checkOut).toBe(input.checkOut);
    expect(visit.corrections?.[0]).toMatchObject({ by: TECH_MANAGER, checkIn, checkOut: undefined });
  });

  it('validates HH:MM times in the form', () => {
    const ok = { date: '2026-11-16', checkIn: '07:30', checkOut: '16:00', reason: 'Late check-in' };
    expect(visitCorrectionSchema.safeParse(ok).success).toBe(true);
    expect(visitCorrectionSchema.safeParse({ ...ok, checkIn: '7:30' }).success).toBe(false);
  });
});
