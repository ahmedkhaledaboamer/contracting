import { afterEach, describe, expect, it } from 'vitest';
import type { Invoice, Payment } from '../../types/backoffice';
import type { Client } from '../../types/domain';
import { defaultFinance } from '../../config/settingsDefaults';
import { clients } from '../../data/clients';
import { invoices } from '../../data/finance';
import { financeSettings } from '../../data/settings';
import { journalEntries } from '../../data/accounting';
import { accountByKey, syncLedger, trialBalance } from '../accounting/engine';
import {
  approveBoq,
  approveQuotation,
  captureLead,
  completeSurvey,
  convertLead,
  generateQuotation,
  reviewPaymentSchedule,
  submitBoq,
  submitQuotation
} from '../handoff/engine';
import { openBalance } from '../../utils/finance';
import { businessDay } from '../../utils/periods';
import {
  addPaymentPromise,
  calculateProvision,
  creditProvisions,
  creditStatus,
  overrideCreditHold,
  postProvision,
  promiseStatuses,
  reverseProvision,
  setCreditHold,
  setCreditTerms
} from './creditControl';

const DAY = 86_400_000;
const today = businessDay(Date.now());
const daysFrom = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const off = structuredClone(defaultFinance.creditControl);

const invoice = (over: Partial<Invoice>): Invoice =>
  ({
    id: `inv-t-${Math.random()}`,
    code: 'INV-T',
    clientId: 'cl-t',
    kind: 'progress',
    label: { en: 'x', ar: 'x' },
    currency: 'AED',
    net: 1000,
    vatRate: 5,
    vat: 50,
    total: 1050,
    paid: 0,
    status: 'sent',
    issueDate: daysFrom(-60),
    dueDate: daysFrom(-40),
    ...over
  }) as Invoice;

const client = (over: Partial<Client> = {}) => ({ id: 'cl-t', code: 'CUS-T', ...over }) as Client;

afterEach(() => {
  financeSettings.creditControl = structuredClone(off);
});

describe('ACC-07: credit position and automatic hold', () => {
  const owed = [invoice({ paid: 50 }), invoice({ dueDate: daysFrom(5) }), invoice({ status: 'void' })];

  it('adds up what is owed and the oldest overdue days; nothing holds while the settings are off', () => {
    const s = creditStatus(client(), owed, off, today);
    expect(s).toMatchObject({ exposure: 2050, maxOverdueDays: 40, onHold: false, reasons: [], available: null });
  });

  it('holds after too many days overdue or over the limit, when the settings say so', () => {
    expect(creditStatus(client(), owed, { ...off, holdOverdueDays: 30 }, today).reasons).toEqual(['overdue']);
    expect(creditStatus(client(), owed, { ...off, holdOverdueDays: 45 }, today).onHold).toBe(false);
    const limited = client({ creditLimit: 2000 });
    expect(creditStatus(limited, owed, { ...off, holdOverLimit: true }, today)).toMatchObject({
      reasons: ['overLimit'],
      available: -50
    });
    expect(creditStatus(limited, owed, off, today).onHold).toBe(false);
    expect(creditStatus(client({ creditHold: { reason: 'x', by: 'e', at: '' } }), owed, off, today).reasons).toEqual([
      'manual'
    ]);
  });
});

describe('ACC-07: credit hold stops a new contract unless the GM overrides it', () => {
  it('blocks the GM approval of a quotation, then lets one contract through on an override', () => {
    const { lead } = captureLead({
      name: 'Credit hold client',
      contact: 'Contact',
      phone: '+971 50 000 7711',
      email: 'credit-hold@example.com',
      cityId: 'dubai',
      campaignId: 'MKT-002',
      systems: ['masonry'],
      projectType: 'fitout',
      value: 20_000,
      ownerId: 'emp-4'
    });
    const { survey } = convertLead(lead.id);
    const boq = completeSurvey(survey.id).boq;
    submitBoq(boq.code);
    approveBoq(boq.code, 'emp-11');
    const q = generateQuotation(boq.code);
    submitQuotation(q.id, 'emp-4');
    reviewPaymentSchedule(q.id, 'emp-13', true);

    expect(() => setCreditTerms(q.clientId, -1, null, 'emp-13')).toThrow('finance.credit.badLimit');
    expect(setCreditTerms(q.clientId, 50_000, 15, 'emp-13')).toMatchObject({
      creditLimit: 50_000,
      paymentTermsDays: 15
    });
    expect(() => overrideCreditHold(q.clientId, 'Valued customer', 'emp-2')).toThrow('finance.credit.notOnHold');
    expect(() => setCreditHold(q.clientId, true, '', 'emp-13')).toThrow('finForms.err.reason');
    expect(setCreditHold(q.clientId, true, 'Cheque bounced twice', 'emp-13').reasons).toEqual(['manual']);

    expect(() => approveQuotation(q.id, 'emp-2')).toThrow('finance.credit.onHold');
    expect(q.status).toBe('pendingApproval');

    overrideCreditHold(q.clientId, 'Paid in advance this time', 'emp-2');
    expect(approveQuotation(q.id, 'emp-2').contract.clientId).toBe(q.clientId);
    const after = creditStatus(
      clients.find((c) => c.id === q.clientId)!,
      invoices
    );
    expect([after.onHold, after.override]).toEqual([true, null]);

    expect(setCreditHold(q.clientId, false, 'Settled the account', 'emp-13').onHold).toBe(false);
    expect(() => setCreditHold(q.clientId, false, 'Again', 'emp-13')).toThrow('finance.credit.notHeld');
  });
});

