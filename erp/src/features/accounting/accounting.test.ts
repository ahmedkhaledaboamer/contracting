import { beforeAll, describe, expect, it } from 'vitest';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { accountingMock } from '../../mocks/accountingMock';
import { financeMock } from '../../mocks/backofficeMock';
import { accountingPeriods, accountingSettings, accounts, journalEntries } from '../../data/accounting';
import { invoices, payments } from '../../data/finance';
import { projects } from '../../data/projects';
import { contracts } from '../../data/chain';
import {
  accountByKey,
  autoMatch,
  balanceSheet,
  bookItems,
  closePeriod,
  createAccount,
  createEntry,
  deleteAccount,
  deleteEntry,
  finalizeStatement,
  importStatement,
  ledger,
  postBankItem,
  postEntry,
  projectProfitability,
  reconciliation,
  reverseEntry,
  setAccountActive,
  setAccountCorporateTax,
  corporateTax,
  syncLedger,
  today,
  trialBalance,
  unmatchLine,
  updateEntry,
  vatReturn
} from './engine';
import { parseCsv, mapStatementRows } from './csv';

const ACCOUNTANT = 'emp-13';
const bank = () => accountByKey('bank').id;
const rent = () => accounts.find((a) => a.code === '6200')!.id;
const draft = (lines: { accountId: string; debit: number; credit: number }[], date = today()) =>
  createEntry({ date, reference: 'TEST', memo: 'Test entry', lines }, ACCOUNTANT);

beforeAll(() => {
  seedCaseStudy();
  syncLedger();
});

describe('journal entry rules', () => {
  it('posts only balanced entries with at least two valid lines', () => {
    const unbalanced = draft([
      { accountId: rent(), debit: 100, credit: 0 },
      { accountId: bank(), debit: 0, credit: 90 }
    ]);
    expect(() => postEntry(unbalanced.id, ACCOUNTANT)).toThrow('acct.err.unbalanced');
    const single = draft([
      { accountId: rent(), debit: 100, credit: 0 },
      { accountId: bank(), debit: 0, credit: 100 }
    ]);
    single.lines.pop();
    expect(() => postEntry(single.id, ACCOUNTANT)).toThrow('acct.err.minLines');
    expect(() =>
      draft([
        { accountId: rent(), debit: 10, credit: 10 },
        { accountId: bank(), debit: 0, credit: 0 }
      ])
    ).toThrow('acct.err.bothSides');
    const header = accounts.find((a) => a.code === '6000')!;
    expect(() =>
      draft([
        { accountId: header.id, debit: 10, credit: 0 },
        { accountId: bank(), debit: 0, credit: 10 }
      ])
    ).toThrow('acct.err.headerAccount');
    const ok = draft([
      { accountId: rent(), debit: 100, credit: 0 },
      { accountId: bank(), debit: 0, credit: 100 }
    ]);
    expect(postEntry(ok.id, ACCOUNTANT).status).toBe('posted');
  });

  it('never edits or deletes a posted entry', () => {
    const entry = draft([
      { accountId: rent(), debit: 50, credit: 0 },
      { accountId: bank(), debit: 0, credit: 50 }
    ]);
    updateEntry(
      entry.id,
      { date: today(), reference: 'EDIT', memo: 'Edited while draft', lines: entry.lines },
      ACCOUNTANT
    );
    postEntry(entry.id, ACCOUNTANT);
    expect(() =>
      updateEntry(entry.id, { date: today(), reference: 'X', memo: 'X', lines: entry.lines }, ACCOUNTANT)
    ).toThrow('acct.err.postedLocked');
    expect(() => deleteEntry(entry.id, ACCOUNTANT)).toThrow('acct.err.postedLocked');
    expect(() => postEntry(entry.id, ACCOUNTANT)).toThrow('acct.err.postedLocked');
  });

  it('corrects a posted entry only by a linked reversal', () => {
    const entry = draft([
      { accountId: rent(), debit: 700, credit: 0 },
      { accountId: bank(), debit: 0, credit: 700 }
    ]);
    postEntry(entry.id, ACCOUNTANT);
    const before = ledger(rent()).closing;
    const reversal = reverseEntry(entry.id, ACCOUNTANT, today(), 'Wrong amount');
    expect(reversal).toMatchObject({ status: 'posted', reversalOf: entry.id, source: 'reversal' });
    expect(entry.reversedBy).toBe(reversal.id);
    expect(reversal.lines.map((l) => [l.debit, l.credit])).toEqual(entry.lines.map((l) => [l.credit, l.debit]));
    expect(ledger(rent()).closing).toBe(before - 700);
    expect(() => reverseEntry(entry.id, ACCOUNTANT)).toThrow('acct.err.alreadyReversed');
    expect(() => reverseEntry(reversal.id, ACCOUNTANT)).toThrow('acct.err.isReversal');
  });

  it('blocks posting into a closed period and dates automatic postings into the next open one', () => {
    const month = today().slice(0, 7);
    // From the business day's own month, never the UTC clock (which is a day behind Dubai after 20:00 UTC).
    const lastMonthDay = (() => {
      const [y, m] = month.split('-').map(Number);
      return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
    })();
    closePeriod(lastMonthDay.slice(0, 7), ACCOUNTANT);
    const late = draft(
      [
        { accountId: rent(), debit: 10, credit: 0 },
        { accountId: bank(), debit: 0, credit: 10 }
      ],
      lastMonthDay
    );
    expect(() => postEntry(late.id, ACCOUNTANT)).toThrow('acct.err.periodClosed');
    // A document dated in the closed month (a new invoice) posts on the first day of the open month.
    const inv = invoices.find((i) => i.status === 'pendingApproval')!;
    Object.assign(inv, { status: 'sent', issueDate: `${lastMonthDay}T10:00:00.000Z` });
    syncLedger();
    const posted = journalEntries.find((e) => e.sourceKey === `invoice:${inv.id}`)!;
    expect(posted.date.slice(0, 7)).toBe(month);
    expect(posted.movedFrom).toBe(lastMonthDay);
    deleteEntry(late.id, ACCOUNTANT);
    accountingPeriods.splice(
      accountingPeriods.findIndex((p) => p.id === lastMonthDay.slice(0, 7)),
      1
    );
  });
});

