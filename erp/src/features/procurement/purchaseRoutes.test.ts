import { describe, expect, it } from 'vitest';
import { inventory } from '../../data/inventory';
import { materialRequests, stockReservations } from '../../data/procurement';
import { projects } from '../../data/projects';
import { automationSettings } from '../../data/settings';
import { suppliers } from '../../data/suppliers';
import {
  awardRfq,
  collectQuotes,
  createRfq,
  decidePurchaseOrder,
  decidePurchaseRequest,
  issueRequest,
  orderDirect,
  scoreQuotes,
  splitAwardRfq
} from '../operations/engine';
import { createManualPurchaseRequest } from './engine';

const OFFICER = 'emp-14';
const MANAGER = 'emp-46';
const GM = 'emp-2';
const KEEPER = 'emp-43';
const [s1, s2] = suppliers.filter((s) => s.status === 'active');

function request(approved = true) {
  const pr = createManualPurchaseRequest(
    {
      neededBy: '2026-12-30',
      reason: 'Spares',
      lines: [
        { itemId: inventory[0].id, qty: 5 },
        { itemId: inventory[1].id, qty: 4 }
      ]
    },
    OFFICER
  );
  if (approved) decidePurchaseRequest(pr.id, MANAGER, true);
  const mr = materialRequests.find((m) => m.id === pr.mrId)!;
  return { pr, ids: mr.lines.map((l) => l.id) };
}

describe('PRC-03 prices per line and a split award', () => {
  it('compares full offers, splits the award and awards again only what was rejected', () => {
    const { pr, ids } = request();
    const rfq = createRfq(pr.id, [s1.id, s2.id], '2026-12-20');
    const prices = (a: number, b?: number) => [
      { lineId: ids[0], unitPrice: a },
      ...(b ? [{ lineId: ids[1], unitPrice: b }] : [])
    ];
    expect(() =>
      collectQuotes(rfq.id, [{ supplierId: s1.id, leadDays: 5, lines: [{ lineId: 'x', unitPrice: 1 }] }])
    ).toThrow('proc.rfq.err.line');
    collectQuotes(rfq.id, [
      { supplierId: s1.id, leadDays: 5, lines: prices(100, 50), freight: 30, discount: 20 },
      { supplierId: s2.id, leadDays: 5, lines: prices(80) }
    ]);
    expect(rfq.quotes.map((q) => q.price)).toEqual([710, 400]);
    expect(scoreQuotes(rfq).map((x) => x.supplierId)).toEqual([s1.id]);
    expect(() => awardRfq(rfq.id, s2.id, OFFICER)).toThrow('proc.rfq.err.incomplete');
    expect(() => splitAwardRfq(rfq.id, [{ lineId: ids[0], supplierId: s2.id, qty: 5 }], OFFICER)).toThrow(
      'proc.rfq.err.coverage'
    );
    const orders = splitAwardRfq(
      rfq.id,
      [
        { lineId: ids[0], supplierId: s2.id, qty: 5 },
        { lineId: ids[1], supplierId: s1.id, qty: 4 }
      ],
      OFFICER
    );
    expect(orders.map((o) => o.total)).toEqual([400, 230]);
    decidePurchaseOrder(orders[0].id, MANAGER, false);
    expect(awardRfq(rfq.id, s1.id, OFFICER).lines.map((l) => [l.id, l.qty])).toEqual([[ids[0], 5]]);
  });

  it('keeps the advance on orders awarded from an RFQ, as on a direct one (PRC-04)', () => {
    const { pr, ids } = request();
    const rfq = createRfq(pr.id, [s1.id, s2.id], '2026-12-20');
    const both = [
      { lineId: ids[0], unitPrice: 100 },
      { lineId: ids[1], unitPrice: 50 }
    ];
    collectQuotes(rfq.id, [
      { supplierId: s1.id, leadDays: 5, lines: both },
      { supplierId: s2.id, leadDays: 5, lines: both }
    ]);
    expect(() => awardRfq(rfq.id, s1.id, OFFICER, 120)).toThrow('validation.invalid');
    const rows = [
      { lineId: ids[0], supplierId: s1.id, qty: 5 },
      { lineId: ids[1], supplierId: s2.id, qty: 4 }
    ];
    expect(splitAwardRfq(rfq.id, rows, OFFICER, 40).map((o) => o.advancePercent)).toEqual([40, 40]);
  });

  it('leaves the advance off when none is given', () => {
    const { pr, ids } = request();
    const rfq = createRfq(pr.id, [s1.id], '2026-12-20');
    collectQuotes(rfq.id, [
      {
        supplierId: s1.id,
        leadDays: 5,
        lines: [
          { lineId: ids[0], unitPrice: 100 },
          { lineId: ids[1], unitPrice: 50 }
        ]
      }
    ]);
    expect(awardRfq(rfq.id, s1.id, OFFICER, 0).advancePercent).toBeUndefined();
  });
});

