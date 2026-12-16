import { describe, expect, it } from 'vitest';
import { invoices } from '../../data/finance';
import { issued, writtenOff } from '../../utils/finance';
import { buildDashboard } from './buildDashboard';

/**
 * Requirements v0.2, items to investigate: "Outstanding appears to reconcile to Total Sales rather than Revenue;
 * confirm the receivables basis". The basis is the invoices issued (VAT included), not the signed contract value.
 */
describe('receivables basis', () => {
  it('received + outstanding reconcile to the invoices issued, not to signed sales', () => {
    const { glance } = buildDashboard('12m', 'all');
    const billed = invoices.filter(issued).reduce((s, i) => s + i.total - writtenOff(i), 0);
    expect(glance.collections.received + glance.collections.outstanding).toBeCloseTo(billed, 2);
  }, 60_000);
});
