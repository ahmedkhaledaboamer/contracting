import { excelSerialDate } from '../../lib/readSpreadsheet';
import type { JournalEntry } from '../../types/accounting';
import type { EntryInput, JournalImportEntry } from './engine';

/*
 * Reads the accountant's expense sheet: Date | Invoice | Entry No | Account No | Account name | Debit | Credit |
 * Description | Project | Vendor | VAT No. An entry is one or more debit lines (the expense, then its VAT) followed
 * by the credit lines that paid them; several expenses may share one credit. Dates may be merged over several rows
 * and may leave the year out. Nothing is saved here: the result is previewed, then sent as drafts.
 */

type Column =
  | 'date'
  | 'invoice'
  | 'entryNo'
  | 'accountNo'
  | 'account'
  | 'debit'
  | 'credit'
  | 'description'
  | 'project'
  | 'vendor'
  | 'vatNo';

/** Checked in this order, so "VAT No" and "Account No" are not taken for something shorter. */
const HEADERS: [Column, RegExp][] = [
  ['vatNo', /\bvat\s*(n|reg)|\btrn\b|الرقم الضريبي/i],
  ['accountNo', /acc?ou?n?t?\s*(n[ou]?\b|number|code)|رقم الحساب|كود الحساب/i],
  ['entryNo', /entry|voucher|القيد/i],
  ['invoice', /invoice|فاتورة/i],
  ['account', /acc?ou?nt|الحساب/i],
  ['debit', /debit|مدين/i],
  ['credit', /credit|دائن/i],
  ['date', /date|تاريخ/i],
  ['description', /desc|detail|narration|بيان|وصف/i],
  ['project', /project|مشروع/i],
  ['vendor', /vendor|supplier|مورد/i]
];

/** The template people can download, with one made-up example. */
export const journalSheetTemplate: string[][] = [
  [
    'Date',
    'Invoice No',
    'Entry No',
    'Account No',
    'Account name',
    'Debit',
    'Credit',
    'Description',
    'Project',
    'Vendor',
    'VAT No'
  ],
  ['2026-01-15', '1001', '1', '', 'Office Ex', '100', '', 'Printer paper', 'Office', 'Example Trading', ''],
  ['', '', '', '', 'Vat 5%', '5', '', '', '', '', ''],
  ['', '', '', '', 'Petty cash', '', '105', '', '', '', '']
];

interface SheetLine {
  accountKey: string;
  debit: number;
  credit: number;
  description: string;
  project: string;
  vendor: string;
  vatNo: string;
  invoice: string;
}

interface SheetEntry {
  /** The row of the file it starts on. */
  row: number;
  date: string;
  invoices: string[];
  entryNos: string[];
  lines: SheetLine[];
  /** Why it cannot be imported, as translation keys. */
  errors: string[];
  warnings: string[];
}

export interface JournalSheet {
  entries: SheetEntry[];
  /** The account names of the file, in order, for the mapping. */
  accounts: string[];
  /** Some dates have no year. */
  needsYear: boolean;
}

const TOLERANCE = 0.02;
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100 + 0;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function isoOf(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

/** A date of the sheet; `year` fills in one written without it ("01-Nov"). */
export function sheetDate(value: string, year: number): { date: string; guessedYear: boolean } | null {
  const text = value.trim();
  const full = (date: string | null) => (date ? { date, guessedYear: false } : null);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (iso) return full(isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3])));
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  const worded = /^(\d{1,2})[\s-]*([a-z]{3})[a-z]*(?:[\s,-]*(\d{4}|\d{2}))?$/i.exec(text);
  const parts = numeric ?? worded;
  if (parts) {
    const month = numeric ? Number(parts[2]) : MONTHS.indexOf(parts[2].toLowerCase()) + 1;
    if (!month) return null;
    const written = parts[3] ? Number(parts[3].length === 2 ? `20${parts[3]}` : parts[3]) : undefined;
    const date = isoOf(written ?? year, month, Number(parts[1]));
    return date ? { date, guessedYear: written === undefined } : null;
  }
  return full(excelSerialDate(text));
}

/** An amount, or null when the cell is not one. An empty cell is 0; accountants also write "-" for nothing. */
function sheetAmount(value: string): number | null {
  const text = value.replace(/,|AED|د\.إ|\s/gi, '');
  if (text === '' || text === '-') return 0;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** Excel may have turned a VAT number into a plain number ("1.00012E+14", "100012345600003.00"). */
export function sheetVatNo(value: string): string {
  const text = value.trim();
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(text)) return Number(text).toFixed(0);
  return text.replace(/\.0+$/, '').replace(/[\s-]/g, '');
}

