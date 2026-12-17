import { beforeEach, describe, expect, it } from 'vitest';
import { journalEntries } from '../../data/accounting';
import { accountByKey, importEntries, listAccounts, postEntry, resetBooksForTests, vatReturn } from './engine';
import { guessAccount, importCandidates, parseJournalSheet, sheetDate, sheetVatNo, sheetYear } from './journalImport';

/** The accountant's layout, with made-up names and amounts. */
const head = [
  'Date',
  'Invoice Nu',
  'Entry No',
  'Accont N',
  'Account name',
  'Debit',
  'credit',
  'Description',
  'Project',
  'Vendors',
  'VAT NU'
];
const line = (
  date: string,
  invoice: string,
  entry: string,
  account: string,
  debit: string,
  credit: string,
  rest = ''
) => [date, invoice, entry, '', account, debit, credit, ...rest.split('|')] as string[];
const sheet = [
  head,
  line('01-Nov', '500', '1', 'Office Ex', '200', '', 'Desk lamp|Office|Lamp Shop|100012345600003.00'),
  line('', '', '', 'Vat 5%', '10', ''),
  line('', '', '', 'Sami', '', '210'),
  // Two expenses under one merged date, paid together; the second has no VAT, and the amounts have three decimals.
  line('02-Nov', '501', '2', 'Steel Ex', '100.126', '', 'Rebar|Site A|Steel House|100012345600003'),
  line('', '', '', 'Vat 5%', '5.006', ''),
  line('', '502', '3', 'Office Ex', '40', '', 'Parking|office'),
  line('', '', '', 'Sami', '', '145.13'),
  // Does not balance.
  line('03-Nov', '503', '4', 'Office Ex', '50', '', 'Ink'),
  line('', '', '', 'Sami', '', '60'),
  line('', '504', '5', 'Office Ex', '70', '', 'Paper'),
  line('', '', '', 'Sami', '', '70'),
  line('', '', '', 'Total', '475', '485')
];

const accounts = listAccounts();
const accountOf = {
  'Office Ex': accountByKey('generalExpenses').id,
  'Steel Ex': accountByKey('projectMaterials').id,
  'Vat 5%': accountByKey('vatInput').id,
  Sami: accountByKey('pettyCash').id
};
const context = {
  accountOf,
  vatAccountId: accountByKey('vatInput').id,
  projects: [{ id: 'p-1', code: 'PRJ-1', title: { en: 'Site A', ar: 'موقع أ' } }],
  existing: [],
  today: '2026-12-10'
};

describe('importing the accountant’s sheet', () => {
  beforeEach(() => resetBooksForTests());

  it('reads the dates and numbers Excel leaves behind', () => {
    expect(sheetDate('01-Nov', 2026)).toEqual({ date: '2026-11-01', guessedYear: true });
    expect(sheetDate('5/3/2026', 2020)).toEqual({ date: '2026-03-05', guessedYear: false });
    expect(sheetDate('31-Feb', 2026)).toBeNull();
    expect(sheetVatNo('100012345600003.00')).toBe('100012345600003');
    expect(sheetVatNo('1.00012345600003E+14')).toBe('100012345600003');
    expect(sheetYear(sheet, '2026-12-10')).toBe(2026);
    expect(sheetYear(sheet, '2027-01-05')).toBe(2026);
    expect(() => parseJournalSheet([['a', 'b']], 2026)).toThrow('acct.imp.err.columns');
  });

  it('groups the rows into entries, carries merged dates and drops the total', () => {
    const { entries, accounts: names, needsYear } = parseJournalSheet(sheet, 2026);
    expect(needsYear).toBe(true);
    expect(names).toEqual(['Office Ex', 'Vat 5%', 'Sami', 'Steel Ex']);
    expect(entries.map((e) => [e.date, e.entryNos.join(), e.lines.length, e.errors])).toEqual([
      ['2026-11-01', '1', 3, []],
      ['2026-11-02', '2,3', 4, []],
      ['2026-11-03', '4', 2, ['acct.err.unbalanced']],
      ['2026-11-03', '5', 2, []]
    ]);
  });

  it('prepares balanced entries to the fils, with the VAT base and the project', () => {
    const ready = importCandidates(parseJournalSheet(sheet, 2026), context);
    expect(ready.map((e) => Boolean(e.input))).toEqual([true, true, false, true]);
    const second = ready[1].input!;
    expect(second.reference).toBe('INV 501, 502 · #2, 3');
    expect(second.lines.map((l) => [l.debit, l.credit, l.taxBase, l.projectId])).toEqual([
      [100.12, 0, undefined, 'p-1'],
      [5.01, 0, 100.12, undefined],
      [40, 0, undefined, undefined],
      [0, 145.13, undefined, undefined]
    ]);
    expect(ready[0].warnings).toEqual([]);
  });

  it('asks for the account of a name it does not know, and remembers the last choice', () => {
    expect(guessAccount('Vat 5%', accounts)).toBe(accountOf['Vat 5%']);
    expect(guessAccount('Sami', accounts)).toBe('');
    expect(guessAccount('Sami', accounts, { sami: accountOf.Sami })).toBe(accountOf.Sami);
    const some = importCandidates(parseJournalSheet(sheet, 2026), {
      ...context,
      accountOf: { ...accountOf, Sami: '' }
    });
    expect(some[0].errors).toEqual(['acct.imp.err.unmapped']);
  });

  it('saves drafts once, all or none, and the VAT reaches the VAT return after posting', () => {
    const before = vatReturn('2026-11-01', '2026-11-30');
    const inputs = importCandidates(parseJournalSheet(sheet, 2026), context).flatMap((e) => (e.input ? [e.input] : []));
    const saved = importEntries(inputs, 'emp-13');
    expect(saved.map((e) => e.status)).toEqual(['draft', 'draft', 'draft']);
    const count = journalEntries.length;
    expect(() => importEntries([{ ...inputs[0], reference: 'New one' }, inputs[1]], 'emp-13')).toThrow(
      'acct.err.importDuplicate'
    );
    expect(journalEntries).toHaveLength(count);
    const again = importCandidates(parseJournalSheet(sheet, 2026), { ...context, existing: journalEntries });
    expect(again[0].errors).toEqual(['acct.err.importDuplicate']);

    postEntry(saved[0].id, 'emp-13');
    const after = vatReturn('2026-11-01', '2026-11-30');
    expect(after.inputVat - before.inputVat).toBeCloseTo(10);
    expect(after.taxablePurchases - before.taxablePurchases).toBeCloseTo(200);
  });
});
