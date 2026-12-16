import { describe, expect, it } from 'vitest';
import { accounts } from '../../data/accounting';
import { invoices, payments } from '../../data/finance';
import type { Invoice, Payment } from '../../types/backoffice';
import { createEntry, postEntry, profitAndLoss, today } from './engine';
import { costCentreReport, customerStatement, pnlComparison } from './managementReports';

const ACCOUNTANT = 'emp-13';
const id = (code: string) => accounts.find((a) => a.code === code)!.id;
const post = (date: string, lines: { accountId: string; debit: number; credit: number; costCentre?: string }[]) =>
  postEntry(createEntry({ date, reference: 'MR', memo: 'Test', lines }, ACCOUNTANT).id, ACCOUNTANT);
const lastYear = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;

describe('ACC-01 management reports', () => {
  it('compares month and year with last year and splits the P&L by cost centre', () => {
    const day = today();
    const before = pnlComparison(day);
    const rentBefore = before.expenses.rows.find((r) => r.code === '6200');
    expect(() =>
      post(day, [
        { accountId: id('6200'), debit: 1, credit: 0, costCentre: 'nowhere' },
        { accountId: id('1110'), debit: 0, credit: 1 }
      ])
    ).toThrow('acct.err.costCentre');
    post(day, [
      { accountId: id('6200'), debit: 1000, credit: 0, costCentre: 'office' },
      { accountId: id('1110'), debit: 0, credit: 1000 }
    ]);
    post(day, [
      { accountId: id('1110'), debit: 3000, credit: 0 },
      { accountId: id('4900'), debit: 0, credit: 3000, costCentre: 'operations' }
    ]);
    post(day, [
      { accountId: id('6200'), debit: 250, credit: 0 },
      { accountId: id('1110'), debit: 0, credit: 250 }
    ]);
    post(lastYear(day), [
      { accountId: id('6200'), debit: 400, credit: 0 },
      { accountId: id('1110'), debit: 0, credit: 400 }
    ]);
    const cmp = pnlComparison(day);
    const rent = cmp.expenses.rows.find((r) => r.code === '6200')!;
    expect(rent.month - (rentBefore?.month ?? 0)).toBe(1250);
    expect(rent.monthPriorYear - (rentBefore?.monthPriorYear ?? 0)).toBe(400);
    expect(cmp.netProfit.month - before.netProfit.month).toBe(1750);

    const from = `${day.slice(0, 4)}-01-01`;
    const cc = costCentreReport(from, day);
    const by = Object.fromEntries(cc.rows.map((r) => [r.key, r.net]));
    expect(by.office).toBe(-1000);
    expect(by.operations).toBe(3000);
    expect(cc.rows[cc.rows.length - 1]?.key).toBe('unallocated');
    expect(cc.netProfit).toBe(profitAndLoss({ from, to: day }).netProfit);
  });

  it('runs a customer statement from its opening balance', () => {
    const now = new Date().toISOString();
    const from = `${today().slice(0, 7)}-01`;
    const inv = {
      id: 'inv-mr',
      code: 'INV-MR',
      clientId: 'cl-mr',
      total: 1050,
      net: 1000,
      status: 'partiallyPaid',
      issueDate: '2000-01-15',
      creditNotes: [
        {
          id: 'cn-a',
          code: 'CN-A',
          date: now,
          decidedAt: now,
          net: 95.24,
          vat: 4.76,
          total: 100,
          reason: 'x',
          by: ACCOUNTANT,
          status: 'approved'
        },
        {
          id: 'cn-b',
          code: 'CN-B',
          date: now,
          net: 9.52,
          vat: 0.48,
          total: 10,
          reason: 'y',
          by: ACCOUNTANT,
          status: 'pendingApproval'
        }
      ]
    } as unknown as Invoice;
    invoices.push(inv, { ...inv, id: 'inv-mr2', code: 'PRO-MR', status: 'proforma', creditNotes: [] } as Invoice);
    const pay = (code: string, status: string) =>
      ({
        id: `pay-${code}`,
        code,
        direction: 'in',
        invoiceId: inv.id,
        clientId: 'cl-mr',
        amount: 500,
        status,
        date: now,
        verifiedAt: now,
        reference: 'R'
      }) as unknown as Payment;
    payments.push(pay('PAY-MR', 'verified'), pay('PAY-BOUNCED', 'failed'));
    const s = customerStatement('cl-mr', from, today());
    expect([s.opening, s.credits, s.debits, s.closing]).toEqual([1050, 600, 0, 450]);
    expect(s.lines.map((l) => l.kind).sort()).toEqual(['creditNote', 'payment']);
    expect(s.lines[s.lines.length - 1]?.balance).toBe(450);
  });
});
