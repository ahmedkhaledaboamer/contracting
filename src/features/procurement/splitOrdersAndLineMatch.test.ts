import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PurchaseOrder } from '../../types/operations';
import { journalEntries } from '../../data/accounting';
import { bills } from '../../data/finance';
import { inventory } from '../../data/inventory';
import { costPostings, materialRequests, purchaseOrders, stockReservations } from '../../data/procurement';
import { projects } from '../../data/projects';
import { automationSettings } from '../../data/settings';
import { suppliers } from '../../data/suppliers';
import { accountByKey, resetBooksForTests, syncLedger, today, vatReturn } from '../accounting/engine';
import { createBill, requestBillPayment } from '../backoffice/engine';
import { acceptBillMatch, billHoldsPosting, billMatch, setBillLines } from '../finance/engine';
import { allocateToProject, receiveStock, setDirectToSite } from '../operations/engine';
import { committedOnOrders } from '../projects/costing';
import { setPurchaseOrderAllocations } from './engine';
import { normalizeShares, splitArrival } from './lineAllocation';

const ACCOUNTANT = 'emp-13';
const OFFICER = 'emp-14';
const GM = 'emp-1';

/** An approved order of two lines (10 each at 100), Technical approval already given, nothing arrived. */
function order(projectId: string): PurchaseOrder {
  const [a, b] = inventory.filter((i) => !i.serialized && !i.lotTracked);
  const n = Math.floor(Math.random() * 1e6);
  const line = (item: (typeof inventory)[number], id: string) => ({
    id,
    system: item.system,
    name: item.name,
    brand: item.brand,
    model: item.model,
    qty: 10,
    unitCost: 100,
    unitPrice: 100,
    received: 0
  });
  const po: PurchaseOrder = {
    id: `po-s${n}`,
    code: `PO-S${n}`,
    rfqId: '',
    prId: '',
    mrId: materialRequests.find((m) => m.requestedBy !== OFFICER)!.id,
    projectId,
    supplierId: suppliers.find((s) => s.country === 'AE')?.id ?? suppliers[0].id,
    status: 'approved',
    delivery: 'ordered',
    materialApproval: 'approved',
    lines: [line(a, `l1-${n}`), line(b, `l2-${n}`)],
    currency: 'AED',
    total: 2_000,
    paymentTerms: { en: '30 days', ar: '30 يومًا' },
    createdAt: new Date().toISOString(),
    eta: new Date().toISOString()
  };
  purchaseOrders.unshift(po);
  return po;
}

const running = projects.filter((p) => p.status !== 'completed' && p.status !== 'onHold');

beforeEach(() => {
  resetBooksForTests();
  syncLedger();
});

