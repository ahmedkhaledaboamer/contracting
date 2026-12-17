import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { invoices, payments } from '../../data/finance';
import { journalEntries } from '../../data/accounting';
import { projects } from '../../data/projects';
import { accountByKey, syncLedger } from '../accounting/engine';
import type { Invoice, Payment } from '../../types/backoffice';
import { openBalance } from '../../utils/finance';
import { businessDay } from '../../utils/periods';
import {
  allocatePayment,
  createInvoice,
  decideInvoice,
  demoProof,
  moveCheque,
  recordPayment,
  requestRefund,
  requestTaxInvoice,
  unbilledTerms,
  verifyPayment,
  voidInvoice
} from '../backoffice/engine';

/** FIN-01…FIN-07, FIN-12: the same rules as the backend's BillingTest. */
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
let serial = 0;
const billableTerms = (): Record<string, number[]> => Object.fromEntries(projects.map((p) => [p.id, unbilledTerms(p)]));

beforeAll(() => {
  seedCaseStudy();
});

function invoice(status: Invoice['status'], total = 10_500): Invoice {
  serial += 1;
  const net = Math.round((total / 1.05) * 100) / 100;
  const inv: Invoice = {
    id: `inv-bill-${serial}`,
    code: `T-${serial}`,
    clientId: invoices[0].clientId,
    kind: 'advance',
    label: { en: 'Advance', ar: 'مقدم' },
    currency: 'AED',
    net,
    vatRate: 5,
    vat: Math.round((total - net) * 100) / 100,
    total,
    paid: 0,
    status,
    issueDate: '2026-01-01T00:00:00.000Z',
    dueDate: '2099-01-01T00:00:00.000Z',
    createdBy: ACCOUNTANT
  };
  invoices.unshift(inv);
  return inv;
}

const receive = (input: Partial<Parameters<typeof recordPayment>[0]>) =>
  recordPayment({
    amount: 1_000,
    method: 'bank',
    reference: `R-${(serial += 1)}`,
    by: ACCOUNTANT,
    proof: demoProof('bank-advice'),
    ...input
  }).payment;

/** The entry's movement on an account: debit less credit. */
function moved(key: string, account: Parameters<typeof accountByKey>[0]) {
  syncLedger();
  const entry = journalEntries.find((e) => e.sourceKey === key);
  return entry?.lines
    .filter((l) => l.accountId === accountByKey(account).id)
    .reduce((s, l) => s + l.debit - l.credit, 0);
}

describe('proforma and tax invoice (FIN-01, FIN-02, FIN-05)', () => {
  it('posts nothing until the tax invoice is approved, then takes its official number', () => {
    const inv = invoice('proforma');
    const code = inv.code;
    const pay = receive({ invoiceId: inv.id, amount: inv.total });
    verifyPayment(pay.id, GM);
    expect(inv.status).toBe('proforma');
    expect(moved(`invoice:${inv.id}`, 'receivables')).toBeUndefined();
    expect(moved(`receipt:${pay.id}`, 'customerAdvances')).toBe(-10_500);

    requestTaxInvoice(inv.id, ACCOUNTANT);
    expect(inv).toMatchObject({ status: 'pendingApproval', proformaCode: code });
    expect(inv.code).toMatch(/^DRF-/);
    expect(() => decideInvoice(inv.id, true, ACCOUNTANT)).toThrow();
    decideInvoice(inv.id, true, GM);
    expect(inv.code).toMatch(/^INV-/);
    expect(inv.status).toBe('paid');
    expect(inv.original).toMatchObject({ code: inv.code, total: 10_500 });
    expect(moved(`advanceApplied:${pay.id}`, 'receivables')).toBe(-10_500);
  });

  it('goes back to the proforma when refused', () => {
    const inv = invoice('proforma');
    const code = inv.code;
    requestTaxInvoice(inv.id, ACCOUNTANT);
    decideInvoice(inv.id, false, GM);
    expect(inv).toMatchObject({ status: 'proforma', code });
  });
});

describe('billing part of an installment (FIN-03)', () => {
  it('bills an amount, a percentage and items, never more than what is left', () => {
    const terms = billableTerms();
    const project = projects.find((p) => (terms[p.id] ?? []).length > 0)!;
    const termIndex = terms[project.id][0];
    const bill = (input: object) => createInvoice({ projectId: project.id, termIndex, ...input }, ACCOUNTANT);

    const half = bill({ basis: 'percent', percent: 50 });
    expect(half.partial).toBe(true);
    expect(billableTerms()[project.id]).toContain(termIndex);
    expect(() => bill({ basis: 'amount', amount: half.net + 1 })).toThrow('finance.inv.overInstallment');
    expect(() => bill({ basis: 'amount', amount: 0 })).toThrow('finance.inv.amountRequired');

    const item = bill({ basis: 'items', lines: [{ description: 'Distribution board', qty: 2, unitPrice: 10.25 }] });
    expect(item).toMatchObject({ net: 20.5, lines: [{ amount: 20.5 }] });
    const last = bill({});
    expect(last.partial).toBeUndefined();
    expect(billableTerms()[project.id] ?? []).not.toContain(termIndex);

    // Refusing one opens its part again, even though the last one had closed the installment.
    decideInvoice(half.id, false, GM);
    expect(billableTerms()[project.id]).toContain(termIndex);
    expect(bill({}).net).toBeCloseTo(half.net, 2);
    decideInvoice(last.id, true, GM);
    voidInvoice(last.id, 'Wrong project', ACCOUNTANT);
    expect(billableTerms()[project.id]).toContain(termIndex);
  });
});