describe('ACC-07: payment promises', () => {
  const at = new Date(Date.now() - 3 * DAY).toISOString();
  const promised = (date: string, amount: number) => ({ id: 'pp', date, amount, by: 'emp-13', at });
  const paid = (amount: number, daysAgo: number, status: Payment['status'] = 'verified') =>
    ({ invoiceId: 'inv-p', amount, status, date: daysFrom(-daysAgo) }) as Payment;

  it('is kept once receipts from the promise to its date reach it, broken after its date, open before', () => {
    const inv = { id: 'inv-p', promises: [promised(today, 500)] };
    expect(promiseStatuses(inv, [paid(300, 1), paid(200, 0)], today)[0]).toMatchObject({
      status: 'kept',
      received: 500
    });
    // Money before the promise, or not verified, does not count.
    expect(promiseStatuses(inv, [paid(500, 10), paid(500, 0, 'pending')], today)[0].status).toBe('open');
    const tomorrow = businessDay(Date.now() + DAY);
    expect(promiseStatuses(inv, [paid(100, 0)], tomorrow)[0]).toMatchObject({ status: 'broken', received: 100 });
  });

  it('is recorded on an overdue invoice only, from today, up to what is open', () => {
    const inv = invoices.find((i) => ['sent', 'partial', 'overdue'].includes(i.status) && openBalance(i) > 100)!;
    const due = inv.dueDate;
    inv.dueDate = daysFrom(-10);
    expect(() => addPaymentPromise(inv.id, { date: businessDay(Date.now() - 3 * DAY), amount: 10 }, 'emp-13')).toThrow(
      'finance.promise.pastDate'
    );
    expect(() => addPaymentPromise(inv.id, { date: today, amount: openBalance(inv) + 1 }, 'emp-13')).toThrow(
      'finance.pay.overBalance'
    );
    const before = inv.promises?.length ?? 0;
    addPaymentPromise(inv.id, { date: today, amount: 100, note: 'On the phone' }, 'emp-13');
    expect(inv.promises).toHaveLength(before + 1);
    inv.dueDate = daysFrom(5);
    expect(() => addPaymentPromise(inv.id, { date: today, amount: 10 }, 'emp-13')).toThrow(
      'finance.promise.notOverdue'
    );
    inv.dueDate = due;
  });
});

describe('ACC-07: doubtful-debt provision', () => {
  it('provides the open balance of each age bucket at its rate', () => {
    const all = [
      invoice({ dueDate: daysFrom(-45) }),
      invoice({ dueDate: daysFrom(-100), paid: 50 }),
      invoice({ dueDate: daysFrom(5) })
    ];
    const calc = calculateProvision(all, { cur: 0, b0: 0, b1: 50, b2: 0, b3: 100 }, today);
    expect(calc.buckets.find((b) => b.bucket === 'b1')).toMatchObject({ balance: 1050, percent: 50, amount: 525 });
    expect(calc.total).toBe(1525);
    expect(calculateProvision(all, off.eclRates, today).total).toBe(0);
  });

  it('posts to the allowance, replaces the last one and reverses on request; the books stay balanced', () => {
    const balance = (key: 'doubtfulDebts' | 'doubtfulAllowance') => {
      syncLedger();
      const id = accountByKey(key).id;
      return journalEntries
        .filter((e) => e.status === 'posted')
        .flatMap((e) => e.lines)
        .filter((l) => l.accountId === id)
        .reduce((s, l) => s + l.debit - l.credit, 0);
    };
    expect(() => postProvision('emp-13')).toThrow('finance.ecl.nothing');
    financeSettings.creditControl = { ...off, eclRates: { cur: 10, b0: 10, b1: 10, b2: 10, b3: 10 } };
    const first = postProvision('emp-13');
    expect(Math.round(balance('doubtfulAllowance') * 100) / 100).toBe(-first.amount);
    const second = postProvision('emp-13');
    expect(first.status).toBe('reversed');
    expect(Math.round(balance('doubtfulAllowance') * 100) / 100).toBe(-second.amount);
    expect(() => reverseProvision(second.id, '', 'emp-13')).toThrow('finForms.err.reason');
    reverseProvision(second.id, 'Customer paid', 'emp-13');
    expect(() => reverseProvision(second.id, 'Again', 'emp-13')).toThrow('finance.ecl.notPosted');
    expect(Math.round(balance('doubtfulAllowance') * 100) / 100).toBe(0);
    expect(Math.round(balance('doubtfulDebts') * 100) / 100).toBe(0);
    expect(creditProvisions.every((p) => p.status === 'reversed')).toBe(true);
    const tb = trialBalance();
    expect(Math.round((tb.totalDebit - tb.totalCredit) * 100)).toBe(0);
  });
});