describe('automatic postings from the case study', () => {
  it('posts the first-installment invoice and the verified payment', () => {
    const contract = contracts.find((c) => c.code === 'CTR-001')!;
    const inv = invoices.find((i) => i.contractId === contract.id)!;
    expect(inv).toMatchObject({ currency: 'AED', net: 10_000, vat: 500, total: 10_500 });
    const invEntry = journalEntries.find((e) => e.sourceKey === `invoice:${inv.id}`)!;
    const line = (key: Parameters<typeof accountByKey>[0]) =>
      invEntry.lines.find((l) => l.accountId === accountByKey(key).id)!;
    expect(line('receivables').debit).toBe(10_500);
    expect(line('vatOutput')).toMatchObject({ credit: 500, taxBase: 10_000 });
    // Contract value is not revenue: billing goes to contract liabilities until revenue is recognised.
    expect(line('contractLiabilities').credit).toBe(10_000);

    const pay = payments.find((p) => p.invoiceId === inv.id && p.status === 'verified')!;
    const payEntry = journalEntries.find((e) => e.sourceKey === `receipt:${pay.id}`)!;
    expect(payEntry.lines.find((l) => l.accountId === bank())!.debit).toBe(10_500);
    // FIN-01: it came in on the proforma, so it was owed to the customer until the tax invoice took it.
    expect(payEntry.lines.find((l) => l.accountId === accountByKey('customerAdvances').id)!.credit).toBe(10_500);
    const applied = journalEntries.find((e) => e.sourceKey === `advanceApplied:${pay.id}`)!;
    expect(applied.lines.find((l) => l.accountId === accountByKey('receivables').id)!.credit).toBe(10_500);

    syncLedger();
    expect(journalEntries.filter((e) => e.sourceKey === `invoice:${inv.id}`)).toHaveLength(1);
  });

  it('reports the case-study profitability from the budget and the ledger', () => {
    const project = projects.find((p) => p.code === 'PRJ-2026-001')!;
    const result = projectProfitability(project.id);
    expect(result).toMatchObject({
      contractValue: 25_000,
      estimatedCost: 16_500,
      estimatedProfit: 8_500,
      estimatedMargin: 34
    });
    // Completed and handed over: the progress policy has recognised the full contract value, no more.
    expect(project.status).toBe('completed');
    expect(result.recognizedRevenue).toBe(25_000);
    expect(result.actualCost).toBe(16_500);
    expect(result.actualProfit).toBe(8_500);
  });

  it('recognises revenue by the policy setting, never from contract value alone', () => {
    // A project still in execution: each policy gives a different figure.
    const project = projects.find(
      (p) =>
        p.status === 'execution' &&
        invoices.some((i) => i.projectId === p.id && i.status !== 'pendingApproval' && i.status !== 'rejected')
    )!;
    const recognized = () => projectProfitability(project.id).recognizedRevenue;
    const byProgress = recognized();
    accountingSettings.revenuePolicy = 'completion';
    syncLedger();
    expect(recognized()).toBe(0);
    accountingSettings.revenuePolicy = 'billing';
    syncLedger();
    const billed = invoices
      .filter(
        (i) =>
          i.projectId === project.id && i.kind !== 'amc' && i.status !== 'pendingApproval' && i.status !== 'rejected'
      )
      .reduce((s, i) => s + i.net, 0);
    expect(recognized()).toBe(billed);
    accountingSettings.revenuePolicy = 'progress';
    syncLedger();
    expect(recognized()).toBe(byProgress);
  });
});

