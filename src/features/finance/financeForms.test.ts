import { beforeAll, describe, expect, it } from 'vitest';
import { journalEntries } from '../../data/accounting';
import { projects } from '../../data/projects';
import {
  addPetty,
  createBill,
  createInvoice,
  decideCreditNote,
  decideInvoice,
  issueCreditNote,
  recordPayment,
  voidInvoice,
  setRetention,
  releaseRetention,
  raiseDispute,
  resolveDispute,
  requestWriteOff,
  decideWriteOff,
  updateBill,
  updateInvoice,
  updatePetty
} from '../backoffice/engine';
import { accountByKey, syncLedger, vatReturn } from '../accounting/engine';
import { collectionFigures } from '../dashboard/calculations';
import { collectableBalance, isDisputed, openBalance, retentionHeld } from '../../utils/finance';

const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';

const entriesFor = (prefix: string) => journalEntries.filter((e) => e.sourceKey?.startsWith(prefix));
const sumOn = (key: Parameters<typeof accountByKey>[0], entries: typeof journalEntries) => {
  const id = accountByKey(key).id;
  return entries
    .flatMap((e) => e.lines)
    .filter((l) => l.accountId === id)
    .reduce((s, l) => s + l.debit - l.credit, 0);
};

beforeAll(() => {
  syncLedger();
});

/** The payment-term index an invoice was raised for. */
function termOf(inv: { projectId?: string; kind: string; label: { en: string } }) {
  const p = projects.find((x) => x.id === inv.projectId)!;
  return p.paymentTerms.findIndex((t) => t.label.en === inv.label.en);
}

/** A project with a milestone not invoiced yet. */
function freshInvoice() {
  for (const p of projects) {
    for (let i = 0; i < p.paymentTerms.length; i += 1) {
      try {
        return createInvoice({ projectId: p.id, termIndex: i });
      } catch {
        /* try the next one */
      }
    }
  }
  throw new Error('no billable milestone');
}

describe('draft invoice edit', () => {
  it('recalculates VAT when the treatment changes, and refuses once approved', () => {
    const inv = freshInvoice();
    const day = inv.issueDate.slice(0, 10);
    updateInvoice({ id: inv.id, dueDate: day, vatTreatment: 'zeroRated' });
    expect(inv.vat).toBe(0);
    expect(inv.total).toBe(inv.net);
    expect(() => updateInvoice({ id: inv.id, dueDate: '2000-01-01', vatTreatment: 'standard' })).toThrow(
      'finance.inv.dueBeforeIssue'
    );
    decideInvoice(inv.id, true);
    expect(() => updateInvoice({ id: inv.id, dueDate: day, vatTreatment: 'standard' })).toThrow('finance.inv.notDraft');
  });
});