const tidy = (value: string | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();
/** A whole number Excel kept as "4.0". */
const code = (value: string) => value.replace(/^(\d+)\.0+$/, '$1');
const distinct = (values: string[]) => [...new Set(values.filter(Boolean))];
const sum = (entry: SheetEntry, side: 'debit' | 'credit') => entry.lines.reduce((s, l) => s + l[side], 0);

function findHeader(rows: string[][]): { at: number; columns: Partial<Record<Column, number>> } | null {
  for (let at = 0; at < Math.min(rows.length, 15); at++) {
    const columns: Partial<Record<Column, number>> = {};
    rows[at].forEach((cell, index) => {
      const column = HEADERS.find(([, pattern]) => pattern.test(tidy(cell)))?.[0];
      if (column && columns[column] === undefined) columns[column] = index;
    });
    if (columns.debit !== undefined && columns.credit !== undefined && columns.date !== undefined)
      return { at, columns };
  }
  return null;
}

/** Rounds the lines of a whole entry to fils and notes what is wrong with it. */
function finish(entry: SheetEntry): SheetEntry {
  const balanced = Math.abs(sum(entry, 'debit') - sum(entry, 'credit')) <= TOLERANCE;
  entry.lines.forEach((line) => {
    line.debit = round2(line.debit);
    line.credit = round2(line.credit);
  });
  if (!balanced) entry.errors.push('acct.err.unbalanced');
  else {
    // The sheet may carry more than two decimals: the leftover fils go on the largest debit, never on what was paid.
    const gap = round2(sum(entry, 'credit') - sum(entry, 'debit'));
    const largest = entry.lines.reduce((a, b) => (b.debit > a.debit ? b : a));
    if (gap) largest.debit = round2(largest.debit + gap);
  }
  if (entry.lines.length < 2) entry.errors.push('acct.err.minLines');
  return { ...entry, errors: distinct(entry.errors), warnings: distinct(entry.warnings) };
}

/** The sheet as entries. Throws a translation key when it is not a journal sheet. */
export function parseJournalSheet(rows: string[][], year: number): JournalSheet {
  const header = findHeader(rows);
  if (!header || (header.columns.account === undefined && header.columns.accountNo === undefined))
    throw new Error('acct.imp.err.columns');
  const groups: SheetEntry[] = [];
  const accounts: string[] = [];
  let needsYear = false;
  let date = '';
  /** The last group still takes lines. */
  let open = false;

  rows.slice(header.at + 1).forEach((cells, index) => {
    const row = header.at + index + 2;
    const cell = (column: Column) => {
      const i = header.columns[column];
      return i === undefined ? '' : tidy(cells[i]);
    };
    const dateText = cell('date');
    const parsed = dateText ? sheetDate(dateText, year) : null;
    if (parsed) {
      date = parsed.date;
      needsYear ||= parsed.guessedYear;
    }
    const debit = sheetAmount(cell('debit'));
    const credit = sheetAmount(cell('credit'));
    if (debit === 0 && credit === 0) return;
    const accountNo = code(cell('accountNo'));
    const account = cell('account');
    const entryNo = code(cell('entryNo'));
    const invoice = code(cell('invoice'));
    // The totals at the foot of the sheet.
    if (/^((grand|sub)[\s-]*)?total|^(ال)?[اإ]جمالي|^المجموع/i.test(account || cell('description') || dateText)) return;
    if (!account && !accountNo && !entryNo && !invoice && debit && credit) return;

    // A debit after the credits of an entry that does not balance starts the next one all the same.
    const last = groups[groups.length - 1];
    if (open && last && debit && sum(last, 'debit') > 0 && sum(last, 'credit') > 0 && (entryNo || dateText || invoice))
      open = false;
    if (!open) {
      groups.push({ row, date, invoices: [], entryNos: [], lines: [], errors: [], warnings: [] });
      open = true;
    }
    const entry = groups[groups.length - 1];
    if ((dateText && !parsed) || !entry.date) entry.errors.push('acct.imp.err.date');
    else if (date !== entry.date) entry.warnings.push('acct.imp.warn.dates');
    if (debit === null || credit === null) entry.errors.push('acct.imp.err.amount');
    else if (debit < 0 || credit < 0) entry.errors.push('acct.err.negative');
    else if (debit > 0 && credit > 0) entry.errors.push('acct.err.bothSides');
    const accountKey = account || accountNo;
    if (!accountKey) entry.errors.push('acct.imp.err.account');
    else if (!accounts.includes(accountKey)) accounts.push(accountKey);
    entry.invoices = distinct([...entry.invoices, invoice]);
    entry.entryNos = distinct([...entry.entryNos, entryNo]);
    entry.lines.push({
      accountKey,
      debit: debit ?? 0,
      credit: credit ?? 0,
      description: cell('description'),
      project: cell('project'),
      vendor: cell('vendor'),
      vatNo: sheetVatNo(cell('vatNo')),
      invoice
    });
    if (sum(entry, 'credit') > 0 && Math.abs(sum(entry, 'debit') - sum(entry, 'credit')) <= TOLERANCE) open = false;
  });
  if (!groups.length) throw new Error('acct.imp.err.empty');
  return { entries: groups.map(finish), accounts, needsYear };
}

/** The year for dates written without one: this year, or last year when that would put any of them in the future. */
export function sheetYear(rows: string[][], today: string): number {
  const year = Number(today.slice(0, 4));
  return parseJournalSheet(rows, year).entries.some((e) => e.date > today) ? year - 1 : year;
}

interface AccountLike {
  id: string;
  code: string;
  name: { en: string; ar: string };
  isHeader: boolean;
  active: boolean;
  systemKey?: string;
}

/** The account a name of the sheet clearly means: what was chosen last time, its code or name, or the VAT account. */
export function guessAccount(name: string, accounts: AccountLike[], remembered: Record<string, string> = {}): string {
  const postable = accounts.filter((a) => !a.isHeader && a.active);
  const key = name.toLowerCase();
  const found =
    postable.find((a) => a.id === remembered[key]) ??
    postable.find((a) => a.code === name || a.name.en.toLowerCase() === key || a.name.ar === name) ??
    (/\bvat\b|ضريبة/i.test(name) ? postable.find((a) => a.systemKey === 'vatInput') : undefined);
  return found?.id ?? '';
}

interface ImportCandidate extends SheetEntry {
  total: number;
  /** Ready to send; missing while there are errors. */
  input?: JournalImportEntry;
}

interface CandidateContext {
  /** The account of each name in the file. */
  accountOf: Record<string, string>;
  vatAccountId: string;
  projects: { id: string; code: string; title: { en: string; ar: string } }[];
  existing: Pick<JournalEntry, 'date' | 'reference' | 'lines' | 'reversedBy' | 'reversalOf'>[];
  today: string;
}

function referenceOf(entry: SheetEntry): string {
  const invoices = entry.invoices.length ? `INV ${entry.invoices.join(', ')}` : '';
  const numbers = entry.entryNos.length ? `#${entry.entryNos.join(', ')}` : '';
  return distinct([invoices, numbers]).join(' · ').slice(0, 120) || `XLS ${entry.date}`;
}

const keyOf = (entry: Pick<EntryInput, 'date' | 'reference'>, total: number) =>
  `${entry.date.slice(0, 10)}|${entry.reference.trim().toLowerCase()}|${total.toFixed(2)}`;

/** Every entry of the sheet with what stops it, ready to preview and send. */
export function importCandidates(sheet: JournalSheet, context: CandidateContext): ImportCandidate[] {
  const total = (lines: { debit: number }[]) => round2(lines.reduce((s, l) => s + l.debit, 0));
  const known = new Set(
    context.existing.filter((e) => !e.reversedBy && !e.reversalOf).map((e) => keyOf(e, total(e.lines)))
  );
  const bills = new Map<string, number>();
  return sheet.entries.map((entry) => {
    const errors = [...entry.errors];
    const warnings = [...entry.warnings];
    const reference = referenceOf(entry);
    const memo =
      distinct(entry.lines.map((l) => l.description))
        .join('; ')
        .slice(0, 2000) || reference;
    if (entry.lines.some((l) => l.accountKey && !context.accountOf[l.accountKey])) errors.push('acct.imp.err.unmapped');
    if (entry.date > context.today) warnings.push('acct.imp.warn.future');

    // The purchases since the last VAT line: what that VAT was charged on.
    let purchases: SheetLine[] = [];
    const lines = entry.lines.map((line) => {
      const accountId = context.accountOf[line.accountKey] ?? '';
      let taxBase: number | undefined;
      if (accountId && accountId === context.vatAccountId && line.debit > 0) {
        const bases = [purchases[purchases.length - 1]?.debit ?? 0, total(purchases)];
        taxBase = bases.find((base) => Math.abs(round2(base * 0.05) - line.debit) <= TOLERANCE);
        if (taxBase === undefined) {
          taxBase = round2(line.debit * 20);
          warnings.push('acct.imp.warn.vat');
        }
        if (!/^\d{15}$/.test(line.vatNo || (purchases[purchases.length - 1]?.vatNo ?? '')))
          warnings.push('acct.imp.warn.vatNo');
        purchases = [];
      } else if (line.debit > 0) purchases.push(line);
      if (line.invoice && line.vendor) {
        const bill = `${line.vendor.toLowerCase()}|${line.invoice.toLowerCase()}`;
        if (bills.has(bill) && bills.get(bill) !== entry.row) warnings.push('acct.imp.warn.sameInvoice');
        bills.set(bill, entry.row);
      }
      const named = line.project.toLowerCase();
      const project = context.projects.find(
        (p) => named && [p.code, p.title.en, p.title.ar].some((x) => x.trim().toLowerCase() === named)
      );
      const notes = [line.description, line.vendor, line.vatNo && `TRN ${line.vatNo}`, project ? '' : line.project];
      return {
        accountId,
        debit: line.debit,
        credit: line.credit,
        memo: distinct(notes).join(' · ').slice(0, 500) || undefined,
        projectId: project?.id,
        taxBase
      };
    });
    const amount = total(entry.lines);
    if (!errors.length) {
      const key = keyOf({ date: entry.date, reference }, amount);
      if (known.has(key)) errors.push('acct.err.importDuplicate');
      known.add(key);
    }
    return {
      ...entry,
      total: amount,
      errors: distinct(errors),
      warnings: distinct(warnings),
      input: errors.length ? undefined : { date: entry.date, reference, memo, lines }
    };
  });
}
