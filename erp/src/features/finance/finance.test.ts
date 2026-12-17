import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { financeMock } from '../../mocks/backofficeMock';
import { bills, invoices, payments } from '../../data/finance';
import { journalEntries } from '../../data/accounting';
import type { Bill, Invoice, Payment } from '../../types/backoffice';
import { demoProof, executePayment, recordPayment, requestBillPayment, verifyPayment } from '../backoffice/engine';
import { syncLedger } from '../accounting/engine';
import { aging, billNet, issued, openBalance } from '../../utils/finance';
import { bucketFor, calendarDaysBetween, installmentAging } from './aging';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
let serial = 0;

beforeAll(() => {
  seedCaseStudy();
  syncLedger();
});

function testBill(amount = 10_000): Bill {
  serial += 1;
  const bill: Bill = {
    id: `bill-test-${serial}`,
    code: `AP-TEST-${serial}`,
    poId: `po-test-${serial}`,
    poCode: `PO-TEST-${serial}`,
    supplierId: 'sup-1',
    projectId: 'prj-1',
    currency: 'AED',
    amount,
    paid: 0,
    issueDate: '2026-10-01T00:00:00.000Z',
    dueDate: '2026-10-31T00:00:00.000Z',
    status: 'open'
  };
  bills.unshift(bill);
  return bill;
}

const postedFor = (id: string) => {
  syncLedger();
  return journalEntries.filter((e) => e.sourceId === id && e.status === 'posted');
};

describe('outgoing payments: GM approves, then Accounts executes with proof', () => {
  it('cannot be executed before the GM approves it', () => {
    const bill = testBill();
    const pay = requestBillPayment(bill.id, 4_000, 'bank', 'SWIFT-T1', ACCOUNTANT);
    expect(pay.status).toBe('pendingApproval');
    expect(() =>
      executePayment({ id: pay.id, method: 'bank', reference: 'SWIFT-T1', proof: demoProof('SWIFT-T1') }, ACCOUNTANT)
    ).toThrow('finance.pay.awaitingGm');
    expect(bill.paid).toBe(0);
  });

  it('does not let the Accountant approve, nor the GM execute', () => {
    const bill = testBill();
    const pay = requestBillPayment(bill.id, 1_000, 'bank', 'SWIFT-T2', ACCOUNTANT);
    expect(() => financeMock.decidePayments({ ids: [pay.id], approve: true }, { actorId: ACCOUNTANT })).toThrow(
      'acct.err.forbidden'
    );
    expect(pay.status).toBe('pendingApproval');
    financeMock.decidePayments({ ids: [pay.id], approve: true }, { actorId: GM });
    expect(() =>
      financeMock.executePayment(
        { id: pay.id, method: 'bank', reference: 'SWIFT-T2', proof: demoProof('SWIFT-T2') },
        { actorId: GM }
      )
    ).toThrow('acct.err.forbidden');
  });

  it('approval waits for execution; execution needs proof and only then pays the bill and posts the ledger', () => {
    const bill = testBill(8_000);
    const pay = requestBillPayment(bill.id, 8_000, 'bank', 'SWIFT-T3', ACCOUNTANT);
    financeMock.decidePayments({ ids: [pay.id], approve: true }, { actorId: GM });
    expect(pay.status).toBe('approved');
    expect(pay.approvedBy).toBe(GM);
    expect(bill.paid).toBe(0);
    expect(postedFor(pay.id)).toHaveLength(0);

    const noProof = { name: '', type: '', size: 0, dataUrl: '' };
    expect(() =>
      financeMock.executePayment(
        { id: pay.id, method: 'bank', reference: 'SWIFT-T3', proof: noProof },
        { actorId: ACCOUNTANT }
      )
    ).toThrow('finance.pay.proofRequired');
    expect(pay.status).toBe('approved');

    const done = financeMock.executePayment(
      { id: pay.id, method: 'bank', reference: 'SWIFT-T3', date: '2026-11-10', proof: demoProof('SWIFT-T3') },
      { actorId: ACCOUNTANT }
    ) as Payment;
    expect(done.status).toBe('recorded');
    expect(done.executedBy).toBe(ACCOUNTANT);
    expect(done.proof?.name).toBe('SWIFT-T3.txt');
    expect(done.date.slice(0, 10)).toBe('2026-11-10');
    expect(bill.paid).toBe(8_000);
    expect(bill.status).toBe('paid');
    expect(postedFor(pay.id)).toHaveLength(1);
    expect(() =>
      executePayment({ id: pay.id, method: 'bank', reference: 'X', proof: demoProof('X') }, ACCOUNTANT)
    ).toThrow('finance.pay.notApprovedForExecution');
  }, 20_000); // Posts the whole ledger; slow when the full suite runs in parallel.

  it('does not let requests exceed what is left on the bill', () => {
    const bill = testBill(5_000);
    requestBillPayment(bill.id, 5_000, 'bank', 'SWIFT-T4', ACCOUNTANT);
    expect(() => requestBillPayment(bill.id, 100, 'bank', 'SWIFT-T5', ACCOUNTANT)).toThrow('finance.pay.nothingDue');
  });
});