describe('credit notes', () => {
  it('waits for approval by someone other than its maker, then lowers the balance and posts a reversal', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    syncLedger();
    const before = inv.total;
    const vatBefore = vatReturn('2000-01-01', '2100-12-31').outputVat;
    expect(() => issueCreditNote({ id: inv.id, amount: before + 1, reason: 'x' }, ACCOUNTANT)).toThrow(
      'finance.cn.tooMuch'
    );
    expect(() => issueCreditNote({ id: inv.id, amount: 105, reason: ' ' }, ACCOUNTANT)).toThrow(
      'finance.cn.reasonRequired'
    );
    issueCreditNote({ id: inv.id, amount: 105, reason: 'Snag discount' }, ACCOUNTANT);
    const note = inv.creditNotes![0];
    // FIN-06: raised, it changes nothing yet, and it holds its amount against a second note or a receipt.
    expect(note.status).toBe('pendingApproval');
    expect(inv.total).toBeCloseTo(before, 2);
    syncLedger();
    expect(entriesFor(`creditNote:${note.id}`)).toHaveLength(0);
    expect(() => issueCreditNote({ id: inv.id, amount: before - 100, reason: 'Second' }, ACCOUNTANT)).toThrow(
      'finance.cn.tooMuch'
    );
    expect(() => decideCreditNote({ id: inv.id, noteId: note.id, approve: true }, ACCOUNTANT)).toThrow(
      'finance.blocked.ownRequest'
    );
    decideCreditNote({ id: inv.id, noteId: note.id, approve: true }, GM);
    expect([note.status, note.decidedBy]).toEqual(['approved', GM]);
    expect(inv.total).toBeCloseTo(before - 105, 2);
    expect(() => decideCreditNote({ id: inv.id, noteId: note.id, approve: false }, GM)).toThrow(
      'finance.cn.notPending'
    );
    syncLedger();
    // The invoice still posts its issued amount; the credit note reverses 100 net and 5 VAT.
    expect(sumOn('receivables', entriesFor(`invoice:${inv.id}`))).toBeCloseTo(before, 2);
    expect(sumOn('receivables', entriesFor(`creditNote:${note.id}`))).toBeCloseTo(-105, 2);
    expect(vatReturn('2000-01-01', '2100-12-31').outputVat).toBeCloseTo(vatBefore - 5, 2);
  });

  it('a rejected credit note changes nothing', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    const before = inv.total;
    issueCreditNote({ id: inv.id, amount: 210, reason: 'Goodwill' }, ACCOUNTANT);
    const note = inv.creditNotes![0];
    decideCreditNote({ id: inv.id, noteId: note.id, approve: false }, GM);
    syncLedger();
    expect([note.status, inv.total]).toEqual(['rejected', before]);
    expect(entriesFor(`creditNote:${note.id}`)).toHaveLength(0);
  });
});

describe('void invoice', () => {
  it('reverses the posting, drops out of revenue and receivables, and frees the milestone', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    syncLedger();
    expect(() => voidInvoice(inv.id, 'x', ACCOUNTANT)).toThrow('finForms.err.reason');
    voidInvoice(inv.id, 'Raised on the wrong client', ACCOUNTANT);
    expect(inv.status).toBe('void');
    expect(inv.voided?.reason).toBe('Raised on the wrong client');
    syncLedger();
    // The original posting stays and a reversal nets it to zero.
    expect(entriesFor(`invoice:${inv.id}`).length).toBeGreaterThan(0);
    const reversal = journalEntries.filter((e) => e.sourceId === inv.id && e.source === 'reversal');
    expect(reversal).toHaveLength(1);
    const net = [...entriesFor(`invoice:${inv.id}`), ...reversal];
    expect(sumOn('receivables', net)).toBeCloseTo(0, 2);
    expect(() => voidInvoice(inv.id, 'Again please', ACCOUNTANT)).toThrow('finance.void.isVoid');
    expect(() =>
      recordPayment({ invoiceId: inv.id, amount: 1, method: 'bank', reference: 'V1', by: ACCOUNTANT })
    ).toThrow('finance.void.isVoid');
    // The milestone can be invoiced again.
    expect(() => createInvoice({ projectId: inv.projectId!, termIndex: termOf(inv) })).not.toThrow();
  });

  it('is refused once a receipt came in, or while a credit note waits', () => {
    const paid = freshInvoice();
    decideInvoice(paid.id, true);
    recordPayment({ invoiceId: paid.id, amount: 100, method: 'bank', reference: 'V2', by: ACCOUNTANT });
    expect(() => voidInvoice(paid.id, 'Wrong client', ACCOUNTANT)).toThrow('finance.void.hasReceipts');
    const credited = freshInvoice();
    decideInvoice(credited.id, true);
    issueCreditNote({ id: credited.id, amount: 50, reason: 'Discount' }, ACCOUNTANT);
    expect(() => voidInvoice(credited.id, 'Wrong client', ACCOUNTANT)).toThrow('finance.void.pendingCredit');
  });
});

