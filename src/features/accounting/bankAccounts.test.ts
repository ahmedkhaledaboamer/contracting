import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { accountingMock } from '../../mocks/accountingMock';
import { accounts, accountingSettings, journalEntries } from '../../data/accounting';
import { amcContracts, invoices, payments, pettyCash } from '../../data/finance';
import type { AmcContract, Invoice, Payment } from '../../types/backoffice';
import { addPetty, decidePetty, updatePetty, verifyPayment } from '../backoffice/engine';
import { createBankAccount, listBankAccounts, transferBetweenBanks, updateBankAccount } from './bankAccounts';
import { monthEnds } from './amcTerm';
import {
  accountByKey,
  bookItems,
  importStatement,
  matchLine,
  syncLedger,
  today,
  topUpPettyCash,
  trialBalance
} from './engine';

const ACCOUNTANT = 'emp-13';
const input = {
  nameEn: 'Second bank',
  nameAr: 'البنك الثاني',
  bankName: 'Mashreq',
  iban: 'AE12 0330 0000 1234 5678 901'
};
const balance = (id: string) =>
  Math.round(
    journalEntries
      .flatMap((e) => e.lines)
      .filter((l) => l.accountId === id)
      .reduce((s, l) => s + l.debit - l.credit, 0) * 100
  ) / 100;
const lines = (key: string) => journalEntries.find((e) => e.sourceKey === key)?.lines ?? [];
let second = '';

beforeAll(() => {
  seedCaseStudy();
  syncLedger();
  second = createBankAccount(input, ACCOUNTANT).id;
});

describe('company bank accounts (ACC-04)', () => {
  it('asks for a valid IBAN used once, and only the accountant adds one', () => {
    expect(() => createBankAccount({ ...input, iban: '123' }, ACCOUNTANT)).toThrow('acct.bankAcc.iban');
    expect(() => createBankAccount(input, ACCOUNTANT)).toThrow('acct.bankAcc.ibanTaken');
    expect(() => accountingMock.createBankAccount(input, { actorId: 'emp-2' })).toThrow('acct.err.forbidden');
    expect(listBankAccounts().map((a) => a.main)).toEqual([true, false]);
  });

  it('moves money between accounts, never as income', () => {
    const revenue = () => accounts.filter((a) => a.type === 'revenue').reduce((s, a) => s + balance(a.id), 0);
    const before = revenue();
    const move = { fromId: accountByKey('bank').id, toId: second, amount: 500, date: today(), reference: '' };
    expect(() => transferBetweenBanks({ ...move, toId: move.fromId }, ACCOUNTANT)).toThrow('acct.bankAcc.same');
    expect(transferBetweenBanks(move, ACCOUNTANT).code).toMatch(/^BTR-/);
    expect(balance(second)).toBe(500);
    expect(revenue()).toBe(before);
    expect(trialBalance().difference).toBe(0);
  });

  it('posts a receipt and a top-up to the chosen account, and matches only its own statement', () => {
    const pay: Payment = {
      id: 'pay-bank-test',
      code: 'PAY-BT',
      direction: 'in',
      amount: 700,
      currency: 'AED',
      method: 'bank',
      reference: 'BT-700',
      date: today(),
      by: 'x',
      status: 'pending',
      channel: 'gateway'
    };
    payments.push(pay);
    expect(() => verifyPayment(pay.id, ACCOUNTANT, undefined, 0, 'acc-nope')).toThrow('acct.bankAcc.invalid');
    verifyPayment(pay.id, ACCOUNTANT, undefined, 0, second);
    topUpPettyCash({ amount: 100, date: today(), from: 'bank', bankAccountId: second, reference: '' }, ACCOUNTANT);
    syncLedger();
    expect(balance(second)).toBe(1100);
    const statement = importStatement(
      { fileName: 's.csv', accountId: second, lines: [{ date: today(), description: '', reference: '', amount: 700 }] },
      ACCOUNTANT
    );
    const [own] = bookItems().filter((b) => b.accountId === second && b.amount === 700);
    const other = bookItems().find((b) => b.accountId !== second)!;
    const line = statement.lines[0].id;
    expect(() => matchLine(statement.id, line, other.entryId, other.lineId, ACCOUNTANT)).toThrow(
      'acct.err.bookItemTaken'
    );
    matchLine(statement.id, line, own.entryId, own.lineId, ACCOUNTANT);
  });

  it('closes only an empty account, never the main one', () => {
    expect(() => updateBankAccount(second, { ...input, active: false }, ACCOUNTANT)).toThrow('acct.bankAcc.hasBalance');
    expect(() =>
      updateBankAccount(
        accountByKey('bank').id,
        { ...input, iban: 'AE070331234567890123456', active: false },
        ACCOUNTANT
      )
    ).toThrow('acct.bankAcc.mainActive');
    transferBetweenBanks(
      { fromId: second, toId: accountByKey('bank').id, amount: 1100, date: today(), reference: '' },
      ACCOUNTANT
    );
    expect(updateBankAccount(second, { ...input, active: false }, ACCOUNTANT).active).toBe(false);
  });
});

