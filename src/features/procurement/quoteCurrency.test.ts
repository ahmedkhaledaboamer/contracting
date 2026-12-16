import { describe, expect, it } from 'vitest';
import { inventory } from '../../data/inventory';
import { materialRequests } from '../../data/procurement';
import { suppliers } from '../../data/suppliers';
import { collectQuotes, createRfq, decidePurchaseRequest } from '../operations/engine';
import { createManualPurchaseRequest } from './engine';

const [s1, s2] = suppliers.filter((s) => s.status === 'active');

describe('PRC-03 a reply quoted in another currency', () => {
  it('needs the exchange rate and compares the converted prices', () => {
    const pr = createManualPurchaseRequest(
      { neededBy: '2026-12-30', reason: 'Spares', lines: [{ itemId: inventory[0].id, qty: 2 }] },
      'emp-14'
    );
    decidePurchaseRequest(pr.id, 'emp-46', true);
    const lineId = materialRequests.find((m) => m.id === pr.mrId)!.lines[0].id;
    const rfq = createRfq(pr.id, [s1.id, s2.id], '2026-12-20');
    const usd = { supplierId: s1.id, leadDays: 5, lines: [{ lineId, unitPrice: 100 }], currency: 'usd' };
    expect(() => collectQuotes(rfq.id, [usd])).toThrow('proc.rfq.err.fxRate');
    collectQuotes(rfq.id, [
      { ...usd, fxRate: 3.6725, freight: 10 },
      { supplierId: s2.id, leadDays: 5, lines: [{ lineId, unitPrice: 380 }] }
    ]);
    const [a, b] = rfq.quotes;
    expect(a).toMatchObject({ currency: 'USD', fxRate: 3.6725 });
    expect(a.lines?.[0].unitPrice).toBeCloseTo(367.25, 2);
    expect(a.price).toBeCloseTo(771.23, 1);
    expect(b.currency).toBeUndefined();
    expect(b.price).toBe(760);
  });
});
