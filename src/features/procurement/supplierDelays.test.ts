import { describe, expect, it } from 'vitest';
import type { GoodsReceipt, PurchaseOrder } from '../../types/operations';
import { poDelayRows, supplierDelaySummaries } from './supplierDelays';

const now = new Date('2026-11-17T09:00:00Z');
const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString();

function po(id: string, over: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id,
    code: id.toUpperCase(),
    rfqId: '',
    prId: '',
    mrId: '',
    projectId: 'p-1',
    supplierId: 'sup-a',
    status: 'approved',
    delivery: 'delivered',
    materialApproval: 'approved',
    lines: [],
    currency: 'AED',
    total: 1_000,
    paymentTerms: { en: '30 days', ar: '30 يومًا' },
    createdAt: day(-60),
    eta: day(-30),
    ...over
  };
}
const receipt = (poId: string, at: number): GoodsReceipt => ({
  id: `gr-${poId}`,
  code: `GR-${poId}`,
  poId,
  mrId: '',
  projectId: 'p-1',
  warehouseId: 'wh-dubai',
  lines: [],
  by: 'emp-14',
  date: day(at)
});

describe('supplier delays', () => {
  const orders = [
    po('a1'),
    po('a2'),
    po('a3', { projectId: 'p-2' }),
    po('a4', { delivery: 'partial', eta: day(-5), projectId: 'p-3' }),
    po('a5', { delivery: 'ordered', eta: day(10) }),
    po('a6', { status: 'pendingApproval' }),
    po('b1', { supplierId: 'sup-b', delivery: 'ordered', eta: day(3) })
  ];
  const receipts = [receipt('a1', -31), receipt('a2', -30), receipt('a3', -26)];
  const rows = poDelayRows(orders, receipts, now);

  it('compares expected and received dates per approved order', () => {
    expect(rows.map((r) => r.poId)).not.toContain('a6');
    expect(rows.find((r) => r.poId === 'a1')).toMatchObject({ status: 'onTime', daysLate: 0 });
    expect(rows.find((r) => r.poId === 'a3')).toMatchObject({ status: 'late', daysLate: 4, received: day(-26) });
    expect(rows.find((r) => r.poId === 'a4')).toMatchObject({ status: 'openLate', daysLate: 5 });
    expect(rows.find((r) => r.poId === 'a5')).toMatchObject({ status: 'open', daysLate: 0 });
  });

  it('gives each supplier its on-time %, open late orders and affected projects', () => {
    const a = supplierDelaySummaries(rows).find((s) => s.supplierId === 'sup-a');
    expect(a).toMatchObject({ orders: 5, delivered: 3, onTime: 2, late: 1, averageDaysLate: 4, openLate: 1 });
    expect(a?.onTimePct).toBeCloseTo(66.67, 1);
    expect(a?.affectedProjects.sort()).toEqual(['p-2', 'p-3']);
    const b = supplierDelaySummaries(rows).find((s) => s.supplierId === 'sup-b');
    expect(b).toMatchObject({ delivered: 0, onTimePct: null, openLate: 0, affectedProjects: [] });
  });
});