describe('VAT on petty cash (ACC-06)', () => {
  const claim = {
    employeeId: 'emp-5',
    category: { en: 'Tools', ar: 'عدد' },
    description: { en: 'Drill bits', ar: 'ريش' },
    amount: 210,
    receipt: { no: 'R-1', trn: '100000000000003', supplier: 'Ace' }
  };
  it('recovers the VAT of a tax receipt once, and none on entertainment', () => {
    const row = addPetty(claim, 'emp-5');
    expect(row.vat).toBe(10);
    expect(() => addPetty({ ...claim, receipt: { ...claim.receipt, no: 'r-1' } })).toThrow('finance.petty.receiptUsed');
    expect(() => addPetty({ ...claim, category: { en: 'Hospitality', ar: 'ضيافة' } })).toThrow(
      'finance.petty.vatBlocked'
    );
    decidePetty(row.id, true, ACCOUNTANT);
    syncLedger();
    const posted = lines(`petty:${row.id}`);
    expect(posted.map((l) => [l.debit, l.credit])).toEqual([
      [200, 0],
      [10, 0],
      [0, 210]
    ]);
    expect(posted[1]).toMatchObject({ accountId: accountByKey('vatInput').id, taxBase: 200 });
  });

  it('drops the VAT when a correction takes the receipt off', () => {
    const row = addPetty({ ...claim, receipt: { ...claim.receipt, no: 'R-2' } });
    expect(updatePetty(row.id, { ...claim, receipt: undefined }).vat).toBeUndefined();
    pettyCash.splice(pettyCash.indexOf(row), 1);
  });
});

describe('maintenance contract revenue (ACC-03)', () => {
  const monthsFrom = (n: number) => {
    const d = new Date(`${today().slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.toISOString().slice(0, 10);
  };
  const add = (id: string) => {
    const start = monthsFrom(-2);
    const end = new Date(new Date(monthsFrom(10)).getTime() - 86_400_000).toISOString().slice(0, 10);
    const inv = {
      id: `inv-${id}`,
      code: `INV-${id}`,
      amcId: id,
      clientId: 'cl-x',
      kind: 'amc',
      label: { en: '', ar: '' },
      currency: 'AED',
      net: 12000,
      vatRate: 5,
      vat: 600,
      total: 12600,
      paid: 0,
      status: 'sent',
      issueDate: start,
      dueDate: end
    } as Invoice;
    const amc = {
      id,
      code: id,
      clientId: 'cl-x',
      terms: [{ no: 1, startDate: start, endDate: end, invoiceId: inv.id }]
    };
    invoices.push(inv);
    amcContracts.push(amc as unknown as AmcContract);
    return { inv, amc: amc as unknown as AmcContract };
  };
  const recognized = (id: string) =>
    journalEntries
      .filter((e) => e.source === 'revenue' && e.sourceId === id)
      .flatMap((e) => e.lines)
      .filter((l) => l.accountId === accountByKey('revenueService').id)
      .reduce((s, l) => s + l.credit - l.debit, 0);

  it('counts the months of a term from its first day', () => {
    expect(monthEnds('2026-01-31', '2026-04-10')).toEqual(['2026-02-27', '2026-03-30', '2026-04-10']);
    expect(monthEnds('2026-01-01', '2026-12-31')).toHaveLength(12);
  });

  it('is spread evenly, and ends with a contract cancelled early', () => {
    const { inv, amc } = add('amc-term');
    syncLedger();
    syncLedger();
    expect(lines(`invoice:${inv.id}`).some((l) => l.accountId === accountByKey('deferredRevenue').id)).toBe(true);
    expect(recognized(inv.id)).toBe(2000);
    amc.terms[0].endDate = today();
    syncLedger();
    expect(recognized(inv.id)).toBe(12000);
    expect(trialBalance().difference).toBe(0);
  });

  it('is booked at once when Finance chooses so', () => {
    expect(accountingSettings.amcPolicy).toBe('term');
    accountingMock.updateSettings({ amcPolicy: 'billing' }, { actorId: ACCOUNTANT });
    const { inv } = add('amc-billing');
    syncLedger();
    expect(lines(`invoice:${inv.id}`).some((l) => l.accountId === accountByKey('revenueService').id)).toBe(true);
    expect(recognized(inv.id)).toBe(0);
    accountingMock.updateSettings({ amcPolicy: 'term' }, { actorId: ACCOUNTANT });
  });
});
