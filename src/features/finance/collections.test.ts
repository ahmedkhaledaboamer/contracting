import { getInvoiceView, revokeInvoiceShare, shareInvoice } from '../portal/engine';
import { boqLeft } from './installments';
import { createVariation, reviewVariation } from '../operations/engine';
import { beforeAll, describe, expect, it } from 'vitest';
import { invoices, payments } from '../../data/finance';
import { projects } from '../../data/projects';
import { leftOf, type Invoice, type Payment, type PaymentProof } from '../../types/backoffice';
import { customerCredit, openBalance, recoverable, retentionHeld } from '../../utils/finance';
import { automationSettings } from '../../data/settings';
import { accountByKey, syncLedger, trialBalance } from '../accounting/engine';
import { journalEntries } from '../../data/accounting';
import type { SystemAccountKey } from '../../types/accounting';
import {
  allocatePayment,
  createInvoice,
  unbilledTerms,
  decideCreditNote,
  decideRefund,
  decideWriteOff,
  issueCreditNote,
  recordPayment,
  releaseRetention,
  requestRefund,
  requestWriteOff,
  reverseAllocation,
  setRetention,
  verifyPayment
} from '../backoffice/engine';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const proof: PaymentProof = {
  name: 'a.pdf',
  type: 'application/pdf',
  size: 4,
  dataUrl: 'data:application/pdf;base64,AA'
};

function balance(key: SystemAccountKey) {
  syncLedger();
  expect(trialBalance({}).difference).toBe(0);
  const id = accountByKey(key).id;
  const lines = journalEntries.flatMap((e) => (e.status === 'posted' ? e.lines : [])).filter((l) => l.accountId === id);
  return Math.round(lines.reduce((s, l) => s + l.debit - l.credit, 0) * 100) / 100;
}

let n = 0;
/** A fresh issued invoice of 10,500 with nothing paid. */
function fresh(): Invoice {
  const of =
    invoices.find((i) => i.projectId && i.status === 'sent') ?? invoices.find((i) => i.projectId && i.total > 0)!;
  const inv: Invoice = {
    ...structuredClone(of),
    id: `inv-col-${++n}`,
    code: `COL-${n}`,
    status: 'sent',
    net: 10000,
    vat: 500,
    total: 10500,
    paid: 0,
    migrated: undefined,
    proformaCode: undefined,
    retention: undefined,
    writeOff: undefined,
    creditNotes: undefined,
    issueDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86400e3 * 30).toISOString()
  };
  invoices.unshift(inv);
  return inv;
}

function receive(on: { invoiceId?: string; clientId?: string; projectId?: string }, amount: number): Payment {
  const { payment } = recordPayment({ ...on, amount, method: 'bank', reference: `COL-R${++n}`, by: ACCOUNTANT, proof });
  return verifyPayment(payment.id, GM);
}