describe('reports', () => {
  it('trial balance and balance sheet have no difference', () => {
    const tb = trialBalance();
    expect(tb.rows.length).toBeGreaterThan(10);
    expect(tb.difference).toBe(0);
    expect(tb.periodDebit).toBe(tb.periodCredit);
    expect(balanceSheet().difference).toBe(0);
  });

  it('builds the VAT return from the 5% VAT accounts', () => {
    const vat = vatReturn('2000-01-01', today());
    expect(vat.trn).toMatch(/^\d{15}$/);
    expect(vat.outputVat).toBeGreaterThan(0);
    expect(vat.netPayable).toBe(Math.round((vat.outputVat - vat.inputVat) * 100) / 100);
    expect(vat.taxableSales).toBeGreaterThanOrEqual(vat.outputVat * 19);
  });
});

describe('chart of accounts', () => {
  it('deactivates but never deletes an account with postings', () => {
    expect(() => deleteAccount(rent(), ACCOUNTANT)).toThrow('acct.err.hasPostings');
    expect(setAccountActive(rent(), false, ACCOUNTANT).active).toBe(false);
    expect(() =>
      draft([
        { accountId: rent(), debit: 1, credit: 0 },
        { accountId: bank(), debit: 0, credit: 1 }
      ])
    ).toThrow('acct.err.inactiveAccount');
    setAccountActive(rent(), true, ACCOUNTANT);
    expect(() => setAccountActive(bank(), false, ACCOUNTANT)).toThrow('acct.err.systemAccount');
    const spare = createAccount(
      { code: '6985', nameEn: 'Training', nameAr: 'التدريب', type: 'expense', parentId: 'acc-6000', isHeader: false },
      ACCOUNTANT
    );
    deleteAccount(spare.id, ACCOUNTANT);
    expect(accounts.some((a) => a.id === spare.id)).toBe(false);
  });

  it('UAE-02: an expense account carries its non-deductible share, and the computation adds it back', () => {
    expect(accounts.find((a) => a.code === '6990')?.ctDisallowedPercent).toBe(100);
    expect(accounts.find((a) => a.code === '6510')?.ctDisallowedPercent).toBe(50);
    expect(() => setAccountCorporateTax('acc-4100', 50, ACCOUNTANT)).toThrow('acct.err.ctExpenseOnly');
    expect(() => setAccountCorporateTax('acc-6000', 50, ACCOUNTANT)).toThrow('acct.err.ctExpenseOnly');
    expect(() => setAccountCorporateTax(rent(), 120, ACCOUNTANT)).toThrow('acct.err.ctPercent');

    const before = corporateTax(`${today().slice(0, 4)}-01-01`, `${today().slice(0, 4)}-12-31`);
    postEntry(
      draft([
        { accountId: 'acc-6990', debit: 1000, credit: 0 },
        { accountId: bank(), debit: 0, credit: 1000 }
      ]).id,
      ACCOUNTANT
    );
    const after = corporateTax(before.from, before.to);
    expect(after.accountingProfit).toBe(before.accountingProfit - 1000);
    expect(after.totalDisallowed).toBe(before.totalDisallowed + 1000);
    expect(after.taxableIncome).toBe(before.taxableIncome);

    expect(setAccountCorporateTax(rent(), 25, ACCOUNTANT).ctDisallowedPercent).toBe(25);
    expect(setAccountCorporateTax(rent(), 0, ACCOUNTANT).ctDisallowedPercent).toBeUndefined();
  });
});