describe('PRC-01 shares of an order line', () => {
  it('add up to the line, by quantity or by percent, whole units staying whole', () => {
    expect(
      normalizeShares(
        [
          { projectId: 'a', percent: 50 },
          { costCentre: 'office', percent: 50 }
        ],
        4
      )
    ).toEqual([
      { projectId: 'a', qty: 2, percent: 50, received: 0 },
      { costCentre: 'office', qty: 2, percent: 50, received: 0 }
    ]);
    expect(() => normalizeShares([{ projectId: 'a', qty: 3 }], 4)).toThrow('proc.alloc.err.sum');
    expect(() => normalizeShares([{ projectId: 'a', costCentre: 'office', qty: 4 }], 4)).toThrow(
      'proc.alloc.err.target'
    );
    expect(() => normalizeShares([{ qty: 2 }, { qty: 2 }], 4)).toThrow('proc.alloc.err.duplicate');
    expect(() => normalizeShares([{ projectId: 'a', percent: 30 }, { percent: 70 }], 4)).toThrow(
      'proc.alloc.err.whole'
    );
    expect(() => normalizeShares([{ projectId: 'a', qty: 2 }, { percent: 50 }], 4)).toThrow('proc.alloc.err.basis');
    // In proportion to what each share still waits for; the rounding goes to the first.
    expect(
      splitArrival(
        [
          { qty: 2, received: 0 },
          { qty: 1, received: 0 },
          { qty: 1, received: 0 }
        ],
        2
      )
    ).toEqual([2, 0, 0]);
    expect(
      splitArrival(
        [
          { qty: 2, received: 2 },
          { qty: 1, received: 0 },
          { qty: 1, received: 0 }
        ],
        2
      )
    ).toEqual([0, 1, 1]);
  });

  it('receipts and costs follow the split: each project its share, the cost centre charged on arrival', () => {
    const [p1, p2] = running;
    const centre = 'office';
    const po = order(p1.id);
    const line = po.lines[0];
    expect(() =>
      setPurchaseOrderAllocations(po.id, [{ lineId: line.id, allocations: [{ projectId: p1.id, qty: 9 }] }], OFFICER)
    ).toThrow('proc.alloc.err.sum');
    setPurchaseOrderAllocations(
      po.id,
      [
        {
          lineId: line.id,
          allocations: [
            { projectId: p1.id, qty: 5 },
            { projectId: p2.id, qty: 3 },
            { costCentre: centre, qty: 2 }
          ]
        }
      ],
      OFFICER
    );
    // The commitment is each project's share (the second line stays on the order's project).
    expect(committedOnOrders([po], p2.id)).toBe(300);
    expect(committedOnOrders([po], p1.id)).toBe(1_500);

    const grn = receiveStock({
      poId: po.id,
      warehouseId: 'wh-dubai',
      lines: [{ lineId: line.id, qty: 10 }],
      by: 'emp-40'
    });
    expect(grn.lines[0].split).toEqual([
      { projectId: p1.id, qty: 5 },
      { projectId: p2.id, qty: 3 },
      { costCentre: centre, qty: 2 }
    ]);
    expect(() => setPurchaseOrderAllocations(po.id, [{ lineId: line.id, allocations: [] }], OFFICER)).toThrow(
      'proc.alloc.err.received'
    );
    const held = stockReservations.filter((r) => r.poId === po.id && r.status === 'open');
    expect(held.map((r) => [r.projectId, r.qty]).sort()).toEqual([
      [p1.id, 5],
      [p2.id, 3]
    ]);
    const charged = costPostings.find((c) => c.costCentre === centre && c.sourceCode === grn.code)!;
    expect(charged).toMatchObject({ projectId: '', sourceType: 'costCentre' });

    // One issue note per project: each project's actual cost is its share.
    const first = allocateToProject(po.id, 'emp-40');
    const second = allocateToProject(po.id, 'emp-40');
    const byProject = Object.fromEntries(
      [first, second].map((r) => [r.allocation.projectId, r.allocation.lines[0].qty])
    );
    expect(byProject).toEqual({ [p1.id]: 5, [p2.id]: 3 });

    // The books: the cost centre's share is its expense, on no project.
    syncLedger();
    const entry = journalEntries.find((e) => e.sourceKey === `cost:${charged.id}`)!;
    const debit = entry.lines.find((l) => l.debit > 0)!;
    expect(debit).toMatchObject({ accountId: accountByKey('generalExpenses').id, costCentre: centre });
    expect(debit.projectId).toBeUndefined();
  });

  it('keeps general stock out of an order delivered to site', () => {
    const po = order(running[0].id);
    po.delivery = 'ordered';
    setPurchaseOrderAllocations(
      po.id,
      [{ lineId: po.lines[0].id, allocations: [{ projectId: running[0].id, qty: 6 }, { qty: 4 }] }],
      OFFICER
    );
    expect(() => setDirectToSite(po.id, true)).toThrow('proc.alloc.err.stockOnSite');
  });
});