describe('collections (FIN-06, FIN-08, FIN-09, ACC-07)', () => {
  beforeAll(() => {
    syncLedger();
  });

  it('takes a credit note on a paid invoice and refunds the customer credit from the receipt (SAL-02)', () => {
    const inv = fresh();
    const pay = receive({ invoiceId: inv.id }, 10500);
    expect(inv.status).toBe('paid');
    const owed = balance('receivables');
    expect(() => issueCreditNote({ id: inv.id, amount: 10501, reason: 'Goodwill' }, GM)).toThrow('finance.cn.tooMuch');
    const notes = issueCreditNote({ id: inv.id, amount: 1050, reason: 'Goodwill' }, GM).creditNotes!;
    const note = notes[notes.length - 1];
    const before = automationSettings.creditNoteGmAbove;
    automationSettings.creditNoteGmAbove = 1000;
    try {
      expect(() => decideCreditNote({ id: inv.id, noteId: note.id, approve: true }, ACCOUNTANT, 'accountant')).toThrow(
        'finance.cn.needsGm'
      );
      decideCreditNote({ id: inv.id, noteId: note.id, approve: true }, 'emp-1', 'ceo');
    } finally {
      automationSettings.creditNoteGmAbove = before;
    }
    expect([inv.total, inv.paid, inv.status, note.customerCredit, customerCredit(inv)]).toEqual([
      9450,
      10500,
      'paid',
      1050,
      1050
    ]);
    expect(balance('receivables')).toBe(owed - 1050);
    requestRefund(pay.id, ACCOUNTANT, 'Credit note', { amount: 1050 });
    decideRefund(pay.id, true, GM);
    expect([inv.paid, inv.status, customerCredit(inv)]).toEqual([9450, 'paid', 0]);
    expect(balance('receivables')).toBe(owed);
  });

  it('refunds a receipt in parts and never more than is left', () => {
    const inv = fresh();
    const pay = receive({ invoiceId: inv.id }, 1000);
    const owed = balance('receivables');
    expect(() => requestRefund(pay.id, ACCOUNTANT, 'Twice', { amount: 1001 })).toThrow('finance.refund.tooMuch');
    expect(() => requestRefund(pay.id, ACCOUNTANT, 'Twice', { amount: 300, method: 'cash' })).toThrow(
      'finance.refund.beneficiary'
    );
    requestRefund(pay.id, ACCOUNTANT, 'Twice', { amount: 300 });
    expect(() => decideRefund(pay.id, true, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    decideRefund(pay.id, true, GM);
    expect([pay.status, inv.paid, leftOf(pay)]).toEqual(['verified', 700, 700]);
    expect(balance('receivables')).toBe(owed + 300);
    requestRefund(pay.id, ACCOUNTANT, 'The rest');
    decideRefund(pay.id, true, GM);
    expect([pay.status, inv.paid]).toEqual(['refunded', 0]);
    expect(balance('receivables')).toBe(owed + 1000);
  });

  it('keeps an advance on its project, takes it back off an invoice, and refunds the rest', () => {
    const inv = fresh();
    const held = balance('customerAdvances');
    const pay = receive({ clientId: inv.clientId, projectId: inv.projectId }, 500);
    const other = fresh();
    other.projectId = 'prj-none';
    expect(() => allocatePayment({ id: pay.id, invoiceId: other.id, amount: 10 }, ACCOUNTANT)).toThrow(
      'finance.adv.otherProject'
    );
    allocatePayment({ id: pay.id, invoiceId: inv.id, amount: 200 }, ACCOUNTANT);
    const back = (amount: number, by: string) =>
      reverseAllocation({ id: pay.id, invoiceId: inv.id, amount, reason: 'Wrong one' }, by);
    expect(() => back(50, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');
    expect(() => back(201, GM)).toThrow('finance.adv.tooMuch');
    back(50, GM);
    expect([inv.paid, leftOf(pay)]).toEqual([150, 350]);
    expect(balance('customerAdvances')).toBe(held - 350);
    requestRefund(pay.id, ACCOUNTANT, 'Cancelled');
    decideRefund(pay.id, true, GM);
    expect(balance('customerAdvances')).toBe(held);
    expect(pay.status).toBe('verified');
    invoices.splice(invoices.indexOf(other), 1);
  });

  it('keeps retention on its own account and releases it in parts', () => {
    const inv = fresh();
    const before = [balance('retentionReceivable'), balance('receivables')];
    expect(() => setRetention({ id: inv.id, amount: 2101, releaseDate: inv.dueDate }, ACCOUNTANT)).toThrow(
      'finance.ret.percentRange'
    );
    setRetention({ id: inv.id, amount: 400, releaseDate: inv.dueDate }, ACCOUNTANT);
    expect([balance('retentionReceivable'), balance('receivables')]).toEqual([before[0] + 400, before[1] - 400]);
    expect(() => releaseRetention(inv.id, ACCOUNTANT, 401)).toThrow('finance.ret.tooMuch');
    releaseRetention(inv.id, ACCOUNTANT, 150);
    expect([retentionHeld(inv), balance('retentionReceivable')]).toEqual([250, before[0] + 250]);
    releaseRetention(inv.id, ACCOUNTANT);
    expect([balance('retentionReceivable'), balance('receivables'), inv.paid]).toEqual([...before, 0]);
  });

  it('writes off part of a balance, then the rest, and recovers money on it', () => {
    const inv = fresh();
    const bad = balance('badDebts');
    expect(() => requestWriteOff({ id: inv.id, reason: 'Will not pay', amount: 10501 }, ACCOUNTANT)).toThrow(
      'finance.pay.overBalance'
    );
    requestWriteOff({ id: inv.id, reason: 'Will not pay', amount: 100 }, ACCOUNTANT);
    decideWriteOff({ id: inv.id, approve: true }, GM);
    expect([inv.status, openBalance(inv)]).toEqual(['sent', 10400]);
    requestWriteOff({ id: inv.id, reason: 'Bankrupt' }, ACCOUNTANT);
    expect(openBalance(inv)).toBe(10400);
    decideWriteOff({ id: inv.id, approve: true }, GM);
    expect(inv.status).toBe('writtenOff');
    expect(balance('badDebts')).toBe(bad + 10500);
    const pay = receive({ invoiceId: inv.id }, 60);
    expect([pay.recovery, inv.paid, recoverable(inv, payments)]).toEqual([true, 0, 10440]);
    expect(balance('badDebts')).toBe(bad + 10440);
    expect(() => requestRefund(pay.id, ACCOUNTANT, 'No')).toThrow('finance.refund.recovery');
  });
});

describe('FIN-10: sharing an invoice', () => {
  it('opens what was issued and closes when revoked', () => {
    const inv = invoices.find((i) => i.status === 'sent' || i.status === 'overdue')!;
    const link = shareInvoice(inv.id, 'emp-13');
    expect(link.channel).toBe('whatsapp');
    expect(link.message.en).toContain(link.path);
    const token = link.path.split('/').pop() ?? '';
    expect(getInvoiceView(token)).toMatchObject({ code: inv.original?.code ?? inv.code });
    expect(shareInvoice(inv.id, 'emp-13').path).toBe(link.path);
    revokeInvoiceShare(inv.id, 'emp-13');
    expect(() => getInvoiceView(token)).toThrow('portal.revoked');
    expect(() => shareInvoice(invoices.find((i) => i.status === 'pendingApproval')!.id, 'emp-13')).toThrow(
      'finance.inv.shareIssued'
    );
  });
});

describe('FIN-03: billing BOQ lines', () => {
  it('counts what live invoices billed of a line', () => {
    const line = { boqItemId: 'b1', description: 'x', qty: 6, unitPrice: 1, amount: 6 };
    const project = { id: 'p', boqItems: [{ id: 'b1', qty: 10 }] };
    const inv = (status: 'sent' | 'rejected') => ({ projectId: 'p', status, lines: [line] });
    expect(boqLeft(project, [inv('sent'), inv('rejected')]).get('b1')).toBe(4);
  });

  it('never bills past the approved quantity', () => {
    const p = projects.find((x) => unbilledTerms(x).length > 0 && x.boqItems.length > 0)!;
    const item = p.boqItems[0];
    const bill = (qty: number) =>
      createInvoice({
        projectId: p.id,
        termIndex: unbilledTerms(p)[0],
        basis: 'items',
        lines: [{ boqItemId: item.id, description: 'x', qty, unitPrice: 1 }]
      });
    expect(() => bill(item.qty + 1)).toThrow('finance.inv.overBoq');
    const first = bill(item.qty);
    expect(() => bill(1)).toThrow('finance.inv.overBoq');
    first.status = 'rejected';
    bill(1).status = 'rejected';
  });
});

describe('FIN-11: an increase spread over the open installments', () => {
  it('adds no installment of its own', () => {
    const p = projects.find((x) => unbilledTerms(x).some((i) => x.paymentTerms[i].amount === undefined))!;
    const before = p.paymentTerms.length;
    const raise = (spread: boolean) => {
      const v = createVariation(
        { projectId: p.id, description: 'More blockwork', costImpact: 1000, timeImpactDays: 0, spread },
        'emp-12'
      );
      reviewVariation(p.id, v.id, 'gm', true, 'emp-2');
    };
    raise(true);
    expect(p.paymentTerms).toHaveLength(before);
    raise(false);
    expect(p.paymentTerms).toHaveLength(before + 1);
  });
});
