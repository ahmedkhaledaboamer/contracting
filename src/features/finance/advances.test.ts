import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accounts, journalEntries } from '../../data/accounting';
import { cashAdvances, expenseClaims } from '../../data/finance';
import { roleMayCall } from '../../lib/accessPolicy';
import { needsRecentSignIn } from '../auth/reauth';
import { syncLedger } from '../accounting/engine';
import { createBankAccount } from '../accounting/bankAccounts';
import { addPetty } from '../backoffice/engine';
import {
  closeAdvance,
  decideAdvance,
  decideClaim,
  issueAdvance,
  listAdvances,
  listClaims,
  payClaim,
  requestAdvance,
  reviewSettlement,
  settleAdvance,
  submitClaim,
  todayDubai
} from './advances';
import { outstandingByEmployee } from './advanceViews';
import type { ExpenseLineInput } from '../../types/expenses';

const [GM, ACC, ENG, TECH] = ['emp-2', 'emp-13', 'emp-4', 'emp-25'];
const file = (body: string) => ({ name: 'r.pdf', url: `data:application/pdf;base64,${btoa(body)}` });
const today = () => todayDubai();
const plus = (days: number) =>
  new Date(Date.parse(`${today()}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
let n = 0;
const line = (over: Partial<ExpenseLineInput> = {}): ExpenseLineInput => ({
  category: { en: 'Tools', ar: 'عدد' },
  description: 'Drill bits',
  amount: 105,
  date: today(),
  receipt: { no: `R-${++n}`, supplier: 'Example Tools LLC' },
  ...over
});
const money = { date: today(), method: 'pettyCash' as const, reference: 'PC-REF' };

const balance = (key: string) => {
  syncLedger();
  const id = accounts.find((a) => a.systemKey === key)?.id;
  return (
    Math.round(
      journalEntries
        .filter((e) => e.status === 'posted')
        .flatMap((e) => e.lines)
        .filter((l) => l.accountId === id)
        .reduce((s, l) => s + l.debit - l.credit, 0) * 100
    ) / 100
  );
};

/** An advance for ENG, approved by the GM and issued by Accounts. */
const issued = (amount = 1000) => {
  const a = requestAdvance({ amount, purpose: 'Site purchases', dueDate: plus(7) }, ENG, 'salesEngineer');
  decideAdvance(a.id, true, GM);
  return issueAdvance(a.id, money, ACC);
};

beforeEach(() => {
  cashAdvances.length = 0;
  expenseClaims.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('ACC-06 cash advances', () => {
  it('asks for oneself only, unless Accounts or management', () => {
    expect(() =>
      requestAdvance({ employeeId: TECH, amount: 100, purpose: 'Fuel', dueDate: plus(1) }, ENG, 'salesEngineer')
    ).toThrow('finance.adv.err.ownOnly');
    expect(
      requestAdvance({ employeeId: TECH, amount: 100, purpose: 'Fuel', dueDate: plus(1) }, ACC, 'accountant').employeeId
    ).toBe(TECH);
    expect(() => requestAdvance({ amount: 100, purpose: 'Fuel', dueDate: plus(-1) }, ENG, 'salesEngineer')).toThrow(
      'finance.adv.err.dueDate'
    );
  });

  it('is never approved by the employee or whoever asked for it', () => {
    const a = requestAdvance({ employeeId: TECH, amount: 100, purpose: 'Fuel', dueDate: plus(1) }, ACC, 'accountant');
    expect(() => decideAdvance(a.id, true, TECH)).toThrow('finance.blocked.ownRequest');
    expect(() => decideAdvance(a.id, true, ACC)).toThrow('finance.blocked.ownRequest');
    decideAdvance(a.id, true, GM);
    expect(() => decideAdvance(a.id, true, GM)).toThrow('finance.blocked.alreadyDecided');
  });

  it('is issued by someone other than the employee, asker and approver, and posts to employee advances', () => {
    const a = requestAdvance({ amount: 500, purpose: 'Cables', dueDate: plus(3) }, ENG, 'salesEngineer');
    expect(() => issueAdvance(a.id, money, ACC)).toThrow('finance.adv.err.notApproved');
    decideAdvance(a.id, true, ACC);
    expect(() => issueAdvance(a.id, money, ACC)).toThrow('finance.expense.err.separation');
    const before = balance('employeeAdvances');
    const cash = balance('pettyCash');
    issueAdvance(a.id, money, GM);
    expect(balance('employeeAdvances')).toBe(before + 500);
    expect(balance('pettyCash')).toBe(cash - 500);
  });

  it('settles up to what is outstanding, posts the expenses and the cash returned, then closes', () => {
    const a = issued(1000);
    expect(() => settleAdvance(a.id, { lines: [line({ amount: 1001 })] }, ENG, 'salesEngineer')).toThrow(
      'finance.adv.err.overSettle'
    );
    expect(() => settleAdvance(a.id, { lines: [] }, TECH, 'technician')).toThrow('common.forbiddenAction');
    const before = balance('employeeAdvances');
    const vat = balance('vatInput');
    settleAdvance(
      a.id,
      {
        lines: [line({ amount: 630, receipt: { no: 'T-1', supplier: 'Example', trn: '100000000000003' } })],
        returned: 370,
        returnMethod: 'cash'
      },
      ENG,
      'salesEngineer'
    );
    expect(() => settleAdvance(a.id, { lines: [line()] }, ENG, 'salesEngineer')).toThrow(
      'finance.adv.err.settlementPending'
    );
    expect(() => reviewSettlement(a.id, 'set-1', true, ENG)).toThrow('finance.blocked.ownRequest');
    expect(() => reviewSettlement(a.id, 'set-1', false, ACC, '')).toThrow('finance.adv.err.note');
    const done = reviewSettlement(a.id, 'set-1', true, ACC);
    expect(done.status).toBe('settled');
    expect(done.outstanding).toBe(0);
    expect(balance('employeeAdvances')).toBe(before - 1000);
    expect(balance('vatInput')).toBe(vat + 30);
    expect(closeAdvance(a.id, ACC).status).toBe('closed');
  });

  it('is overdue after its date with money outstanding, and blocks a new request', () => {
    const a = issued(300);
    a.dueDate = plus(-2);
    const [row] = listAdvances(ACC, 'accountant');
    expect(row.overdue).toBe(true);
    expect(outstandingByEmployee([row])).toEqual([{ employeeId: ENG, outstanding: 300, overdue: 300 }]);
    expect(() => requestAdvance({ amount: 50, purpose: 'Fuel', dueDate: plus(1) }, ENG, 'salesEngineer')).toThrow(
      'finance.adv.err.overdue'
    );
  });

  it('shows staff their own only', () => {
    issued(100);
    expect(listAdvances(TECH, 'technician')).toHaveLength(0);
    expect(listAdvances(ENG, 'salesEngineer')).toHaveLength(1);
  });
});

describe('ACC-06 expense claims', () => {
  it('needs evidence for every line, and refuses a future receipt', () => {
    expect(() =>
      submitClaim({ purpose: 'Visit', lines: [line({ receipt: undefined })] }, ENG, 'salesEngineer')
    ).toThrow('finance.expense.err.evidence');
    expect(() => submitClaim({ purpose: 'Visit', lines: [line({ date: plus(2) })] }, ENG, 'salesEngineer')).toThrow(
      'finance.expense.err.lineDate'
    );
    const c = submitClaim(
      { purpose: 'Visit', lines: [line({ receipt: undefined, noReceiptReason: 'Parking machine' })] },
      ENG,
      'salesEngineer'
    );
    expect(c.lines[0].noReceiptReason).toBe('Parking machine');
  });

  it('is approved by someone else and reimbursed by a third person, posting the expense', () => {
    const c = submitClaim({ purpose: 'Visit', lines: [line({ amount: 210 })] }, ENG, 'salesEngineer');
    expect(() => decideClaim(c.id, true, ENG)).toThrow('finance.blocked.ownRequest');
    expect(() => payClaim(c.id, money, ACC)).toThrow('finance.claim.err.notApproved');
    decideClaim(c.id, true, ACC);
    expect(() => payClaim(c.id, money, ACC)).toThrow('finance.expense.err.separation');
    const tools = balance('tools');
    payClaim(c.id, money, GM);
    expect(balance('tools')).toBe(tools + 210);
    expect(listClaims(TECH, 'technician')).toHaveLength(0);
  });

  it('pays out by bank from the company bank account picked', () => {
    syncLedger();
    const second = createBankAccount(
      { nameEn: 'Second bank', nameAr: 'البنك الثاني', bankName: 'Example Bank', iban: 'AE12 0330 0000 1234 5678 901' },
      ACC
    ).id;
    const bank = { date: today(), method: 'bank' as const, reference: 'TRF-1' };
    const a = requestAdvance({ amount: 400, purpose: 'Site purchases', dueDate: plus(7) }, ENG, 'salesEngineer');
    decideAdvance(a.id, true, GM);
    expect(() => issueAdvance(a.id, { ...bank, bankAccountId: 'acc-nope' }, ACC)).toThrow('acct.bankAcc.invalid');
    expect(issueAdvance(a.id, { ...bank, bankAccountId: second }, ACC).issue?.bankAccountId).toBe(second);
    const c = submitClaim({ purpose: 'Visit', lines: [line({ amount: 105 })] }, ENG, 'salesEngineer');
    decideClaim(c.id, true, GM);
    payClaim(c.id, { ...bank, bankAccountId: second }, ACC);
    syncLedger();
    const credit = (key: string) =>
      (journalEntries.find((e) => e.sourceKey === key)?.lines ?? [])
        .filter((l) => l.accountId === second)
        .reduce((s, l) => s + l.credit, 0);
    expect(credit(`advance:${a.id}`)).toBe(400);
    expect(credit(`claim:${c.id}`)).toBe(105);
  });
});

describe('ACC-06 duplicate receipts', () => {
  it('blocks the same number, supplier, amount and date, or the same file, across claims and advances', () => {
    const r = { no: 'INV-77', supplier: 'Example  Store' };
    submitClaim({ purpose: 'Visit', lines: [line({ receipt: r, amount: 50 })] }, ENG, 'salesEngineer');
    expect(() =>
      submitClaim(
        { purpose: 'Again', lines: [line({ receipt: { no: 'inv-77', supplier: 'example store' }, amount: 50 })] },
        TECH,
        'technician'
      )
    ).toThrow('finance.receipt.duplicate');
    // Another amount is another receipt.
    submitClaim({ purpose: 'Other', lines: [line({ receipt: r, amount: 51 })] }, ENG, 'salesEngineer');
    const a = issued(500);
    settleAdvance(a.id, { lines: [line({ attachment: file('same-file') })] }, ENG, 'salesEngineer');
    expect(() =>
      submitClaim({ purpose: 'Twice', lines: [line({ attachment: file('same-file') })] }, ENG, 'salesEngineer')
    ).toThrow('finance.receipt.duplicate');
    // Twice in one submission.
    expect(() =>
      submitClaim(
        {
          purpose: 'Double',
          lines: [line({ receipt: { no: 'D', supplier: 'X' } }), line({ receipt: { no: 'D', supplier: 'X' } })]
        },
        ENG,
        'salesEngineer'
      )
    ).toThrow('finance.receipt.duplicate');
  });

  it('releases the receipts of a rejected claim', () => {
    const c = submitClaim(
      { purpose: 'Visit', lines: [line({ receipt: { no: 'REJ', supplier: 'S' } })] },
      ENG,
      'salesEngineer'
    );
    decideClaim(c.id, false, ACC);
    expect(() =>
      submitClaim({ purpose: 'Again', lines: [line({ receipt: { no: 'REJ', supplier: 'S' } })] }, ENG, 'salesEngineer')
    ).not.toThrow();
  });

  it('applies to petty cash too', () => {
    addPetty({
      employeeId: ENG,
      category: { en: 'Tools', ar: 'عدد' },
      description: { en: 'Tape', ar: 'شريط' },
      amount: 40,
      attachment: file('petty-file')
    });
    expect(() =>
      submitClaim({ purpose: 'Twice', lines: [line({ attachment: file('petty-file') })] }, ENG, 'salesEngineer')
    ).toThrow('finance.receipt.duplicate');
    submitClaim({ purpose: 'File', lines: [line({ attachment: file('claim-file') })] }, ENG, 'salesEngineer');
    expect(() =>
      addPetty({
        employeeId: ENG,
        category: { en: 'Tools', ar: 'عدد' },
        description: { en: 'Tape', ar: 'شريط' },
        amount: 40,
        attachment: file('claim-file')
      })
    ).toThrow('finance.receipt.duplicate');
  });
});

describe('ACC-06 access', () => {
  it('pays out only by Accounts, after a recent sign-in', () => {
    expect(roleMayCall('accountant', 'finance', 'issueAdvance', false)).toBe(true);
    expect(roleMayCall('gm', 'finance', 'payClaim', false)).toBe(false);
    expect(roleMayCall('technician', 'finance', 'requestAdvance', false)).toBe(true);
    expect(roleMayCall('technician', 'finance', 'decideAdvances', false)).toBe(false);
    expect(needsRecentSignIn('finance.issueAdvance')).toBe(true);
    expect(needsRecentSignIn('finance.payClaim')).toBe(true);
  });
});
