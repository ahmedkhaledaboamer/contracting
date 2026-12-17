import { afterEach, describe, expect, it } from 'vitest';
import { automationSettings } from '../../data/settings';
import { opsSettingsMock } from '../../mocks/opsSettingsMock';
import type { Rfq } from '../../types/operations';
import { scoreQuotes } from '../operations/engine';

const ctx = {} as Parameters<typeof opsSettingsMock.setAutomation>[1];
const reset = { scoreWeightPrice: 50, scoreWeightLead: 25, scoreWeightRating: 15, scoreWeightWarranty: 10 };

describe('PRC-03: RFQ scoring weights from Settings', () => {
  afterEach(() => Object.assign(automationSettings, reset));

  it('refuses weights that do not add up to 100 and scores with the saved ones', async () => {
    await expect(async () => opsSettingsMock.setAutomation({ scoreWeightPrice: 60 }, ctx)).rejects.toThrow();
    opsSettingsMock.setAutomation(
      { scoreWeightPrice: 0, scoreWeightLead: 100, scoreWeightRating: 0, scoreWeightWarranty: 0 },
      ctx
    );
    const quote = (supplierId: string, price: number, leadDays: number) => ({
      supplierId,
      price,
      leadDays,
      warrantyMonths: 12,
      paymentTerms: { en: '', ar: '' }
    });
    const rfq = { quotes: [quote('sup-1', 100, 10), quote('sup-2', 400, 2)] } as Pick<Rfq, 'quotes' | 'lines'>;
    expect(scoreQuotes(rfq)[0]).toEqual({ supplierId: 'sup-2', score: 100 });
  });
});
