import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../types/backoffice';
import type { PaymentMilestone } from '../../types/records';
import { openInstallments, replaceSchedule, termKind } from './installments';

const terms = (...percents: number[]): PaymentMilestone[] =>
  percents.map((percent, i) => ({ label: { en: `Part ${i + 1}`, ar: '' }, percent }));

const billed = (termId: string, net: number, extra: Partial<Invoice> = {}) =>
  ({ termId, kind: 'progress', status: 'sent', net, ...extra }) as Invoice;

const nets = (map: Map<number, { net: number }>) => [...map].map(([i, s]) => [i, s.net]);

describe('installments still to bill', () => {
  it('bills a schedule longer than three installments once each (D-3)', () => {
    const t = terms(40, 20, 20, 10, 10);
    const issued = [billed('term-1', 40_000), billed('term-2', 20_000)];
    expect(nets(openInstallments(100_000, t, issued, 5))).toEqual([
      [2, 20_000],
      [3, 10_000],
      [4, 10_000]
    ]);
    issued.push(billed('term-4', 10_000));
    expect([...openInstallments(100_000, t, issued, 5).keys()]).toEqual([2, 4]);
    expect(t.map((_, i) => termKind(t, i))).toEqual(['advance', 'progress', 'progress', 'progress', 'final']);
  });

  it('bills an approved increase on its own: 120,000 + 10,000 is 130,000, not 126,000 (D-4)', () => {
    const t = [
      ...terms(40, 40, 20),
      { id: 'term-var-1', label: { en: 'VAR-001', ar: '' }, percent: 0, amount: 10_000 }
    ];
    const open = openInstallments(130_000, t, [billed('term-1', 48_000)], 5);
    expect(nets(open)).toEqual([
      [1, 48_000],
      [2, 24_000],
      [3, 10_000]
    ]);
    expect(open.get(3)).toEqual({ net: 10_000, vat: 500 });
  });

  it('spreads a reduction over what is left, and stops when nothing is', () => {
    expect(nets(openInstallments(108_000, terms(40, 40, 20), [billed('term-1', 48_000)], 5))).toEqual([
      [1, 40_000],
      [2, 20_000]
    ]);
    expect(openInstallments(40_000, terms(40, 40, 20), [billed('term-1', 48_000)], 5).size).toBe(0);
  });

  it('does not bill again what a credit note took back, and frees a rejected or voided installment', () => {
    const credited = billed('term-1', 46_000, {
      creditNotes: [{ status: 'approved', net: 2_000 }] as Invoice['creditNotes']
    });
    expect(nets(openInstallments(120_000, terms(40, 40, 20), [credited], 5))).toEqual([
      [1, 48_000],
      [2, 24_000]
    ]);
    const dead = [billed('term-1', 48_000, { status: 'void' }), billed('term-2', 48_000, { status: 'rejected' })];
    expect([...openInstallments(120_000, terms(40, 40, 20), dead, 5).keys()]).toEqual([0, 1, 2]);
  });

  it('takes a new schedule, but never drops an installment already billed', () => {
    const t = [
      ...terms(40, 40, 20),
      { id: 'term-var-1', label: { en: 'VAR-001', ar: '' }, percent: 0, amount: 10_000 }
    ];
    expect(replaceSchedule(t, terms(50, 50), [billed('term-1', 48_000)])?.map((r) => r.id)).toEqual([
      'term-1',
      'term-2'
    ]);
    expect(replaceSchedule(t, terms(50, 50), [billed('term-var-1', 10_000)])?.map((r) => r.id)).toEqual([
      'term-1',
      'term-2',
      'term-var-1'
    ]);
    expect(replaceSchedule(t, terms(100), [billed('term-2', 48_000)])).toBeNull();
  });
});
