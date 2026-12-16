import { describe, expect, it } from 'vitest';
import { priceTotals, splitByPercent } from './money';

describe('priceTotals', () => {
  it('rounds the net, works VAT out on the rounded net and adds them up', () => {
    const t = priceTotals(737_488.6, 0, 5);
    expect(t).toEqual({ subtotal: 737_488.6, discount: 0, net: 737_488.6, vat: 36_874.43, total: 774_363.03 });
  });

  it('applies the discount before VAT', () => {
    expect(priceTotals(48_004, 0, 5).vat).toBe(2_400.2);
    const t = priceTotals(100_000, 8, 5);
    expect([t.net, t.vat, t.total]).toEqual([92_000, 4_600, 96_600]);
  });
});

describe('splitByPercent', () => {
  it('always adds up to the amount: the last installment takes the rounding', () => {
    const parts = splitByPercent(774_363, [40, 40, 20]);
    expect(parts.reduce((s, x) => s + x, 0)).toBeCloseTo(774_363, 2);
    expect(parts).toEqual([309_745.2, 309_745.2, 154_872.6]);
    const third = 100 / 3;
    expect(splitByPercent(10_000, [third, third, third])).toEqual([3_333.33, 3_333.33, 3_333.34]);
  });

  it('follows a changed total (a new discount) with the same percentages', () => {
    const before = splitByPercent(priceTotals(457_220, 7, 5).total, [40, 40, 20]);
    const after = splitByPercent(priceTotals(457_220, 8, 5).total, [40, 40, 20]);
    expect(after.reduce((s, x) => s + x, 0)).toBeCloseTo(priceTotals(457_220, 8, 5).total, 2);
    expect(after[0]).toBeLessThan(before[0]);
  });

  it('leaves a schedule that is not 100% as it is', () => {
    expect(splitByPercent(1_000, [30, 30])).toEqual([300, 300]);
  });
});