describe('supplier bill correction', () => {
  it('reverses the earlier posting and posts the corrected bill', () => {
    const input = {
      supplierId: 'sup-1',
      projectId: '',
      reference: 'SUP-TEST-1',
      amount: 1050,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDays: 30,
      vatTreatment: 'standard' as const
    };
    const bill = createBill(input);
    syncLedger();
    updateBill(bill.id, { ...input, amount: 2100 });
    syncLedger();
    const all = entriesFor(`bill:${bill.id}`);
    expect(all).toHaveLength(2);
    const reversal = journalEntries.find((e) => e.reversalOf === all.find((x) => !x.sourceKey?.includes(':r'))?.id);
    expect(reversal).toBeDefined();
    expect(sumOn('payables', [...all, reversal!])).toBeCloseTo(-2100, 2);
  });
});

describe('petty cash correction', () => {
  it('changes a pending claim only', () => {
    const row = addPetty({
      employeeId: 'emp-13',
      amount: 50,
      category: { en: 'Transport', ar: 'نقل' },
      description: { en: 'Taxi', ar: 'تاكسي' }
    });
    updatePetty(row.id, { ...row, amount: 75 });
    expect(row.amount).toBe(75);
    row.status = 'approved';
    expect(() => updatePetty(row.id, { ...row, amount: 80 })).toThrow('finance.petty.notPending');
  });
});

describe('retention and disputes (DASH-07)', () => {
  it('holds retention back from what is due until it is released', () => {
    const inv = freshInvoice();
    expect(() => setRetention({ id: inv.id, percent: 10, releaseDate: '2030-01-01' }, ACCOUNTANT)).toThrow(
      'finance.cn.notIssued'
    );
    decideInvoice(inv.id, true);
    expect(() => setRetention({ id: inv.id, percent: 25, releaseDate: '2030-01-01' }, ACCOUNTANT)).toThrow(
      'finance.ret.percentRange'
    );
    expect(() => setRetention({ id: inv.id, percent: 10, releaseDate: '2000-01-01' }, ACCOUNTANT)).toThrow(
      'finance.ret.releaseDateInvalid'
    );
    setRetention({ id: inv.id, percent: 10, releaseDate: '2030-01-01' }, ACCOUNTANT);
    const held = Math.round(inv.total * 10) / 100;
    expect(inv.retention).toMatchObject({ percent: 10, amount: held, setBy: ACCOUNTANT });
    expect(retentionHeld(inv)).toBe(held);
    expect(collectableBalance(inv)).toBeCloseTo(inv.total - held, 2);

    // Past due, the part owed now is overdue; the retention is not.
    const past = { ...inv, dueDate: '2020-01-01T00:00:00.000Z' };
    const c = collectionFigures([past], () => 'emp-5', Date.now());
    expect(c.overdue).toBeCloseTo(inv.total - held, 2);
    expect(c.retention).toBeCloseTo(held, 2);
    expect(c.due + c.overdue + c.retention).toBeCloseTo(inv.total - inv.paid, 2);
    // Paid down to the retention only: nothing is overdue.
    const onlyRetention = { ...past, paid: inv.total - held };
    expect(collectionFigures([onlyRetention], () => undefined, Date.now()).overdue).toBe(0);

    releaseRetention(inv.id, ACCOUNTANT);
    expect(inv.retention?.releasedBy).toBe(ACCOUNTANT);
    expect(retentionHeld(inv)).toBe(0);
    expect(() => releaseRetention(inv.id, ACCOUNTANT)).toThrow('finance.ret.released');
    expect(() => setRetention({ id: inv.id, percent: 5, releaseDate: '2030-01-01' }, ACCOUNTANT)).toThrow(
      'finance.ret.released'
    );
  });

  it('shows disputed invoices apart until the dispute is settled', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    expect(() => raiseDispute({ id: inv.id, reason: 'x' }, ACCOUNTANT)).toThrow('finForms.err.reason');
    raiseDispute({ id: inv.id, reason: 'Client says the windows were not installed' }, ACCOUNTANT);
    expect(isDisputed(inv)).toBe(true);
    expect(() => raiseDispute({ id: inv.id, reason: 'Again' }, ACCOUNTANT)).toThrow('finance.dispute.open');
    const c = collectionFigures([inv], () => undefined, Date.now());
    expect(c.disputedCount).toBe(1);
    expect(c.disputed).toBeCloseTo(inv.total - inv.paid, 2);
    // Still receivable: counted in due or overdue as well.
    expect(c.due + c.overdue).toBeCloseTo(inv.total - inv.paid, 2);

    expect(() => resolveDispute({ id: inv.id, resolution: '' }, GM)).toThrow('finance.dispute.resolutionRequired');
    resolveDispute({ id: inv.id, resolution: 'Installed; client confirmed on site' }, GM);
    expect(isDisputed(inv)).toBe(false);
    expect(inv.dispute).toMatchObject({ resolvedBy: GM });
    expect(() => resolveDispute({ id: inv.id, resolution: 'Again' }, GM)).toThrow('finance.dispute.none');
    expect(collectionFigures([inv], () => undefined, Date.now()).disputedCount).toBe(0);
  });
});