describe('PRC-02 purchases without an RFQ', () => {
  const input = (ids: string[], price: number) => ({
    route: 'direct' as const,
    supplierId: s1.id,
    leadDays: 1,
    reason: 'One shop has it',
    lines: ids.map((lineId) => ({ lineId, unitPrice: price }))
  });

  it('is direct up to the limit, which a split purchase does not get around', () => {
    automationSettings.directPurchaseLimit = 1000;
    const { pr, ids } = request();
    expect(() => orderDirect(pr.id, input(ids, 200), OFFICER)).toThrow('proc.direct.err.limit');
    expect(() => orderDirect(pr.id, { ...input(ids, 100), reason: ' ' }, OFFICER)).toThrow('proc.direct.err.reason');
    const po = orderDirect(pr.id, input(ids, 100), OFFICER);
    expect(po).toMatchObject({ total: 900, route: 'direct', status: 'pendingApproval' });
    const other = request();
    expect(() => orderDirect(other.pr.id, input(other.ids, 20), OFFICER)).toThrow('proc.direct.err.split');
    decidePurchaseOrder(po.id, MANAGER, false);
    expect(pr.status).toBe('approved');
  });

  it('an emergency goes before the approval and takes the GM', () => {
    const { pr, ids } = request(false);
    expect(() => orderDirect(pr.id, input(ids, 10), OFFICER)).toThrow('proc.rules.prNotApproved');
    const po = orderDirect(pr.id, { ...input(ids, 9000), route: 'emergency' }, OFFICER);
    expect(() => decidePurchaseOrder(po.id, MANAGER, true)).toThrow('proc.emergency.err.approver');
    expect(decidePurchaseOrder(po.id, GM, true).status).toBe('approved');
    expect(pr.decidedBy).toBe(GM);
  });
});

describe('STR-02 part of a reservation', () => {
  it('issues what is asked and keeps the rest reserved', () => {
    const item = inventory.find((i) => !i.serialized)!;
    const warehouseId = Object.keys(item.stock)[0];
    item.stock[warehouseId] = (item.stock[warehouseId] ?? 0) + 10;
    const project = projects[0];
    materialRequests.unshift({
      id: 'mr-part',
      code: 'MR-PART',
      projectId: project.id,
      requestedBy: 'emp-19',
      neededBy: '2026-12-30',
      createdAt: '2026-12-01',
      status: 'reserved',
      currency: 'AED',
      lines: [
        {
          id: 'l1',
          system: item.system,
          name: item.name,
          brand: '',
          model: item.model,
          qty: 10,
          unitCost: 1,
          inStock: 10
        }
      ]
    });
    stockReservations.push({
      id: 'rsv-part',
      itemId: item.id,
      warehouseId,
      projectId: project.id,
      mrId: 'mr-part',
      model: item.model,
      name: item.name,
      qty: 10,
      status: 'open'
    });
    const open = () =>
      stockReservations.filter((r) => r.mrId === 'mr-part' && r.status === 'open').reduce((s, r) => s + r.qty, 0);
    expect(() => issueRequest('mr-part', KEEPER, {}, { [item.model]: 11 })).toThrow('proc.issue.err.tooMany');
    expect(issueRequest('mr-part', KEEPER, {}, { [item.model]: 6 }).allocation.lines[0].qty).toBe(6);
    expect(open()).toBe(4);
    expect(materialRequests[0].lines[0].issued).toBe(6);
    issueRequest('mr-part', KEEPER);
    expect([open(), materialRequests[0].status]).toEqual([0, 'allocated']);
  });
});
