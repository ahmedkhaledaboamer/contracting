import { describe, expect, it } from 'vitest';
import type { Quotation } from '../../types/records';
import { conversionBy, conversionSteps, lostReasonCounts, summarize } from './quotationConversion';

const quote = (id: string, over: Partial<Quotation>): Quotation =>
  ({
    id,
    code: id.toUpperCase(),
    version: 1,
    ownerId: 'emp-4',
    dealId: `deal-${id}`,
    status: 'approved',
    createdAt: '2026-09-01T08:00:00Z',
    ...over
  }) as Quotation;

describe('quotation conversion', () => {
  const quotations = [
    quote('q1', {}),
    quote('q1b', { code: 'Q1', version: 2, id: 'q1v2' }),
    quote('q2', { createdAt: '2026-10-01T08:00:00Z' }),
    quote('q3', { ownerId: 'emp-5' }),
    quote('q4', { status: 'expired', ownerId: 'emp-5' }),
    quote('q5', { status: 'draft' }),
    quote('q6', { createdAt: '2026-10-05T08:00:00Z' })
  ];
  const contracts = [
    {
      quotationId: 'q1v2',
      quotationCode: 'Q1',
      status: 'converted' as const,
      signedAt: '2026-09-11T08:00:00Z',
      projectCode: 'PRJ-1'
    },
    { quotationId: 'q2', quotationCode: 'Q2', status: 'signed' as const, signedAt: '2026-10-21T08:00:00Z' },
    {
      quotationId: 'q6',
      quotationCode: 'Q6',
      status: 'signaturePending' as const,
      verbalAcceptance: { at: '2026-10-07', by: 'emp-4' }
    }
  ];
  const deals = [{ id: 'deal-q3', stage: 'lost' as const, lostReason: 'price' }];
  const steps = conversionSteps(quotations, contracts, deals, (code) =>
    code === 'PRJ-1' ? '2026-09-21T08:00:00Z' : undefined
  );

  it('counts each quotation once, at its latest version', () => {
    expect(steps).toHaveLength(6);
    expect(steps.find((s) => s.code === 'Q1')?.quotationId).toBe('q1v2');
  });

  it('follows sent → accepted / signed → converted with rates and average days', () => {
    const all = summarize('all', steps);
    expect(all).toMatchObject({ quotations: 6, sent: 5, accepted: 3, signed: 2, converted: 1, lost: 2 });
    expect(all.signRate).toBe(40);
    expect(all.conversionRate).toBe(20);
    // Q1: created v2 on 1 Sep, signed 11 Sep (10 days); Q2: 1 Oct → 21 Oct (20 days).
    expect(all.avgDaysToSign).toBe(15);
    expect(all.avgDaysToProject).toBe(10);
  });

  it('gives rates per engineer and per month, and the lost reasons', () => {
    const byEngineer = conversionBy(steps, (s) => s.ownerId);
    expect(byEngineer.find((r) => r.key === 'emp-4')).toMatchObject({ sent: 3, signed: 2, converted: 1 });
    expect(byEngineer.find((r) => r.key === 'emp-5')).toMatchObject({ sent: 2, signed: 0, lost: 2, conversionRate: 0 });
    const byMonth = conversionBy(steps, (s) => s.createdAt.slice(0, 7));
    expect(byMonth.find((r) => r.key === '2026-10')).toMatchObject({ quotations: 2, signed: 1 });
    expect(lostReasonCounts(steps)).toEqual({ price: 1, expired: 1 });
  });
});