describe('write-off (FIN-06)', () => {
  it('waits for another person, then settles the balance to bad debts and keeps the sale', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    recordPayment({ invoiceId: inv.id, amount: 100, method: 'bank', reference: 'WO1', by: ACCOUNTANT });
    expect(() => requestWriteOff({ id: inv.id, reason: 'Client went bankrupt' }, ACCOUNTANT)).toThrow(
      'finance.wo.receiptWaiting'
    );
  });

  it('is decided by someone other than the requester and posts Dr bad debts / Cr receivables', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    syncLedger();
    const net = inv.net;
    const balance = openBalance(inv);
    expect(() => requestWriteOff({ id: inv.id, reason: 'x' }, ACCOUNTANT)).toThrow('finForms.err.reason');
    requestWriteOff({ id: inv.id, reason: 'Client company liquidated' }, ACCOUNTANT);
    expect(inv.writeOff).toMatchObject({ status: 'pendingApproval', amount: balance, requestedBy: ACCOUNTANT });
    // Nothing changes while it waits.
    expect(openBalance(inv)).toBe(balance);
    expect(() => requestWriteOff({ id: inv.id, reason: 'Again please' }, ACCOUNTANT)).toThrow('finance.wo.pending');
    expect(() => decideWriteOff({ id: inv.id, approve: true }, ACCOUNTANT)).toThrow('finance.blocked.ownRequest');

    decideWriteOff({ id: inv.id, approve: true }, GM);
    expect(inv.status).toBe('writtenOff');
    expect(openBalance(inv)).toBe(0);
    // The sale stays: still issued revenue.
    expect(inv.net).toBe(net);
    syncLedger();
    const entries = entriesFor(`writeOff:${inv.id}`);
    expect(entries).toHaveLength(1);
    expect(sumOn('badDebts', entries)).toBeCloseTo(balance, 2);
    expect(sumOn('receivables', entries)).toBeCloseTo(-balance, 2);
    expect(() => voidInvoice(inv.id, 'Wrong client', ACCOUNTANT)).toThrow();
    expect(() => decideWriteOff({ id: inv.id, approve: false }, GM)).toThrow('finance.wo.notPending');
  });

  it('a rejected write-off changes nothing and can be asked again', () => {
    const inv = freshInvoice();
    decideInvoice(inv.id, true);
    requestWriteOff({ id: inv.id, reason: 'Client unreachable' }, ACCOUNTANT);
    decideWriteOff({ id: inv.id, approve: false }, GM);
    expect(inv.writeOff?.status).toBe('rejected');
    expect(inv.status).not.toBe('writtenOff');
    syncLedger();
    expect(entriesFor(`writeOff:${inv.id}`)).toHaveLength(0);
    expect(() => requestWriteOff({ id: inv.id, reason: 'Still unreachable' }, ACCOUNTANT)).not.toThrow();
  });
});