describe('manual customer payments need uploaded proof', () => {
  const openInvoice = () => {
    const pending = (id: string) =>
      payments.filter((p) => p.invoiceId === id && p.status === 'pending').reduce((s, p) => s + p.amount, 0);
    return invoices.find(
      (i) =>
        (i.status === 'sent' || i.status === 'overdue' || i.status === 'partial') &&
        openBalance(i) - pending(i.id) > 100
    )!;
  };

  it('refuses to verify a manual payment without proof, and verifies it once proof is attached', () => {
    const invoice = openInvoice();
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: 10,
      method: 'bank',
      reference: 'NO-PROOF-1',
      by: ACCOUNTANT
    });
    expect(payment.channel).toBe('manual');
    expect(() => verifyPayment(payment.id, GM)).toThrow('finance.pay.proofRequired');
    expect(payment.status).toBe('pending');
    verifyPayment(payment.id, GM, demoProof('NO-PROOF-1'));
    expect(payment.status).toBe('verified');
    expect(payment.proof?.uploadedBy).toBe(GM);
  });

  it('rejects a manual payment submitted to the API without proof', () => {
    const invoice = openInvoice();
    expect(() =>
      financeMock.recordPayment(
        { invoiceId: invoice.id, amount: 10, method: 'cash', reference: 'NO-PROOF-2' },
        { actorId: ACCOUNTANT }
      )
    ).toThrow('validation.invalid');
    const result = financeMock.recordPayment(
      { invoiceId: invoice.id, amount: 10, method: 'cash', reference: 'WITH-PROOF', proof: demoProof('WITH-PROOF') },
      { actorId: ACCOUNTANT }
    ) as { payment: Payment };
    expect(result.payment.proof?.name).toBe('WITH-PROOF.txt');
    expect((financeMock.verifyPayment({ id: result.payment.id }, { actorId: GM }) as Payment).status).toBe('verified');
  });

  it('lets gateway payments through without an upload', () => {
    const invoice = openInvoice();
    const { payment } = recordPayment({
      invoiceId: invoice.id,
      amount: 10,
      method: 'card',
      reference: 'GW-1',
      by: 'system:gateway',
      channel: 'gateway'
    });
    expect(verifyPayment(payment.id, 'system:gateway').status).toBe('verified');
  });
});