describe('PRC-05 line-by-line match', () => {
  const tolerance = automationSettings.billTolerancePercent;
  afterEach(() => {
    automationSettings.billTolerancePercent = tolerance;
  });

  it('matches each invoice line, holds a line outside tolerance out of the books until management accepts it', () => {
    automationSettings.billTolerancePercent = 5;
    const po = order('');
    const l1 = po.lines[0].id;
    receiveStock({ poId: po.id, warehouseId: 'wh-dubai', lines: [{ lineId: l1, qty: 6 }], by: 'emp-40' });
    const input = (ref: string, qty: number, price: number) => ({
      poId: po.id,
      supplierId: '',
      projectId: '',
      reference: `${ref}-${po.code}`,
      amount: Math.round(qty * price * 100) / 100,
      issueDate: today(),
      dueDays: 30,
      vatTreatment: 'standard' as const,
      lines: [{ poLineId: l1, qty, unitPrice: price }]
    });
    expect(() =>
      createBill({ ...input('X', 1, 100), lines: [{ poLineId: 'nope', qty: 1, unitPrice: 1 }] }, ACCOUNTANT)
    ).toThrow('finance.bill.err.lineUnknown');
    // 4% over the order price: within tolerance.
    const first = createBill(input('A', 5, 104), ACCOUNTANT);
    expect(billMatch(first)).toMatchObject({
      status: 'matched',
      lines: [{ status: 'matched', received: 6, billed: 5 }]
    });
    // 10% over the price, and 5 + 2 billed against 6 arrived.
    const second = createBill(input('B', 2, 110), ACCOUNTANT);
    expect(billMatch(second)?.lines?.[0]).toMatchObject({
      status: 'exception',
      reasons: ['price', 'qtyOverReceived'],
      billed: 7,
      qtyVariance: 1,
      priceVariancePct: 10
    });
    expect(billMatch(second)?.reasons).toContain('lineVariance');
    // A later invoice never reopens an earlier one.
    expect(billMatch(first)?.lines?.[0].status).toBe('matched');
    expect(billHoldsPosting(first)).toBe(false);
    expect(billHoldsPosting(second)).toBe(true);

    syncLedger();
    expect(journalEntries.some((e) => e.sourceId === first.id)).toBe(true);
    expect(journalEntries.some((e) => e.sourceId === second.id)).toBe(false);
    expect(() => requestBillPayment(second.id, 100, 'bank', 'T', ACCOUNTANT)).toThrow('finance.bill.matchException');

    // Corrected to the order price: still more than arrived.
    setBillLines(second.id, [{ poLineId: l1, qty: 2, unitPrice: 100 }], ACCOUNTANT);
    expect(billMatch(second)?.lines?.[0].reasons).toEqual(['qtyOverReceived']);
    expect(() => acceptBillMatch(second.id, 'Delivery note seen', ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    acceptBillMatch(second.id, 'Delivery note seen', GM);
    syncLedger();
    expect(journalEntries.some((e) => e.sourceId === second.id)).toBe(true);
    expect(bills.includes(second)).toBe(true);
  });

  it('self-assesses VAT on an import under the reverse charge, net zero', () => {
    const before = vatReturn(today(), today());
    const bill = createBill(
      {
        supplierId: suppliers[0].id,
        projectId: '',
        reference: `IMP-${Math.random().toString(36).slice(2, 8)}`,
        amount: 1_000,
        issueDate: today(),
        dueDays: 30,
        vatTreatment: 'reverseCharge'
      },
      ACCOUNTANT
    );
    syncLedger();
    const entry = journalEntries.find((e) => e.sourceId === bill.id)!;
    const on = (key: 'vatInput' | 'vatOutput') => entry.lines.find((l) => l.accountId === accountByKey(key).id)!;
    const aed = bill.amount;
    const vat = Math.round(aed * 5) / 100;
    expect(on('vatInput')).toMatchObject({ debit: vat, vatTreatment: 'reverseCharge' });
    expect(on('vatOutput')).toMatchObject({ credit: vat, vatTreatment: 'reverseCharge' });
    const after = vatReturn(today(), today());
    expect(after.reverseChargeSupplies - before.reverseChargeSupplies).toBeCloseTo(aed, 2);
    expect(after.reverseChargeVat - before.reverseChargeVat).toBeCloseTo(vat, 2);
    expect(after.taxableSales).toBeCloseTo(before.taxableSales, 2);
    expect(after.netPayable).toBeCloseTo(before.netPayable, 2);
  });
});
