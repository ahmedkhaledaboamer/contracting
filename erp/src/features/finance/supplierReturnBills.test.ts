import { beforeAll, describe, expect, it } from 'vitest';
import { bills } from '../../data/finance';
import { suppliers } from '../../data/suppliers';
import type { Bill } from '../../types/backoffice';
import type { BillFx } from '../../types/fx';
import { syncLedger, trialBalance } from '../accounting/engine';
import { addDebitNote, returnToBills } from './engine';

/** B7 and B8: the twin of app/Modules/Finance/Tests/Feature/SupplierReturnBillsTest.php. */
let n = 0;
function bill(poId: string, amount: number, paid: number, fx?: BillFx): Bill {
  const b: Bill = {
    id: `bill-srb-${++n}`,
    code: `SRB-${n}`,
    poId,
    poCode: 'PO-T',
    supplierId: suppliers[0].id,
    projectId: '',
    currency: 'AED',
    amount,
    paid,
    issueDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 30 * 86400e3).toISOString(),
    status: paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'open',
    fx
  };
  // Bills are kept newest first.
  bills.unshift(b);
  return b;
}
const input = (value: number) => ({ value, reason: 'Damaged', returnCode: 'SR-T', by: 'emp-13' });
const balanced = () => {
  syncLedger();
  expect(trialBalance({}).difference).toBe(0);
};

describe('supplier returns over an order bills (B7, B8)', () => {
  beforeAll(() => syncLedger());

  it('spreads a return over the order bills, oldest first', () => {
    const older = bill('po-srb-1', 8000, 0);
    const newer = bill('po-srb-1', 2000, 0);
    const back = returnToBills('po-srb-1', input(5000));
    expect([older.amount, newer.amount]).toEqual([3000, 2000]);
    expect(back.notes.reduce((s, x) => s + x.total, 0)).toBe(5000);
    expect(back.bill?.id).toBe(older.id);
    balanced();
  });

  it('takes the unpaid bill first and leaves the rest as supplier credit on the paid one', () => {
    const paid = bill('po-srb-2', 8000, 8000);
    const open = bill('po-srb-2', 2000, 0);
    const back = returnToBills('po-srb-2', input(5000));
    expect([open.amount, open.status]).toEqual([0, 'paid']);
    expect([paid.amount, paid.paid, paid.status]).toEqual([5000, 8000, 'paid']);
    expect([back.notes.length, back.bill?.id]).toEqual([2, open.id]);
    const more = returnToBills('po-srb-2', input(9000));
    expect([more.notes.reduce((s, x) => s + x.total, 0), paid.amount]).toEqual([5000, 0]);
    balanced();
  });

  it('lowers a foreign bill in its own currency in proportion', () => {
    const b = bill('po-srb-3', 4050, 0, { currency: 'EUR', rate: 4.05, amount: 1000, paid: 0 });
    const note = addDebitNote(b, input(1012.5));
    expect([b.amount, b.fx?.amount, note.fxTotal]).toEqual([3037.5, 750, 250]);
    addDebitNote(b, input(99999));
    expect([b.amount, b.fx?.amount]).toEqual([0, 0]);
  });
});