describe('receivables aging by installment', () => {
  const inv = (over: Partial<Invoice>): Invoice => ({
    id: 'i',
    code: 'INV',
    clientId: 'c-1',
    projectId: 'p-1',
    kind: 'progress',
    label: { en: 'Second 40%', ar: 'الدفعة الثانية 40%' },
    currency: 'AED',
    net: 10_000,
    vatRate: 5,
    vat: 500,
    total: 10_500,
    paid: 0,
    status: 'sent',
    issueDate: '2025-11-03T00:00:00.000Z',
    dueDate: '2025-12-03T00:00:00.000Z',
    ...over
  });
  const receipt = (invoiceId: string, date: string, status: Payment['status'] = 'verified'): Payment => ({
    id: `p-${invoiceId}-${date}`,
    code: 'PAY',
    direction: 'in',
    invoiceId,
    amount: 10_500,
    currency: 'AED',
    method: 'bank',
    reference: 'R',
    date,
    by: ACCOUNTANT,
    status
  });

  it('buckets by days past due', () => {
    // FIN-04: not yet due is its own bucket (current), then 1–30, 31–60, 61–90 and 90+.
    expect([0, 1, 30, 31, 60, 61, 90, 91, 400].map(bucketFor)).toEqual([
      'cur',
      'b0',
      'b0',
      'b1',
      'b1',
      'b2',
      'b2',
      'b3',
      'b3'
    ]);
    expect(calendarDaysBetween('2025-12-03T00:00:00.000Z', '2025-12-07T18:30:00.000Z')).toBe(4);
  });

  it('lists each open installment with its outstanding balance, days overdue and bucket', () => {
    const rows = installmentAging(
      [
        inv({
          id: 'a',
          kind: 'advance',
          label: { en: 'Advance 40%', ar: 'دفعة مقدمة 40%' },
          paid: 10_500,
          status: 'paid'
        }),
        inv({ id: 'b', paid: 4_000, status: 'partial', dueDate: '2026-09-01T00:00:00.000Z' }),
        inv({ id: 'c', kind: 'final', total: 5_250, dueDate: '2026-11-30T00:00:00.000Z' }),
        inv({ id: 'd', status: 'pendingApproval' })
      ],
      [],
      '2026-11-16T09:00:00.000Z'
    );
    expect(rows.map((r) => r.invoiceId)).toEqual(['b', 'c']);
    const [second, final] = rows;
    expect(second.outstanding).toBe(6_500);
    expect(second.daysOverdue).toBe(76);
    expect(second.bucket).toBe('b2');
    expect(final.daysOverdue).toBe(0);
    expect(final.bucket).toBe('cur');
  });

  it('shows how late a settled installment was paid (case study: due 03 Dec, paid 07 Dec = 4 days)', () => {
    const second = inv({ id: 's', paid: 10_500, status: 'paid' });
    const rows = installmentAging(
      [second],
      [receipt('s', '2025-12-07T10:00:00.000Z'), receipt('s', '2025-12-20T10:00:00.000Z', 'failed')],
      '2026-11-16T09:00:00.000Z',
      { includePaid: true }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].daysOverdue).toBe(4);
    expect(rows[0].bucket).toBeUndefined();
    expect(rows[0].lastPaidAt).toBe('2025-12-07T10:00:00.000Z');
  });
});

describe('aging and expense basis (FIN-04, FIN-03)', () => {
  it('splits balances into current, 1–30, 31–60, 61–90 and 90+ days past due', () => {
    const today = '2026-12-09T08:00:00.000Z';
    const rows = [
      { due: '2026-12-20', amount: 1 },
      { due: '2026-12-09', amount: 2 },
      { due: '2026-12-08', amount: 4 },
      { due: '2026-10-25', amount: 8 },
      { due: '2026-09-15', amount: 16 },
      { due: '2026-01-01', amount: 32 }
    ];
    expect(
      aging(
        rows,
        (r) => r.due,
        (r) => r.amount,
        today
      )
    ).toEqual([
      { bucket: 'current', amount: 3 },
      { bucket: '1–30', amount: 4 },
      { bucket: '31–60', amount: 8 },
      { bucket: '61–90', amount: 16 },
      { bucket: '90+', amount: 32 }
    ]);
  });

  it('counts a supplier bill net of recoverable VAT, and a void invoice nowhere', () => {
    expect(billNet({ amount: 1050, vatTreatment: 'standard' })).toBe(1000);
    expect(billNet({ amount: 1000, vatTreatment: 'exempt' })).toBe(1000);
    expect(issued({ status: 'void' } as Invoice)).toBe(false);
    expect(issued({ status: 'overdue' } as Invoice)).toBe(true);
  });
});
