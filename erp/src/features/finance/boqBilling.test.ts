import { describe, expect, it } from 'vitest';
import type { BoqItem } from '../../types/domain';
import type { Invoice } from '../../types/backoffice';
import { invoices } from '../../data/finance';
import { projects } from '../../data/projects';
import { createInvoice, unbilledTerms } from '../backoffice/engine';
import { boqBillingStatus, boqExcess } from './boqBilling';

const item = (id: string, qty: number, unitCost = 100, margin = 0): BoqItem => ({
  id,
  system: 'concrete',
  name: { en: id, ar: id },
  brand: 'B',
  model: id,
  qty,
  unitCost,
  margin
});

type Billed = Pick<Invoice, 'projectId' | 'status' | 'net' | 'creditNotes' | 'lines'>;
const billed = (qty: number, unitPrice: number, extra: Partial<Billed> = {}): Billed => ({
  projectId: 'p',
  status: 'sent',
  net: qty * unitPrice,
  lines: [{ boqItemId: 'b1', description: 'x', qty, unitPrice, amount: qty * unitPrice }],
  ...extra
});

describe('FIN-03-EXT-01: BOQ billing status', () => {
  const project = { id: 'p', value: 2000, boqItems: [item('b1', 10), item('b2', 10)] };

  it('rates each line at its share of the contract value', () => {
    const [b1] = boqBillingStatus(project, []);
    expect(b1).toMatchObject({ contractQty: 10, changeQty: 0, approvedQty: 10, unitRate: 100, contractAmount: 1000 });
    // Services and discounts spread over the lines: the value is 2,400, so each unit is worth 120.
    expect(boqBillingStatus({ ...project, value: 2400 }, [])[0].unitRate).toBe(120);
  });

  it('counts live invoices only and lowers what an approved credit note took back', () => {
    const credit = { net: 200, vat: 10, total: 210, status: 'approved' } as NonNullable<Invoice['creditNotes']>[number];
    const rows = boqBillingStatus(project, [
      billed(4, 100),
      billed(3, 100, { status: 'rejected' }),
      billed(4, 100, { net: 200, creditNotes: [credit] }),
      billed(1, 100, { projectId: 'other' })
    ]);
    expect(rows[0]).toMatchObject({ billedQty: 6, billedAmount: 600, remainingQty: 4, remainingAmount: 400 });
  });

  it('an approved change order raises the approved quantity over the signed one', () => {
    const changed = { ...project, boqItems: [item('b1', 14), item('b2', 10), item('v-0', 2)] };
    const rows = boqBillingStatus({ ...changed, boqRevisions: [{ items: project.boqItems }] }, []);
    expect(rows[0]).toMatchObject({ contractQty: 10, changeQty: 4, approvedQty: 14 });
    expect(rows[2]).toMatchObject({ contractQty: 0, changeQty: 2 });
  });

  it('refuses a line past what is left, in quantity or in amount', () => {
    const rows = boqBillingStatus(project, [billed(6, 100)]);
    expect(boqExcess(rows, [{ boqItemId: 'b1', qty: 4, amount: 400 }])).toBeUndefined();
    expect(boqExcess(rows, [{ boqItemId: 'b1', qty: 5, amount: 400 }])).toBe('finance.inv.overBoq');
    expect(boqExcess(rows, [{ boqItemId: 'b1', qty: 2, amount: 500 }])).toBe('finance.inv.overBoqAmount');
    expect(boqExcess(rows, [{ boqItemId: 'nope', qty: 1, amount: 1 }])).toBe('validation.invalid');
    expect(boqExcess(rows, [{ qty: 99, amount: 99999 }])).toBeUndefined();
  });

  it('the invoice engine applies the amount limit', () => {
    const p = projects.find((x) => unbilledTerms(x).length > 0 && x.boqItems.length > 0)!;
    const line = boqBillingStatus(p, invoices).find((r) => r.remainingQty >= 1)!;
    const bill = (unitPrice: number) =>
      createInvoice({
        projectId: p.id,
        termIndex: unbilledTerms(p)[0],
        basis: 'items',
        lines: [{ boqItemId: line.id, description: 'x', qty: 1, unitPrice }]
      });
    expect(() => bill(line.remainingAmount + 100)).toThrow('finance.inv.overBoqAmount');
    bill(1).status = 'rejected';
  });
});