describe('bank reconciliation', () => {
  it('finalizes only when the difference is zero', () => {
    const items = bookItems().slice(0, 3);
    const statement = importStatement(
      {
        fileName: 'enbd.csv',
        lines: [
          ...items.map((b) => ({ date: b.date, description: b.memo, reference: b.reference, amount: b.amount })),
          { date: today(), description: 'Monthly account fee', reference: 'FEE', amount: -52.5 }
        ]
      },
      ACCOUNTANT
    );
    expect(autoMatch(statement.id, ACCOUNTANT)).toBe(3);
    expect(reconciliation(statement)).toMatchObject({ difference: -52.5, unmatched: 1 });
    expect(() => finalizeStatement(statement.id, ACCOUNTANT)).toThrow('acct.err.unmatchedLines');
    unmatchLine(statement.id, statement.lines[0].id, ACCOUNTANT);
    expect(reconciliation(statement).unmatched).toBe(2);
    autoMatch(statement.id, ACCOUNTANT);
    postBankItem(statement.id, statement.lines[3].id, ACCOUNTANT);
    expect(reconciliation(statement).difference).toBe(0);
    expect(finalizeStatement(statement.id, ACCOUNTANT).status).toBe('finalized');
  });

  it('keeps an unknown deposit on the suspense account, not as income', () => {
    const statement = importStatement(
      {
        fileName: 'enbd.csv',
        lines: [
          { date: today(), description: 'Transfer from unknown', reference: 'UNK-1', amount: 1_200 },
          { date: today(), description: 'Credit interest', reference: '', amount: 8 }
        ]
      },
      ACCOUNTANT
    );
    const accountsOf = (i: number, interest?: boolean) =>
      postBankItem(statement.id, statement.lines[i].id, ACCOUNTANT, interest).lines.map((l) => l.accountId);
    expect(accountsOf(0)).toContain(accountByKey('suspense').id);
    expect(accountsOf(1, true)).toContain(accountByKey('otherIncome').id);
  });

  it('parses and validates a CSV statement with mapped columns', () => {
    const csv =
      'Date,Details,Ref,Amount\n2026-11-02,"Transfer, ACME",TRX1,"1,250.00"\n02/11/2026,Fee,F1,-12.5\nbad,Fee,F2,abc';
    const table = parseCsv(csv);
    expect(table.headers).toEqual(['Date', 'Details', 'Ref', 'Amount']);
    const rows = mapStatementRows(table, { date: 0, description: 1, reference: 2, amount: 3 });
    expect(rows[0]).toMatchObject({
      ok: true,
      line: { date: '2026-11-02', description: 'Transfer, ACME', amount: 1250 }
    });
    expect(rows[1]).toMatchObject({ ok: true, line: { date: '2026-11-02', amount: -12.5 } });
    expect(rows[2].ok).toBe(false);
  });
});

describe('permissions', () => {
  it('keeps ledger data from procurement and technical roles and limits writes to the Accountant', () => {
    expect(() => accountingMock.listEntries(undefined, { actorId: 'emp-14' })).toThrow('acct.err.forbidden');
    expect(() => accountingMock.listEntries(undefined, { actorId: 'emp-11' })).toThrow('acct.err.forbidden');
    expect(() => accountingMock.trialBalance({}, { actorId: 'emp-13' })).not.toThrow();
    expect(() =>
      accountingMock.postEntry({ id: journalEntries.find((e) => e.status === 'draft')!.id }, { actorId: 'emp-2' })
    ).toThrow('acct.err.forbidden');
  });

  it('lets only the GM approve outgoing payments', () => {
    expect(() => financeMock.decidePayments({ ids: [], approve: true }, { actorId: ACCOUNTANT })).toThrow(
      'acct.err.forbidden'
    );
    expect(() => financeMock.decidePayments({ ids: [], approve: true }, { actorId: 'emp-2' })).not.toThrow();
  });
});