describe('customer advances (FIN-06)', () => {
  it('waits without an invoice, then goes on invoices with no cash moving', () => {
    const inv = invoice('sent');
    const pay = receive({ clientId: inv.clientId, amount: 4_000 });
    expect(() => allocatePayment({ id: pay.id, invoiceId: inv.id, amount: 100 }, ACCOUNTANT)).toThrow(
      'finance.adv.notAdvance'
    );
    verifyPayment(pay.id, GM);
    expect(pay.voucherCode).toMatch(/^RV-/);
    expect(() => allocatePayment({ id: pay.id, invoiceId: inv.id, amount: 4_000.01 }, ACCOUNTANT)).toThrow(
      'finance.adv.tooMuch'
    );
    allocatePayment({ id: pay.id, invoiceId: inv.id, amount: 1_500 }, ACCOUNTANT);
    expect(openBalance(inv)).toBe(9_000);
    expect(inv.status).toBe('partial');
    expect(moved(`receipt:${pay.id}`, 'customerAdvances')).toBe(-4_000);
    expect(moved(`allocation:${pay.id}:0`, 'receivables')).toBe(-1_500);
    expect(() => requestRefund(pay.id, ACCOUNTANT, 'Cancelled', { amount: 2_501 })).toThrow('finance.refund.tooMuch');
  });
});

describe('cheques (FIN-07)', () => {
  const cheque = (dueDate: string) => ({ number: `10${serial}`, bank: 'ENBD', dueDate });
  const today = businessDay(Date.now());

  it('is deposited on its date, clears, and is reversed if it bounces later', () => {
    const inv = invoice('sent');
    const pay: Payment = receive({ invoiceId: inv.id, method: 'cheque', cheque: cheque(today) });
    expect(() => verifyPayment(pay.id, GM)).toThrow('finance.chq.notDeposited');
    moveCheque({ id: pay.id, action: 'deposit' }, ACCOUNTANT);
    verifyPayment(pay.id, GM);
    expect(pay.cheque?.status).toBe('cleared');
    expect(inv.paid).toBe(1_000);
    expect(moved(`receipt:${pay.id}`, 'bank')).toBe(1_000);

    moveCheque({ id: pay.id, action: 'bounce', reason: 'Insufficient funds' }, ACCOUNTANT);
    expect(pay).toMatchObject({ status: 'failed', cheque: { status: 'bounced' } });
    expect(inv.paid).toBe(0);
    syncLedger();
    const receipt = journalEntries.find((e) => e.sourceKey === `receipt:${pay.id}`)!;
    const reversal = journalEntries.filter((e) => e.reversalOf === receipt.id);
    expect(reversal).toHaveLength(1);
    expect(reversal[0].lines.find((l) => l.accountId === accountByKey('bank').id)?.credit).toBe(1_000);

    const next = receive({
      invoiceId: inv.id,
      method: 'cheque',
      cheque: { ...cheque(today), replacesId: pay.id }
    });
    expect(next.cheque?.replacesId).toBe(pay.id);
    expect(payments.find((p) => p.id === pay.id)?.cheque?.status).toBe('replaced');
  });

  it('is not deposited before its date, and one in hand has not bounced', () => {
    const inv = invoice('sent');
    const pay = receive({ invoiceId: inv.id, method: 'cheque', cheque: cheque('2099-01-01') });
    expect(() => moveCheque({ id: pay.id, action: 'deposit' }, ACCOUNTANT)).toThrow('finance.chq.notDue');
    expect(() => moveCheque({ id: pay.id, action: 'bounce', reason: 'x' }, ACCOUNTANT)).toThrow(
      'finance.chq.notDeposited'
    );
  });
});

describe('card fees (FIN-12)', () => {
  it('posts the fee as a bank charge and credits the customer in full', () => {
    const inv = invoice('sent');
    const pay = receive({ invoiceId: inv.id, method: 'card' });
    expect(() => verifyPayment(pay.id, GM, undefined, 1_000)).toThrow('finance.pay.badFee');
    verifyPayment(pay.id, GM, undefined, 25.5);
    expect(inv.paid).toBe(1_000);
    expect(moved(`receipt:${pay.id}`, 'bank')).toBe(974.5);
    expect(moved(`receipt:${pay.id}`, 'bankCharges')).toBe(25.5);
    expect(moved(`receipt:${pay.id}`, 'receivables')).toBe(-1_000);
  });
});
