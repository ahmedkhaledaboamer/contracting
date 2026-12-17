import { describe, expect, it } from 'vitest';
import { budgetByCode, forecastByCode } from './costForecast';

/** FIN-05: estimated, committed, actual and forecast-at-completion cost by cost code. */
const project = {
  budget: {
    material: 6_000,
    labor: 3_000,
    subcontract: 500,
    other: 700,
    laborActual: 0,
    subcontractActual: 0,
    otherActual: 0
  },
  budgetBaseline: { material: 5_000, labor: 2_000, subcontract: 500, other: 500, total: 8_000, setAt: '', setBy: '' },
  budgetAdjustments: [{ id: 'a', variationId: 'v', variationCode: 'VO-1', amount: 1_000, approvedAt: '' }]
} as unknown as Parameters<typeof budgetByCode>[0];

describe('cost codes', () => {
  it('keeps the working estimate, the baseline and the current budget apart', () => {
    const b = budgetByCode(project);
    expect(b.materials).toEqual({ estimate: 6_000, baseline: 5_000, budget: 6_000 });
    expect(b.other).toEqual({ estimate: 1_200, baseline: 1_000, budget: 1_000 });
    const total = b.materials.budget + b.labor.budget + b.other.budget;
    expect(total).toBe(8_000 + 1_000);
  });

  it('forecasts each code from the remaining budgeted work or the committed cost, whichever is larger', () => {
    const { codes, totals } = forecastByCode(
      project,
      { materials: 2_000, labor: 1_500, other: 1_200 },
      { materials: 5_000 },
      50
    );
    const by = (k: string) => codes.find((c) => c.key === k)!;
    // Materials: 6,000 × 50% = 3,000 left, but 5,000 is already committed.
    expect(by('materials')).toMatchObject({ costCode: 'CC-100', eac: 7_000, variance: 1_000 });
    // Labour: 2,000 × 50% = 1,000 left.
    expect(by('labor')).toMatchObject({ costCode: 'CC-200', eac: 2_500, variance: 500 });
    // Other: already over its budget before the remaining work.
    expect(by('other')).toMatchObject({ costCode: 'CC-300', eac: 1_700, variance: 700 });
    expect(totals).toMatchObject({ budget: 9_000, actual: 4_700, committed: 5_000, eac: 11_200, variance: 2_200 });
  });

  it('forecasts the actual cost once the work is complete', () => {
    const { totals } = forecastByCode(project, { materials: 5_500, labor: 2_000, other: 900 }, {}, 100);
    expect(totals.eac).toBe(8_400);
    expect(totals.variance).toBe(-600);
  });
});
