import { accountByCode } from '../migration/legacyRows';
import type { Currency, L, ProjectType } from '../../types/domain';
import type {
  Account,
  AccountingPeriod,
  AccountType,
  AmcPolicy,
  BalanceSheet,
  BankStatement,
  BookItem,
  ExpenseStatement,
  CashFlowRow,
  CashFlowStatement,
  JournalEntry,
  JournalLine,
  JournalSource,
  LedgerReport,
  ProfitAndLoss,
  ProjectProfitability,
  RevenuePolicy,
  StatementLine,
  StatementSection,
  SystemAccountKey,
  TrialBalance,
  VatReturn,
  AccountUsage
} from '../../types/accounting';
import {
  accountingAudit,
  accountingPeriods,
  accountingSettings,
  accounts,
  bankStatements,
  journalEntries
} from '../../data/accounting';
import {
  amcContracts,
  bills,
  cashAdvances,
  expenseClaims,
  invoices,
  payments,
  pettyCash,
  payrollRuns
} from '../../data/finance';
import type { ExpenseLine, ExpenseMoneyMethod } from '../../types/expenses';
import { employeeLoans } from '../../data/hr';
import { laborCosts } from '../../data/costing';
import {
  creditApplied,
  refundedOf,
  type Invoice,
  type InvoiceWriteOff,
  type BillVatTreatment,
  type Payment,
  type VatTreatment
} from '../../types/backoffice';
import { billHoldsPosting } from '../finance/engine';
import { creditProvisions } from '../finance/creditControl';
import { issued, retentionHeld, type BookRow } from '../../utils/finance';
import { fixedLists } from '../../data/settingsStore';
import { budgetForPeriod, compareBudget } from './budgets';
import { costPostings, goodsReceipts, stockAdjustments, stockMovements, supplierReturns } from '../../data/procurement';
import { fixedAssets } from '../../data/fixedAssets';
import { inventory } from '../../data/inventory';
import { projects } from '../../data/projects';
import { projectTypeFromSystems } from '../../config/projectTypes';
import { budgetFigures, recognizedRevenue } from '../../utils/projects';
import { linesOf } from '../hr/payLines';
import { must, nextSerial } from '../engineUtils';
import { bankAccountIds, postingBankAccount, resolveBankAccount } from './bankAccounts';
import { monthEnds } from './amcTerm';
import { nextCode } from '../../data/settings';
import { computeCorporateTax, corporateTaxError, type CorporateTaxComputation } from './corporateTax';

/* ---------- helpers ---------- */

const EPS = 0.005;
/** Rounds to cents. `+ 0` turns -0 into 0 so a balanced report never shows "-0". */
export const round2 = (n: number) => Math.round(n * 100) / 100 + 0;
const nowIso = () => new Date().toISOString();
export const today = () => nowIso().slice(0, 10);
const dayOf = (iso: string) => iso.slice(0, 10);
const monthOf = (date: string) => date.slice(0, 7);

/** The books start here: the opening balances are dated on this day. */
export const BOOKS_START = '2025-01-01';

const accountById = (id: string) => accounts.find((a) => a.id === id);
const accountOf = (id: string) => must(accountById(id), 'Account');
export const accountByKey = (key: SystemAccountKey) =>
  must(
    accounts.find((a) => a.systemKey === key),
    `Account ${key}`
  );

export function audit(actorId: string, action: L, target: string) {
  accountingAudit.unshift({ id: `aa-${nextSerial()}`, at: nowIso(), actorId, action, target });
}

/** Journal entries are numbered per financial year of their date: JV for manual entries and reversals, AJ for postings. */
const entryCode = (source: JournalSource, date: string) =>
  nextCode(source === 'manual' || source === 'reversal' ? 'journal' : 'autoJournal', {
    year: Number(date.slice(0, 4))
  });

/* ---------- periods ---------- */

export const isClosed = (date: string) => accountingPeriods.some((p) => p.id === monthOf(date) && p.closed);

function assertOpen(date: string) {
  if (isClosed(date)) throw new Error('acct.err.periodClosed');
}

/** The first day on or after `date` that is in an open period. */
function firstOpenDate(date: string): string {
  let d = date;
  while (isClosed(d)) {
    const [y, m] = monthOf(d).split('-').map(Number);
    d = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
  }
  return d;
}

/** Every month from the start of the books to the current month, with its state. */
export function listPeriods(): AccountingPeriod[] {
  const out: AccountingPeriod[] = [];
  const end = monthOf(today());
  let [y, m] = monthOf(BOOKS_START).split('-').map(Number);
  for (;;) {
    const id = `${y}-${String(m).padStart(2, '0')}`;
    out.push(accountingPeriods.find((p) => p.id === id) ?? { id, closed: false });
    if (id >= end) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out.reverse();
}

export function closePeriod(id: string, actorId: string): AccountingPeriod {
  if (!/^\d{4}-\d{2}$/.test(id)) throw new Error('acct.err.periodInvalid');
  if (journalEntries.some((e) => e.status === 'draft' && monthOf(e.date) === id))
    throw new Error('acct.err.periodHasDrafts');
  let period = accountingPeriods.find((p) => p.id === id);
  if (!period) {
    period = { id, closed: false };
    accountingPeriods.push(period);
  }
  if (period.closed) throw new Error('acct.err.periodAlreadyClosed');
  Object.assign(period, { closed: true, closedBy: actorId, closedAt: nowIso() });
  audit(actorId, { en: `closed period ${id}`, ar: `أقفل الفترة ${id}` }, id);
  return period;
}

export function reopenPeriod(id: string, actorId: string, reason = ''): AccountingPeriod {
  const period = accountingPeriods.find((p) => p.id === id && p.closed);
  if (!period) throw new Error('acct.err.periodNotClosed');
  Object.assign(period, { closed: false, closedBy: undefined, closedAt: undefined, closeRequest: undefined });
  const why = reason ? `: ${reason}` : '';
  audit(actorId, { en: `reopened period ${id}${why}`, ar: `أعاد فتح الفترة ${id}${why}` }, id);
  return period;
}

/* ---------- validation ---------- */

interface LineInput {
  accountId: string;
  debit: number;
  credit: number;
  memo?: string;
  projectId?: string;
  costCentre?: string;
  taxBase?: number;
  vatTreatment?: BillVatTreatment;
  vatSide?: 'output' | 'input';
}

/** Rules every line must meet, draft or not. */
function checkLines(lines: LineInput[]) {
  lines.forEach((line) => {
    if (line.debit < 0 || line.credit < 0) throw new Error('acct.err.negative');
    if (line.debit > 0 && line.credit > 0) throw new Error('acct.err.bothSides');
    if (line.debit === 0 && line.credit === 0) throw new Error('acct.err.emptyLine');
    const account = accountById(line.accountId);
    if (!account) throw new Error('acct.err.unknownAccount');
    if (account.isHeader) throw new Error('acct.err.headerAccount');
    if (!account.active) throw new Error('acct.err.inactiveAccount');
    // ACC-01: a cost centre comes from Settings › Fixed lists and must be active.
    if (line.costCentre && !fixedLists.costCentres.some((c) => c.id === line.costCentre && c.active))
      throw new Error('acct.err.costCentre');
  });
}

/** The full rule set for posting: at least two lines and debits equal to credits. */
function validateForPosting(lines: LineInput[]) {
  if (lines.length < 2) throw new Error('acct.err.minLines');
  checkLines(lines);
  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (Math.abs(debit - credit) > EPS) throw new Error('acct.err.unbalanced');
}

const toLines = (lines: LineInput[]): JournalLine[] =>
  lines.map((l) => ({
    id: `jl-${nextSerial()}`,
    accountId: l.accountId,
    debit: round2(l.debit),
    credit: round2(l.credit),
    memo: l.memo?.trim() || undefined,
    projectId: l.projectId || undefined,
    costCentre: l.costCentre || undefined,
    taxBase: l.taxBase === undefined ? undefined : round2(l.taxBase),
    vatTreatment: l.vatTreatment,
    vatSide: l.vatSide
  }));

/* ---------- manual entries ---------- */

export interface EntryInput {
  date: string;
  reference: string;
  memo: string;
  lines: LineInput[];
  attachments?: string[];
}

const entryOf = (id: string) =>
  must(
    journalEntries.find((e) => e.id === id),
    'Journal entry'
  );

export function createEntry(input: EntryInput, actorId: string): JournalEntry {
  checkLines(input.lines);
  const entry: JournalEntry = {
    id: `je-${nextSerial()}`,
    code: entryCode('manual', dayOf(input.date)),
    date: dayOf(input.date),
    reference: input.reference.trim(),
    memo: input.memo.trim(),
    source: 'manual',
    status: 'draft',
    lines: toLines(input.lines),
    currency: 'AED',
    attachments: input.attachments ?? [],
    createdBy: actorId,
    createdAt: nowIso()
  };
  journalEntries.unshift(entry);
  audit(actorId, { en: `created draft entry ${entry.code}`, ar: `أنشأ قيدًا مسودة ${entry.code}` }, entry.code);
  return entry;
}

/** One entry of an imported sheet. `taxBase` is the purchase a VAT line was charged on, for the VAT return. */
export interface JournalImportEntry {
  date: string;
  reference: string;
  memo: string;
  lines: {
    accountId: string;
    debit: number;
    credit: number;
    memo?: string;
    projectId?: string;
    taxBase?: number;
  }[];
}

/**
 * The entries of an imported sheet as drafts, all or none. Each balances; one already in the books (same date,
 * reference and total) is refused, so the same file imported twice never doubles the expenses.
 */
export function importEntries(inputs: JournalImportEntry[], actorId: string): JournalEntry[] {
  const keyOf = (e: { date: string; reference: string; lines: { debit: number }[] }) =>
    `${dayOf(e.date)}|${e.reference.trim().toLowerCase()}|${round2(e.lines.reduce((s, l) => s + round2(l.debit), 0))}`;
  const seen = new Set(journalEntries.filter((e) => !e.reversedBy && !e.reversalOf).map(keyOf));
  inputs.forEach((input) => {
    validateForPosting(input.lines);
    if (seen.has(keyOf(input))) throw new Error('acct.err.importDuplicate');
    seen.add(keyOf(input));
  });
  return inputs.map((input) => createEntry(input, actorId));
}

/** Drafts can change; a posted entry never does. */
export function updateEntry(id: string, input: EntryInput, actorId: string): JournalEntry {
  const entry = entryOf(id);
  if (entry.status !== 'draft') throw new Error('acct.err.postedLocked');
  checkLines(input.lines);
  Object.assign(entry, {
    date: dayOf(input.date),
    reference: input.reference.trim(),
    memo: input.memo.trim(),
    lines: toLines(input.lines),
    attachments: input.attachments ?? entry.attachments
  });
  audit(actorId, { en: `edited draft entry ${entry.code}`, ar: `عدّل القيد المسودة ${entry.code}` }, entry.code);
  return entry;
}

export function deleteEntry(id: string, actorId: string) {
  const entry = entryOf(id);
  if (entry.status !== 'draft') throw new Error('acct.err.postedLocked');
  journalEntries.splice(journalEntries.indexOf(entry), 1);
  audit(actorId, { en: `deleted draft entry ${entry.code}`, ar: `حذف القيد المسودة ${entry.code}` }, entry.code);
}

export function postEntry(id: string, actorId: string): JournalEntry {
  const entry = entryOf(id);
  if (entry.status !== 'draft') throw new Error('acct.err.postedLocked');
  validateForPosting(entry.lines);
  assertOpen(entry.date);
  Object.assign(entry, { status: 'posted', postedBy: actorId, postedAt: nowIso() });
  audit(actorId, { en: `posted entry ${entry.code}`, ar: `رحّل القيد ${entry.code}` }, entry.code);
  return entry;
}

/** The only way to correct a posted entry: a new posted entry with every line on the other side. */
export function reverseEntry(id: string, actorId: string, date = today(), reason = ''): JournalEntry {
  const original = entryOf(id);
  if (original.status !== 'posted') throw new Error('acct.err.notPosted');
  if (original.source === 'yearClose') throw new Error('acct.close.yearEntry');
  if (original.reversedBy) throw new Error('acct.err.alreadyReversed');
  if (original.reversalOf) throw new Error('acct.err.isReversal');
  assertOpen(date);
  const reversal: JournalEntry = {
    id: `je-${nextSerial()}`,
    code: entryCode('reversal', dayOf(date)),
    date: dayOf(date),
    reference: original.code,
    memo: reason.trim() || `Reversal of ${original.code}`,
    source: 'reversal',
    sourceId: original.sourceId,
    sourceCode: original.sourceCode,
    status: 'posted',
    lines: original.lines.map((l) => ({ ...l, id: `jl-${nextSerial()}`, debit: l.credit, credit: l.debit })),
    currency: original.currency,
    attachments: [],
    createdBy: actorId,
    createdAt: nowIso(),
    postedBy: actorId,
    postedAt: nowIso(),
    reversalOf: original.id
  };
  original.reversedBy = reversal.id;
  journalEntries.unshift(reversal);
  audit(
    actorId,
    { en: `reversed ${original.code} with ${reversal.code}`, ar: `عكس ${original.code} بالقيد ${reversal.code}` },
    original.code
  );
  return reversal;
}

/* ---------- opening balances from a legacy migration ---------- */

const MIGRATION_OPENING = 'migration-opening:';
const liveOpening = (e: JournalEntry) => e.source === 'opening' && e.status === 'posted' && !e.reversedBy;

/**
 * Whether an opening entry exists that a migrated one would duplicate: an opening balance already brought in by a
 * migration (they post once), or any opening entry on the same date. A reversed one does not count.
 */
export function hasOpeningEntry(asOf: string): boolean {
  syncLedger();
  return journalEntries.some(
    (e) => liveOpening(e) && (e.sourceKey?.startsWith(MIGRATION_OPENING) || e.date === dayOf(asOf))
  );
}

export interface OpeningBalanceInput {
  asOf: string;
  /** The migration batch, kept on the entry so it can be traced back. */
  reference: string;
  lines: { accountCode: string; debit: number; credit: number }[];
}

/**
 * Posts migrated opening balances as one opening journal entry on the as-of date. Refused when the period is
 * closed, when an opening entry already exists (see hasOpeningEntry), or when the lines do not balance.
 */
export function postOpeningBalances(input: OpeningBalanceInput, actorId: string): JournalEntry {
  syncLedger();
  const date = dayOf(input.asOf);
  assertOpen(date);
  if (hasOpeningEntry(date)) throw new Error('migration.errors.openingExists');
  const lines: LineInput[] = input.lines.map((line) => {
    const account = accountByCode(accounts, line.accountCode);
    if (!account) throw new Error('acct.err.unknownAccount');
    return { accountId: account.id, debit: line.debit, credit: line.credit, memo: 'Opening balance (migration)' };
  });
  validateForPosting(lines);
  const entry: JournalEntry = {
    id: `je-${nextSerial()}`,
    code: entryCode('opening', date),
    date,
    reference: input.reference,
    memo: 'Opening balances – legacy migration',
    source: 'opening',
    sourceCode: 'OPENING',
    sourceKey: `${MIGRATION_OPENING}${input.reference}`,
    status: 'posted',
    lines: toLines(lines),
    currency: 'AED',
    attachments: [],
    createdBy: actorId,
    createdAt: nowIso(),
    postedBy: actorId,
    postedAt: nowIso()
  };
  journalEntries.unshift(entry);
  audit(
    actorId,
    { en: `posted migrated opening balances ${entry.code}`, ar: `رحّل الأرصدة الافتتاحية المرحّلة ${entry.code}` },
    entry.code
  );
  return entry;
}

/* ---------- automatic postings ---------- */

interface AutoPosting {
  key: string;
  date: string;
  source: JournalSource;
  sourceId?: string;
  sourceCode: string;
  reference: string;
  memo: string;
  currency: Currency;
  lines: LineInput[];
}

/** Puts any rounding cent on the largest line so the entry balances exactly. */
function balance(lines: LineInput[]): LineInput[] {
  const debit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const credit = round2(lines.reduce((s, l) => s + l.credit, 0));
  const gap = round2(debit - credit);
  if (Math.abs(gap) < EPS || Math.abs(gap) > 1) return lines;
  const side = gap > 0 ? 'credit' : 'debit';
  const target = [...lines].filter((l) => l[side] > 0).sort((a, b) => b[side] - a[side])[0];
  if (target) target[side] = round2(target[side] + Math.abs(gap));
  return lines;
}

const posted = new Set<string>();

/** Posts once per document event. A document dated in a closed period is posted on the first open day. */
function autoPost(spec: AutoPosting): JournalEntry | undefined {
  if (posted.has(spec.key)) return undefined;
  const lines = balance(spec.lines.filter((l) => round2(l.debit) > 0 || round2(l.credit) > 0));
  if (lines.length < 2) return undefined;
  posted.add(spec.key);
  const date = firstOpenDate(dayOf(spec.date));
  const entry: JournalEntry = {
    id: `je-${nextSerial()}`,
    code: entryCode(spec.source, date),
    date,
    reference: spec.reference,
    memo: spec.memo,
    source: spec.source,
    sourceId: spec.sourceId,
    sourceCode: spec.sourceCode,
    sourceKey: spec.key,
    status: 'posted',
    lines: toLines(lines),
    currency: spec.currency,
    attachments: [],
    createdBy: 'system',
    createdAt: nowIso(),
    postedBy: 'system',
    postedAt: nowIso(),
    movedFrom: date === dayOf(spec.date) ? undefined : dayOf(spec.date)
  };
  validateForPosting(entry.lines);
  journalEntries.unshift(entry);
  return entry;
}

const dr = (key: SystemAccountKey, amount: number, extra: Partial<LineInput> = {}): LineInput => ({
  accountId: accountByKey(key).id,
  debit: round2(amount),
  credit: 0,
  ...extra
});
const cr = (key: SystemAccountKey, amount: number, extra: Partial<LineInput> = {}): LineInput => ({
  accountId: accountByKey(key).id,
  debit: 0,
  credit: round2(amount),
  ...extra
});
/** ACC-04: a bank line on the account the document names. */
const onBank = (id?: string): Partial<LineInput> => ({ accountId: postingBankAccount(id) });

export interface RunEntrySpec {
  key: string;
  date: string;
  source: JournalSource;
  sourceCode: string;
  reference: string;
  memo: string;
  lines: (({ key: SystemAccountKey } | { accountId: string }) & { debit: number; credit: number; memo?: string } & Pick<
      LineInput,
      'projectId' | 'taxBase' | 'vatTreatment' | 'vatSide'
    >)[];
}

/**
 * Posts an entry the Accountant runs, such as the monthly depreciation, on its own date: refused in a closed period,
 * posted once per key, and the lines must balance.
 */
export function postRunEntry(spec: RunEntrySpec, actorId: string): JournalEntry {
  syncLedger();
  assertOpen(spec.date);
  if (posted.has(spec.key)) throw new Error('acct.err.alreadyPosted');
  const lines: LineInput[] = spec.lines
    .filter((l) => round2(l.debit) > 0 || round2(l.credit) > 0)
    .map((l) => ({
      accountId: 'accountId' in l ? l.accountId : accountByKey(l.key).id,
      debit: round2(l.debit),
      credit: round2(l.credit),
      memo: l.memo,
      projectId: l.projectId,
      taxBase: l.taxBase,
      vatTreatment: l.vatTreatment,
      vatSide: l.vatSide
    }));
  validateForPosting(lines);
  const entry = must(autoPost({ ...spec, currency: 'AED', lines }), 'Journal entry');
  Object.assign(entry, { createdBy: actorId, postedBy: actorId });
  audit(actorId, { en: `posted ${entry.code}: ${spec.memo}`, ar: `رحّل القيد ${entry.code}` }, entry.code);
  return entry;
}

/** ACC-08: a year's closing entry, the only one a closed month takes; `undoes` is the one it takes back. */
export function postYearClose(year: string, lines: LineInput[], actorId: string, undoes?: JournalEntry): JournalEntry {
  validateForPosting(lines);
  const date = `${year}-12-31`;
  const entry: JournalEntry = {
    id: `je-${nextSerial()}`,
    code: entryCode('yearClose', date),
    date,
    reference: undoes?.code ?? `YEAR-${year}`,
    memo: undoes ? `Year ${year} reopened: reverses ${undoes.code}` : `Closing of ${year} to retained earnings`,
    source: 'yearClose',
    sourceId: year,
    sourceCode: `YEAR-${year}`,
    sourceKey: `yearClose:${year}:${nextSerial()}`,
    status: 'posted',
    lines: toLines(lines),
    currency: 'AED',
    attachments: [],
    createdBy: actorId,
    createdAt: nowIso(),
    postedBy: actorId,
    postedAt: nowIso(),
    reversalOf: undoes?.id
  };
  if (undoes) undoes.reversedBy = entry.id;
  journalEntries.unshift(entry);
  audit(
    actorId,
    undoes
      ? { en: `reopened the year ${year}`, ar: `أعاد فتح السنة ${year}` }
      : { en: `closed the year ${year} with ${entry.code}`, ar: `أقفل السنة ${year} بالقيد ${entry.code}` },
    entry.code
  );
  return entry;
}

const pettyAccount = (category: string): SystemAccountKey =>
  /fuel|transport/i.test(category)
    ? 'transport'
    : /tool/i.test(category)
      ? 'tools'
      : /hospital/i.test(category)
        ? 'hospitality'
        : 'generalExpenses';

const amcTermOf = (inv: Invoice) =>
  amcContracts.find((a) => a.id === inv.amcId)?.terms.find((term) => term.invoiceId === inv.id);

/** Whether an invoice's sale waits on deferred revenue: a maintenance term's does, unless the policy books it at once. */
function isDeferred(inv: Invoice): boolean {
  if (inv.kind !== 'amc' || !inv.amcId) return false;
  // An invoice already in the books keeps how it was posted.
  const entry = journalEntries.find((e) => e.sourceKey === `invoice:${inv.id}`);
  if (entry) return entry.lines.some((l) => l.accountId === accountByKey('deferredRevenue').id);
  return accountingSettings.amcPolicy === 'term' && Boolean(amcTermOf(inv));
}

/**
 * ACC-03: a maintenance contract's revenue in equal monthly parts, each posted on the last day of its month of the
 * term. A credit note lowers what is left; a contract cancelled early ends on its last day.
 */
function recognizeAmcRevenue() {
  const revenueIds = revenueAccountIds();
  invoices
    .filter((i) => i.kind === 'amc' && !['proforma', 'pendingApproval', 'rejected'].includes(i.status) && isDeferred(i))
    .forEach((inv) => {
      const base = `amcRevenue:${inv.id}`;
      if (inv.status === 'void') {
        supersede(base, `${base}:void`, (code) => `Invoice ${inv.code} voided: reverses ${code}`);
        return;
      }
      const term = amcTermOf(inv);
      if (!term) return;
      const ends = monthEnds(term.startDate, term.endDate);
      const own = journalEntries.filter(
        (e) => e.status === 'posted' && e.source === 'revenue' && e.sourceId === inv.id
      );
      let done = round2(
        own
          .flatMap((e) => e.lines)
          .filter((l) => revenueIds.has(l.accountId))
          .reduce((s, l) => s + l.credit - l.debit, 0)
      );
      const extra = { projectId: inv.projectId };
      const recognize = (key: string, date: string, diff: number) =>
        autoPost({
          key,
          date,
          source: 'revenue',
          sourceId: inv.id,
          sourceCode: inv.code,
          reference: inv.code,
          memo: `Maintenance contract revenue of the month – ${inv.code}`,
          currency: inv.currency,
          lines:
            diff > 0
              ? [dr('deferredRevenue', diff, extra), cr('revenueService', diff, extra)]
              : [dr('revenueService', -diff, extra), cr('deferredRevenue', -diff, extra)]
        });
      ends.forEach((end, n) => {
        const diff = round2((inv.net * (n + 1)) / ends.length - done);
        if (end > today() || posted.has(`${base}:${end}`) || Math.abs(diff) < 0.01) return;
        recognize(`${base}:${end}`, end, diff);
        done = round2(done + diff);
      });
      // The term is over and the invoice changed since: the difference now.
      const left = round2(inv.net - done);
      if (ends[ends.length - 1] <= today() && Math.abs(left) >= 0.01)
        recognize(`${base}:adj${own.length + 1}`, today(), left);
    });
}

function postInvoices() {
  invoices
    .filter((i) => i.status !== 'proforma' && i.status !== 'pendingApproval' && i.status !== 'rejected')
    .forEach((inv) => {
      // Only credit notes that took effect post; one waiting for approval (or rejected) changes nothing yet.
      const credits = (inv.creditNotes ?? []).filter(creditApplied);
      // The invoice posts as issued: its credit notes (already taken off its figures) are added back here.
      const total = round2(inv.total + credits.reduce((s, c) => s + c.total, 0));
      const vat = round2(inv.vat + credits.reduce((s, c) => s + c.vat, 0));
      const net = round2(total - vat);
      const contract = Boolean(inv.projectId || inv.contractId) && inv.kind !== 'amc' && inv.kind !== 'service';
      // Standard-rated: 5% output VAT. Zero-rated, exempt and out-of-scope: no VAT line; the sale line carries
      // the treatment and the net amount for the VAT return.
      const treatment: VatTreatment = inv.vatTreatment ?? 'standard';
      const saleKey: SystemAccountKey = contract
        ? 'contractLiabilities'
        : isDeferred(inv)
          ? 'deferredRevenue'
          : 'revenueService';
      // A credit note reverses part of the sale and its VAT, and lowers the receivable.
      credits.forEach((c) =>
        autoPost({
          key: `creditNote:${c.id}`,
          date: c.date,
          source: 'invoice',
          sourceId: inv.id,
          sourceCode: c.code,
          reference: inv.code,
          memo: `Credit note against ${inv.code} – ${c.reason}`,
          currency: inv.currency,
          lines: [
            dr(saleKey, c.net, {
              projectId: inv.projectId,
              taxBase: c.net,
              vatTreatment: treatment,
              vatSide: 'output'
            }),
            ...(treatment === 'standard' ? [dr('vatOutput', c.vat, { taxBase: c.net, vatTreatment: treatment })] : []),
            cr('receivables', c.total, { projectId: inv.projectId })
          ]
        })
      );
      // A migrated open invoice is already in the opening receivables balance: it posts nothing itself.
      if (inv.migrated) return;
      autoPost({
        key: `invoice:${inv.id}`,
        date: inv.issueDate,
        source: 'invoice',
        sourceId: inv.id,
        sourceCode: inv.code,
        reference: inv.code,
        memo: contract ? 'Invoice issued – billed against the contract' : 'Invoice issued – service',
        currency: inv.currency,
        lines: [
          dr('receivables', total, { projectId: inv.projectId }),
          ...(treatment === 'standard' ? [cr('vatOutput', vat, { taxBase: net, vatTreatment: treatment })] : []),
          cr(saleKey, net, {
            projectId: inv.projectId,
            taxBase: net,
            vatTreatment: treatment,
            vatSide: 'output'
          })
        ]
      });
      // FIN-06: an approved write-off settles the balance to bad debts; the sale and its VAT stay as issued.
      const writeOffs: InvoiceWriteOff[] = [
        ...(inv.writeOff?.earlier ?? []),
        ...(inv.writeOff?.status === 'approved' ? [inv.writeOff] : [])
      ];
      writeOffs.forEach((wo, n) =>
        autoPost({
          key: `writeOff:${inv.id}${n ? `:${n}` : ''}`,
          date: wo.decidedAt ?? wo.requestedAt,
          source: 'invoice',
          sourceId: inv.id,
          sourceCode: inv.code,
          reference: inv.code,
          memo: `Bad debt written off on ${inv.code} – ${wo.reason}`,
          currency: inv.currency,
          lines: [
            dr('badDebts', wo.amount, { projectId: inv.projectId }),
            cr('receivables', wo.amount, { projectId: inv.projectId })
          ]
        })
      );
      postRetention(inv);
      // A voided invoice: its posting and its credit notes' are reversed once; the history stays.
      if (inv.status === 'void') {
        const memo = (code: string) => `Invoice ${inv.code} voided: reverses ${code}`;
        supersede(`invoice:${inv.id}`, `invoice:${inv.id}:void`, memo);
        credits.forEach((c) => supersede(`creditNote:${c.id}`, `creditNote:${c.id}:void`, memo));
      }
    });
}

/** ACC-07: a doubtful-debt provision is the allowance on the books until it is replaced or reversed. */
function postProvisions() {
  [...creditProvisions]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach((p) => {
      autoPost({
        key: `provision:${p.id}`,
        date: p.asOf,
        source: 'provision',
        sourceId: p.id,
        sourceCode: p.code,
        reference: p.code,
        memo: `Doubtful-debt provision ${p.code}`,
        currency: 'AED',
        lines: [dr('doubtfulDebts', p.amount), cr('doubtfulAllowance', p.amount)]
      });
      if (p.status === 'reversed')
        supersede(
          `provision:${p.id}`,
          `provision:${p.id}:reversed`,
          (code) => `Doubtful-debt provision ${p.code} reversed: reverses ${code}`
        );
    });
}

/** FIN-09: what the customer holds back sits on its own account until it is released or settled. */
function postRetention(inv: Invoice) {
  if (!inv.retention) return;
  const account = accountByKey('retentionReceivable').id;
  const own = journalEntries
    .filter((e) => e.sourceKey?.startsWith(`retention:${inv.id}:`))
    .flatMap((e) => e.lines.filter((l) => l.accountId === account));
  const diff = round2((issued(inv) ? retentionHeld(inv) : 0) - own.reduce((s, l) => s + l.debit - l.credit, 0));
  if (Math.abs(diff) < 0.01) return;
  const at = { projectId: inv.projectId };
  const [from, to]: SystemAccountKey[] =
    diff > 0 ? ['receivables', 'retentionReceivable'] : ['retentionReceivable', 'receivables'];
  autoPost({
    key: `retention:${inv.id}:${own.length + 1}`,
    date: nowIso(),
    source: 'invoice',
    sourceId: inv.id,
    sourceCode: inv.code,
    reference: inv.code,
    memo: diff > 0 ? `Retention held on ${inv.code}` : `Retention on ${inv.code} due or settled`,
    currency: inv.currency,
    lines: [dr(to, Math.abs(diff), at), cr(from, Math.abs(diff), at)]
  });
}

/** Money received on a proforma is on its tax invoice once that is issued (unless it had been returned by then). */
function advanceApplied(pay: Payment, inv?: Invoice): boolean {
  if (!inv?.proformaCode || !inv.decidedAt || inv.status === 'pendingApproval') return false;
  const returned = pay.status === 'refunded' ? pay.refund?.decidedAt : pay.cheque?.bouncedAt;
  return !returned || returned > inv.decidedAt;
}

/**
 * Verified receipts (refunds, and cheques that bounced after clearing) move receivables to the bank, or to cash on hand
 * for cash; a card company's fee is a bank charge. Money received before its tax invoice (an advance, or on a proforma)
 * is owed to the customer until it goes on the invoice: that moves no cash (FIN-01, FIN-06).
 */
function postReceipts() {
  payments
    .filter((p) => p.direction === 'in' && (p.status === 'verified' || p.status === 'refunded' || p.cheque?.clearedAt))
    .forEach((pay) => {
      const amount = round2(pay.amount);
      const inv = invoices.find((i) => i.id === pay.invoiceId);
      const cash: SystemAccountKey = pay.method === 'cash' ? 'cashOnHand' : 'bank';
      const into = cash === 'bank' ? onBank(pay.bankAccountId) : {};
      const got = pay.verifiedAt ?? pay.date;
      const early =
        !inv ||
        inv.status === 'proforma' ||
        Boolean(inv.proformaCode && (inv.status === 'pendingApproval' || (inv.decidedAt ?? '') >= got));
      const applied = early && advanceApplied(pay, inv);
      const fee = round2(pay.fee ?? 0);
      const base = {
        source: 'payment' as const,
        sourceId: pay.id,
        sourceCode: pay.code,
        reference: pay.reference || pay.code,
        currency: pay.currency
      };
      autoPost({
        key: `receipt:${pay.id}`,
        date: pay.verifiedAt ?? pay.date,
        source: 'payment',
        sourceId: pay.id,
        sourceCode: pay.code,
        reference: pay.reference || pay.code,
        memo: `Customer payment verified${inv ? ` – ${inv.code}` : ''}`,
        currency: pay.currency,
        lines: [
          dr(cash, round2(amount - fee), into),
          ...(fee > 0 ? [dr('bankCharges', fee)] : []),
          // ACC-07: money for a balance written off before lowers the bad debts; the sale is not counted again.
          cr(pay.recovery ? 'badDebts' : early ? 'customerAdvances' : 'receivables', amount, {
            projectId: inv?.projectId ?? pay.projectId
          })
        ]
      });
      let back = 0;
      (pay.refunds ?? []).forEach((r, n) => {
        const at = r.decidedAt ?? got;
        const asAdvance = early && !(applied && at > (inv?.decidedAt ?? ''));
        if (asAdvance) back = round2(back + r.amount);
        const own = (r.method ?? pay.method) === pay.method;
        autoPost({
          ...base,
          key: `refund:${pay.id}:${n}`,
          date: at,
          memo: `Customer payment refunded in part (${r.voucherCode})`,
          lines: [
            dr(asAdvance ? 'customerAdvances' : 'receivables', r.amount, { projectId: inv?.projectId }),
            own ? cr(cash, r.amount, into) : cr(r.method === 'cash' ? 'cashOnHand' : 'bank', r.amount)
          ]
        });
      });
      const refundMethod = pay.refund?.method ?? pay.method;
      if (pay.status === 'refunded' && !pay.refunds?.length)
        autoPost({
          key: `refund:${pay.id}`,
          date: pay.refund?.decidedAt ?? pay.verifiedAt ?? pay.date,
          source: 'payment',
          sourceId: pay.id,
          sourceCode: pay.code,
          reference: pay.reference || pay.code,
          memo: 'Customer payment refunded',
          currency: pay.currency,
          lines: [
            dr(early && !applied ? 'customerAdvances' : 'receivables', amount, { projectId: inv?.projectId }),
            refundMethod === pay.method
              ? cr(cash, amount, into)
              : cr(refundMethod === 'cash' ? 'cashOnHand' : 'bank', amount)
          ]
        });
      if (inv && applied)
        autoPost({
          ...base,
          key: `advanceApplied:${pay.id}`,
          date: inv.decidedAt ?? got,
          memo: `Advance received, now on ${inv.code}`,
          lines: [
            dr('customerAdvances', round2(amount - back), { projectId: inv.projectId }),
            cr('receivables', round2(amount - back), { projectId: inv.projectId })
          ]
        });
      (pay.allocations ?? []).forEach((a, n) => {
        const on = invoices.find((i) => i.id === a.invoiceId);
        autoPost({
          ...base,
          key: `allocation:${pay.id}:${n}`,
          date: a.at,
          memo: `Customer advance put on ${on?.code ?? ''}`,
          lines: [
            ...(a.amount > 0
              ? [
                  dr('customerAdvances', round2(a.amount)),
                  cr('receivables', round2(a.amount), { projectId: on?.projectId })
                ]
              : [
                  dr('receivables', round2(-a.amount), { projectId: on?.projectId }),
                  cr('customerAdvances', round2(-a.amount))
                ])
          ]
        });
      });
      if (pay.status === 'failed' && pay.cheque?.bouncedAt) {
        const memo = (code: string) => `Cheque ${pay.cheque?.number ?? ''} bounced: reverses ${code}`;
        ['receipt', 'advanceApplied', 'allocation'].forEach((kind) =>
          supersede(`${kind}:${pay.id}`, `${kind}:${pay.id}:bounced`, memo)
        );
      }
    });
  // Invoices marked settled without a payment record (older AMC billing): the receipt is still booked.
  invoices.forEach((inv) => {
    const verified = payments
      .filter((p) => p.invoiceId === inv.id && p.status === 'verified' && !p.recovery)
      .reduce((s, p) => s + p.amount - refundedOf(p), 0);
    const allocated = payments
      .flatMap((p) => p.allocations ?? [])
      .filter((a) => a.invoiceId === inv.id)
      .reduce((s, a) => s + a.amount, 0);
    const gap = inv.paid - verified - allocated;
    if (gap > 0.01 && issued(inv) && !inv.migrated)
      autoPost({
        key: `settled:${inv.id}`,
        date: inv.dueDate < nowIso() ? inv.dueDate : inv.issueDate,
        source: 'payment',
        sourceId: inv.id,
        sourceCode: inv.code,
        reference: inv.code,
        memo: 'Settlement recorded on the invoice',
        currency: inv.currency,
        lines: [dr('bank', round2(gap)), cr('receivables', round2(gap), { projectId: inv.projectId })]
      });
  });
}

/**
 * A source document corrected after it posted: its earlier automatic entries (key `base` or `base:…`, other than
 * `current`) are reversed once, so only the corrected posting counts.
 */
function supersede(base: string, current: string, memo?: (code: string) => string) {
  journalEntries
    .filter(
      (e) =>
        (e.sourceKey === base || e.sourceKey?.startsWith(`${base}:`)) &&
        e.sourceKey !== current &&
        e.status === 'posted' &&
        !e.reversedBy &&
        !e.reversalOf
    )
    .forEach((original) => {
      const reversal = autoPost({
        key: `supersede:${original.id}`,
        date: nowIso(),
        source: 'reversal',
        sourceId: original.sourceId,
        sourceCode: original.sourceCode ?? original.code,
        reference: original.code,
        memo: memo ? memo(original.code) : `Correction: reverses ${original.code}`,
        currency: original.currency,
        lines: original.lines.map((l): LineInput => ({
          accountId: l.accountId,
          debit: l.credit,
          credit: l.debit,
          memo: l.memo,
          projectId: l.projectId,
          taxBase: l.taxBase,
          vatTreatment: l.vatTreatment,
          vatSide: l.vatSide
        }))
      });
      if (!reversal) return;
      reversal.reversalOf = original.id;
      original.reversedBy = reversal.id;
    });
}

function postBills() {
  bills.forEach((bill) => {
    // A migrated open bill is already in the opening payables: it posts nothing itself.
    if (bill.migrated) return;
    // PRC-05: an invoice with a line outside the match tolerance waits for management before it posts.
    if (billHoldsPosting(bill)) return;
    // A corrected bill (revision) reverses its earlier posting and posts again under a new key.
    const key = bill.revision ? `bill:${bill.id}:r${bill.revision}` : `bill:${bill.id}`;
    if (bill.revision) supersede(`bill:${bill.id}`, key);
    const notes = bill.debitNotes ?? [];
    // The bill posts as received: a voided amount, and debit notes already taken off it, are added back here.
    const amount = round2((bill.voided ? bill.voided.amount : bill.amount) + notes.reduce((s, n) => s + n.total, 0));
    // Supplier bills are in AED; a standard-rated bill has 5% UAE VAT included, any other treatment has none.
    const treatment: BillVatTreatment = bill.vatTreatment ?? 'standard';
    const rate = accountingSettings.vatRate;
    const vat = treatment === 'standard' ? round2((amount * rate) / (100 + rate)) : 0;
    // PRC-05: an import under the reverse charge carries no VAT from the supplier; we self-assess it at the standard
    // rate, as recoverable input VAT and as output VAT due, net zero.
    const reverse = treatment === 'reverseCharge';
    const selfVat = (base: number) => (reverse ? round2((base * rate) / 100) : 0);
    // A purchase-order bill clears the goods received (an older one was stock itself); other bills are project site expenses.
    // A fixed asset bought on the bill is capitalised in its asset account.
    const asset = bill.fixedAssetId ? fixedAssets.find((a) => a.assetId === bill.fixedAssetId) : undefined;
    const debitKey: SystemAccountKey = asset
      ? (asset.costAccount ?? 'fixedAssets')
      : bill.poId
        ? bill.invoiceNo
          ? 'grni'
          : 'inventory'
        : bill.projectId
          ? 'projectSiteExpenses'
          : 'generalExpenses';
    autoPost({
      key,
      date: bill.issueDate,
      source: 'bill',
      sourceId: bill.id,
      sourceCode: bill.code,
      reference: bill.poCode,
      memo: `Supplier bill for ${bill.poCode}${bill.fx ? ` (${bill.fx.currency} ${bill.fx.amount} at ${bill.fx.rate})` : ''}`,
      currency: bill.currency,
      lines: [
        dr(debitKey, round2(amount - vat), {
          projectId: bill.poId || asset ? undefined : bill.projectId || undefined,
          taxBase: round2(amount - vat),
          vatTreatment: treatment,
          vatSide: 'input'
        }),
        dr('vatInput', round2(vat + selfVat(amount - vat)), { taxBase: round2(amount - vat), vatTreatment: treatment }),
        ...(reverse
          ? [cr('vatOutput', selfVat(amount - vat), { taxBase: round2(amount - vat), vatTreatment: treatment })]
          : []),
        cr('payables', amount)
      ]
    });
    // Goods returned to the supplier: the payable, the stock and the input VAT go down.
    notes.forEach((n) =>
      autoPost({
        key: `bill:${bill.id}:dn:${n.id}`,
        date: n.date,
        source: 'bill',
        sourceId: bill.id,
        sourceCode: n.code,
        reference: n.returnCode,
        memo: `Debit note against ${bill.code} – ${n.reason}`,
        currency: bill.currency,
        lines: [
          dr('payables', n.total),
          cr(debitKey, n.net, { taxBase: n.net, vatTreatment: treatment, vatSide: 'input' }),
          cr('vatInput', round2(n.vat + selfVat(n.net)), { taxBase: n.net, vatTreatment: treatment }),
          ...(reverse ? [dr('vatOutput', selfVat(n.net), { taxBase: n.net, vatTreatment: treatment })] : [])
        ]
      })
    );
    // A voided bill: every posting of it (and of its debit notes) is reversed once; the history stays.
    if (bill.voided)
      supersede(`bill:${bill.id}`, `bill:${bill.id}:void`, (code) => `Bill ${bill.code} voided: reverses ${code}`);
  });
  payments
    .filter((p) => p.direction === 'out' && p.status === 'recorded')
    .forEach((pay) => {
      const amount = round2(pay.amount);
      // NFR-02: a foreign payment clears the bill at its booked rate; the rest is a realised exchange difference.
      const cleared = round2(pay.fx?.cleared ?? amount);
      const difference = round2(amount - cleared);
      autoPost({
        key: `supplierPayment:${pay.id}`,
        date: pay.date,
        source: 'payment',
        sourceId: pay.id,
        sourceCode: pay.code,
        reference: pay.reference || pay.code,
        memo: `Supplier payment executed by Accounts after GM approval${pay.fx ? ` (${pay.fx.currency} ${pay.fx.amount} at ${pay.fx.rate})` : ''}`,
        currency: pay.currency,
        lines: [
          dr('payables', cleared),
          cr('bank', amount, onBank(pay.bankAccountId)),
          ...(difference > 0 ? [dr('fxDifferences', difference)] : []),
          ...(difference < 0 ? [cr('fxDifferences', -difference)] : [])
        ]
      });
    });
}

function postPettyCash() {
  pettyCash
    .filter((p) => p.status === 'approved')
    .forEach((row) => {
      const amount = round2(row.amount);
      const vat = round2(row.vat ?? 0);
      const net = round2(amount - vat);
      const tax = { taxBase: net, vatTreatment: 'standard' as const };
      const onProject = Boolean(row.projectId);
      autoPost({
        key: `petty:${row.id}`,
        date: row.date,
        source: 'pettyCash',
        sourceId: row.id,
        sourceCode: row.code,
        reference: row.code,
        memo: row.description.en,
        currency: 'AED',
        lines: [
          dr(onProject ? 'projectSiteExpenses' : pettyAccount(row.category.en), net, {
            projectId: row.projectId,
            ...(vat > 0 ? { ...tax, vatSide: 'input' as const } : {})
          }),
          ...(vat > 0 ? [dr('vatInput', vat, tax)] : []),
          cr('pettyCash', amount)
        ]
      });
    });
}

/** ACC-06: where an advance or a claim is paid from (or cash comes back to). */
const expenseCash = (method: ExpenseMoneyMethod, bankAccountId: string | undefined, side: typeof dr, amount: number) =>
  method === 'pettyCash'
    ? side('pettyCash', amount)
    : method === 'cash'
      ? side('cashOnHand', amount)
      : side('bank', amount, onBank(bankAccountId));

/** The expense of each line, net of the VAT a tax receipt recovers (same accounts as petty cash). */
const expenseLines = (lines: ExpenseLine[]): LineInput[] =>
  lines.flatMap((l) => {
    const vat = round2(l.vat);
    const net = round2(l.amount - vat);
    const tax = { taxBase: net, vatTreatment: 'standard' as const };
    return [
      dr(l.projectId ? 'projectSiteExpenses' : pettyAccount(l.category.en), net, {
        projectId: l.projectId,
        ...(vat > 0 ? { ...tax, vatSide: 'input' as const } : {})
      }),
      ...(vat > 0 ? [dr('vatInput', vat, tax)] : [])
    ];
  });

/**
 * ACC-06: an advance paid out is the employee's to account for (Dr employee advances), not an expense; each accepted
 * settlement turns receipts into expenses and cash returned back into cash. A claim is reimbursed as its expenses.
 */
function postAdvancesAndClaims() {
  cashAdvances.forEach((a) => {
    const base = { source: 'pettyCash' as const, sourceId: a.id, sourceCode: a.code, currency: 'AED' as const };
    if (a.issue)
      autoPost({
        ...base,
        key: `advance:${a.id}`,
        date: a.issue.date,
        reference: a.issue.reference,
        memo: `Cash advance issued – ${a.employeeId}`,
        lines: [dr('employeeAdvances', a.amount), expenseCash(a.issue.method, a.issue.bankAccountId, cr, a.amount)]
      });
    a.settlements
      .filter((s) => s.status === 'accepted')
      .forEach((s) => {
        const total = round2(s.lines.reduce((t, l) => t + l.amount, 0) + s.returned);
        autoPost({
          ...base,
          key: `advanceSettle:${a.id}:${s.id}`,
          date: s.reviewedAt ?? s.at,
          reference: a.code,
          memo: `Cash advance settled – ${a.employeeId}`,
          lines: [
            ...expenseLines(s.lines),
            ...(s.returned > 0 ? [expenseCash(s.returnMethod ?? 'cash', undefined, dr, s.returned)] : []),
            cr('employeeAdvances', total)
          ]
        });
      });
  });
  expenseClaims
    .filter((c) => c.status === 'paid' && c.payment)
    .forEach((c) =>
      autoPost({
        key: `claim:${c.id}`,
        date: c.payment!.date,
        source: 'pettyCash',
        sourceId: c.id,
        sourceCode: c.code,
        reference: c.payment!.reference,
        memo: `Expense claim reimbursed – ${c.employeeId}`,
        currency: 'AED',
        lines: [...expenseLines(c.lines), expenseCash(c.payment!.method, c.payment!.bankAccountId, cr, c.total)]
      })
    );
}

/**
 * A payroll is owed once approved and paid by its batches (a cheque when it clears); older runs were booked when paid.
 * A loan to staff is an asset until payroll or the employee repays it.
 */
function postPayroll() {
  const cash = (method: string, bankAccountId: string | undefined, side: typeof dr, amount: number) =>
    method === 'cash' ? side('cashOnHand', amount) : side('bank', amount, onBank(bankAccountId));
  payrollRuns
    .filter((r) => r.status === 'paid' || r.status === 'approved')
    .forEach((run) => {
      const lines = linesOf(run);
      const net = round2(lines.reduce((s, l) => s + l.net, 0));
      const loans = round2(
        lines
          .flatMap((l) => l.items ?? [])
          .filter((i) => i.kind === 'loan')
          .reduce((s, i) => s + i.amount, 0)
      );
      const code = `PAYROLL-${run.month}${run.kind && run.kind !== 'monthly' ? `-${run.kind}` : ''}`;
      const base = {
        source: 'payroll' as const,
        sourceId: run.id,
        sourceCode: code,
        reference: code,
        currency: 'AED' as const
      };
      const end = new Date(Date.UTC(Number(run.month.slice(0, 4)), Number(run.month.slice(5, 7)), 0)).toISOString();
      if (run.accrued)
        autoPost({
          ...base,
          key: `payrollAccrual:${run.id}`,
          date: run.approvedAt && run.approvedAt < end ? run.approvedAt : end,
          memo: `Payroll ${run.month} – approved`,
          lines: [dr('salaries', net + loans), cr('salariesPayable', net), cr('employeeLoans', loans)]
        });
      if (run.status === 'paid' && !run.payments?.length)
        autoPost({
          ...base,
          key: `payroll:${run.id}`,
          date: run.paidAt ?? `${run.month}-28`,
          memo: `Payroll ${run.month} – approved by HR, posted by Accounts`,
          lines: [dr(run.accrued ? 'salariesPayable' : 'salaries', net), cr('bank', net)]
        });
      (run.payments ?? [])
        .filter((p) => p.status === 'paid')
        .forEach((p) =>
          autoPost({
            ...base,
            key: `payrollPayment:${p.id}`,
            date: p.clearedAt ?? p.date,
            reference: p.reference,
            memo: `Payroll ${run.month} – paid by ${p.method}`,
            lines: [dr('salariesPayable', p.total), cash(p.method, p.bankAccountId, cr, p.total)]
          })
        );
    });
  employeeLoans.forEach((loan) => {
    const out = loan.disbursed;
    if (!out) return;
    const base = { source: 'payroll' as const, sourceId: loan.id, sourceCode: 'LOAN', currency: 'AED' as const };
    autoPost({
      ...base,
      key: `loan:${loan.id}`,
      date: out.date,
      reference: out.reference,
      memo: `Employee loan paid – ${loan.employeeId}`,
      lines: [dr('employeeLoans', loan.amount), cash(out.method, out.bankAccountId, cr, loan.amount)]
    });
    loan.repayments.forEach((r) =>
      autoPost({
        ...base,
        key: `loanRepaid:${loan.id}:${r.id}`,
        date: r.date,
        reference: r.reference,
        memo: `Employee loan repaid – ${loan.employeeId}`,
        lines: [cash(r.method, r.bankAccountId, dr, r.amount), cr('employeeLoans', r.amount)]
      })
    );
  });
}

/** GRNI: goods join the stock when they arrive, and leave it when they go back, whenever the invoice comes. */
function postGoods() {
  goodsReceipts.forEach((g) => {
    if (!g.value) return;
    autoPost({
      key: `grn:${g.id}`,
      date: g.date,
      source: 'stock',
      sourceId: g.id,
      sourceCode: g.code,
      reference: g.code,
      memo: 'Goods received, not invoiced yet',
      currency: 'AED',
      lines: [dr('inventory', g.value), cr('grni', g.value)]
    });
  });
  supplierReturns.forEach((r) => {
    if (r.status !== 'approved' || !r.netValue) return;
    autoPost({
      key: `supplierReturn:${r.id}`,
      date: r.decidedAt ?? r.requestedAt,
      source: 'stock',
      sourceId: r.id,
      sourceCode: r.code,
      reference: r.code,
      memo: 'Goods returned to the supplier',
      currency: 'AED',
      lines: [dr('grni', r.netValue), cr('inventory', r.netValue)]
    });
  });
}

function postStock() {
  postGoods();
  // Straight to site: not stock, so it waits for the supplier's invoice; an older bill put it in stock.
  const old = new Set(bills.filter((b) => b.poId && !b.invoiceNo).map((b) => b.poCode));
  const clears = (cp: (typeof costPostings)[number]) => cp.sourceType === 'directToSite' && !old.has(cp.sourceCode);
  costPostings.forEach((cp) => {
    const amount = round2(Math.abs(cp.amount));
    const issue = cp.amount >= 0;
    // PRC-01: a cost centre's share of a split purchase is an expense of that centre, not a project cost.
    const charged = (debit: number, credit: number) =>
      cp.costCentre
        ? (debit ? dr : cr)('generalExpenses', debit || credit, { costCentre: cp.costCentre })
        : (debit ? dr : cr)('projectMaterials', debit || credit, { projectId: cp.projectId || undefined });
    autoPost({
      key: `cost:${cp.id}`,
      date: cp.date,
      source: 'stock',
      sourceId: cp.id,
      sourceCode: cp.sourceCode,
      reference: cp.sourceCode,
      memo: cp.costCentre
        ? `Materials charged to cost centre ${cp.costCentre}`
        : issue
          ? 'Materials issued to the project'
          : 'Materials returned from the project',
      currency: cp.currency,
      lines: issue
        ? [charged(amount, 0), cr(clears(cp) ? 'grni' : 'inventory', amount)]
        : [dr('inventory', amount), charged(0, amount)]
    });
  });
  stockMovements
    .filter((m) => m.kind === 'out' && m.projectId)
    .forEach((m) => {
      // At the movement's own cost (B6); older rows without one fall back to today's cost.
      const unitCost = m.unitCost ?? inventory.find((i) => i.id === m.itemId)?.unitCost;
      if (unitCost === undefined) return;
      const amount = round2(Math.abs(m.qty) * unitCost);
      autoPost({
        key: `move:${m.id}`,
        date: m.date,
        source: 'stock',
        sourceId: m.id,
        sourceCode: m.code,
        reference: m.ref,
        memo: 'Stock issued to the project',
        currency: 'AED',
        lines: [dr('projectMaterials', amount, { projectId: m.projectId }), cr('inventory', amount)]
      });
    });
}

/**
 * Approved stock counts: the difference at unit cost. A gain is Dr inventory / Cr stock count gains; a loss is
 * Dr stock count losses / Cr inventory. Posted once per count, with the count code as the reference.
 */
function postStockCounts() {
  stockAdjustments
    .filter((a) => a.status === 'approved' && a.value)
    .forEach((a) => {
      const amount = round2(Math.abs(a.value ?? 0));
      const entry = autoPost({
        key: `stockCount:${a.id}`,
        date: a.decidedAt ?? a.requestedAt,
        source: 'stock',
        sourceId: a.id,
        sourceCode: a.code,
        reference: a.code,
        memo: `Stock count ${a.code}: ${a.countedQty - a.bookQty > 0 ? 'gain' : 'loss'} at unit cost – ${a.reason}`,
        currency: 'AED',
        lines:
          (a.value ?? 0) > 0
            ? [dr('inventory', amount), cr('stockGain', amount)]
            : [dr('stockLoss', amount), cr('inventory', amount)]
      });
      if (entry) a.entryCode = entry.code;
    });
}

/**
 * Direct labour booked to a project: moved from salaries (paid through payroll) into the project's cost of sales.
 * No cash moves, so the books stay balanced and the company total is unchanged.
 */
function postLabor() {
  // Timesheet hours post once the Project Manager approves them; submitted and rejected hours stay out.
  laborCosts.forEach((row) => {
    if (row.status && row.status !== 'posted') return;
    const amount = round2(row.amount);
    autoPost({
      key: `labor:${row.id}`,
      date: row.date,
      source: 'labor',
      sourceId: row.id,
      sourceCode: row.code,
      reference: row.sourceCode ?? row.code,
      memo: `Direct labour ${row.hours} h × ${row.rate} – absorbed into the project`,
      currency: 'AED',
      lines: [dr('projectLabor', amount, { projectId: row.projectId }), cr('salaries', amount)]
    });
  });
}

/** The revenue account of each kind of contracting job. */
const revenueKeyByType: Record<ProjectType, SystemAccountKey> = {
  construction: 'revenueConstruction',
  fitout: 'revenueFitout',
  infrastructure: 'revenueInfrastructure'
};
/** Revenue by the kind of job. Older projects have no type set, so it is read from their trades. */
const revenueKey = (p: (typeof projects)[number]): SystemAccountKey =>
  revenueKeyByType[p.projectType ?? projectTypeFromSystems(p.systems)];
const revenueAccountIds = () => new Set(accounts.filter((a) => a.type === 'revenue').map((a) => a.id));

/** Revenue the policy says is earned on a project so far, in AED. */
function revenueTarget(p: (typeof projects)[number], policy: RevenuePolicy): number {
  if (policy === 'completion') return p.status === 'completed' ? round2(p.value) : 0;
  if (policy === 'billing')
    return round2(
      invoices
        .filter((i) => i.projectId === p.id && i.kind !== 'amc' && i.kind !== 'service' && issued(i))
        .reduce((s, i) => s + round2(i.net), 0)
    );
  return round2(recognizedRevenue(p));
}

/**
 * Moves contract revenue from contract liabilities to revenue as the policy allows. Contract value alone is never
 * revenue. Each run posts only the change since the last one, so it is safe to run on every read.
 */
function recognizeRevenue() {
  const revenueIds = revenueAccountIds();
  projects.forEach((p) => {
    const own = journalEntries.filter((e) => e.status === 'posted' && e.source === 'revenue' && e.sourceId === p.id);
    const done = round2(
      own
        .flatMap((e) => e.lines)
        .filter((l) => revenueIds.has(l.accountId))
        .reduce((s, l) => s + l.credit - l.debit, 0)
    );
    const diff = round2(revenueTarget(p, accountingSettings.revenuePolicy) - done);
    if (Math.abs(diff) < 0.01) return;
    const amount = Math.abs(diff);
    autoPost({
      key: `revenue:${p.id}:${own.length + 1}`,
      date: today(),
      source: 'revenue',
      sourceId: p.id,
      sourceCode: p.code,
      reference: p.code,
      memo: `Revenue recognised (${accountingSettings.revenuePolicy} policy)`,
      currency: p.currency,
      lines:
        diff > 0
          ? [dr('contractLiabilities', amount, { projectId: p.id }), cr(revenueKey(p), amount, { projectId: p.id })]
          : [dr(revenueKey(p), amount, { projectId: p.id }), cr('contractLiabilities', amount, { projectId: p.id })]
    });
  });
}

let seeded = false;

/** Opening balances, a few manual entries, and older periods closed, the first time the books are read. */
function seedBooks() {
  seeded = true;
  const stock = round2(
    inventory.reduce((s, item) => s + round2(Object.values(item.stock).reduce((a, b) => a + b, 0) * item.unitCost), 0)
  );
  const assets = round2(2_500_000 + 30_000 + 15_000 + stock + 240_000 - 60_000);
  autoPost({
    key: 'opening',
    date: BOOKS_START,
    source: 'opening',
    sourceCode: 'OPENING',
    reference: 'OPENING',
    memo: 'Opening balances',
    currency: 'AED',
    lines: [
      dr('bank', 2_500_000),
      dr('pettyCash', 30_000),
      dr('cashOnHand', 15_000),
      dr('inventory', stock),
      dr('fixedAssets', 240_000),
      cr('accumulatedDepreciation', 60_000),
      cr('shareCapital', 1_000_000),
      cr('retainedEarnings', round2(assets - 1_000_000))
    ]
  });
}

function seedManualEntries() {
  const rent = accounts.find((a) => a.code === '6200')!;
  const accrued = accounts.find((a) => a.code === '2120')!;
  const monthsAgo = (n: number) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - n);
    return d.toISOString().slice(0, 10);
  };
  const rentEntry = createEntry(
    {
      date: monthsAgo(1),
      reference: 'RENT-DXB',
      memo: 'Dubai office and store rent',
      lines: [
        { accountId: rent.id, debit: 18_000, credit: 0 },
        { accountId: accountByKey('bank').id, debit: 0, credit: 18_000 }
      ]
    },
    'emp-13'
  );
  postEntry(rentEntry.id, 'emp-13');
  const wrong = createEntry(
    {
      date: monthsAgo(1),
      reference: 'FUEL-CARD',
      memo: 'Fuel card top-up (posted to the wrong account)',
      lines: [
        { accountId: accountByKey('hospitality').id, debit: 1_250, credit: 0 },
        { accountId: accountByKey('bank').id, debit: 0, credit: 1_250 }
      ]
    },
    'emp-13'
  );
  postEntry(wrong.id, 'emp-13');
  reverseEntry(wrong.id, 'emp-13', monthsAgo(0), 'Wrong account – reposted to fuel and transport');
  createEntry(
    {
      date: today(),
      reference: 'ACCR-UTIL',
      memo: 'Utilities accrual for the month',
      lines: [
        { accountId: accountByKey('generalExpenses').id, debit: 3_400, credit: 0 },
        { accountId: accrued.id, debit: 0, credit: 3_400 }
      ]
    },
    'emp-13'
  );
  // Periods more than two months back are closed.
  const cutoff = monthsAgo(3).slice(0, 7);
  listPeriods()
    .filter((p) => p.id <= cutoff)
    .forEach((p) => accountingPeriods.push({ id: p.id, closed: true, closedBy: 'emp-13', closedAt: nowIso() }));
}

/**
 * Brings the ledger up to date with every source document. Runs on each read, the way a posting service would
 * react to events on a server; every document event posts exactly once.
 */
export function syncLedger() {
  if (!seeded) seedBooks();
  postInvoices();
  postProvisions();
  postReceipts();
  postBills();
  postPettyCash();
  postAdvancesAndClaims();
  postPayroll();
  postStock();
  postStockCounts();
  postLabor();
  recognizeRevenue();
  recognizeAmcRevenue();
  if (!manualSeeded) {
    manualSeeded = true;
    seedManualEntries();
  }
}
let manualSeeded = false;

/* ---------- chart of accounts ---------- */

export interface AccountInput {
  code: string;
  nameEn: string;
  nameAr: string;
  type: AccountType;
  parentId?: string;
  isHeader: boolean;
}

const hasLines = (accountId: string) => journalEntries.some((e) => e.lines.some((l) => l.accountId === accountId));

export function createAccount(input: AccountInput, actorId: string): Account {
  if (accounts.some((a) => a.code === input.code)) throw new Error('acct.err.codeTaken');
  const parent = input.parentId ? accountOf(input.parentId) : undefined;
  if (parent && (!parent.isHeader || parent.type !== input.type)) throw new Error('acct.err.parentType');
  const account: Account = {
    id: `acc-${input.code}`,
    code: input.code,
    name: { en: input.nameEn.trim(), ar: input.nameAr.trim() },
    type: input.type,
    normal: input.type === 'asset' || input.type === 'expense' ? 'debit' : 'credit',
    parentId: parent?.id,
    isHeader: input.isHeader,
    active: true,
    ...(input.type === 'expense' && parent?.statement ? { statement: parent.statement } : {})
  };
  accounts.push(account);
  accounts.sort((a, b) => a.code.localeCompare(b.code));
  audit(actorId, { en: `added account ${account.code}`, ar: `أضاف الحساب ${account.code}` }, account.code);
  return account;
}

export function renameAccount(id: string, nameEn: string, nameAr: string, actorId: string): Account {
  const account = accountOf(id);
  account.name = { en: nameEn.trim(), ar: nameAr.trim() };
  audit(actorId, { en: `renamed account ${account.code}`, ar: `غيّر اسم الحساب ${account.code}` }, account.code);
  return account;
}

/** T-38: posting accounts the system never posts to by itself, with no word on how they are used. */
export const unmappedAccounts = (): Account[] =>
  accounts
    .filter((a) => !a.isHeader && a.active && !a.systemKey && !a.usage && !a.bank)
    .sort((a, b) => a.code.localeCompare(b.code));

/** T-38: how an account no automatic posting uses is used (by journal) or why it stays unused; undefined clears it. */
export function setAccountUsage(id: string, usage: AccountUsage | undefined, actorId: string): Account {
  const account = accountOf(id);
  if (account.systemKey || account.isHeader) throw new Error('acct.err.usageSystem');
  if (usage && usage.reason.trim().length < 3) throw new Error('acct.err.usageReason');
  if (usage) account.usage = { kind: usage.kind, reason: usage.reason.trim() };
  else delete account.usage;
  audit(
    actorId,
    {
      en: `set how account ${account.code} is used: ${usage?.kind ?? 'not set'}`,
      ar: `حدّد استخدام الحساب ${account.code}: ${usage?.kind ?? 'غير محدد'}`
    },
    account.code
  );
  return account;
}

/** UAE-02: the share of an expense account that is not deductible for Corporate Tax (0 makes it fully deductible). */
export function setAccountCorporateTax(id: string, disallowedPercent: number, actorId: string): Account {
  const account = accountOf(id);
  if (account.type !== 'expense' || account.isHeader) throw new Error('acct.err.ctExpenseOnly');
  const error = corporateTaxError(disallowedPercent);
  if (error) throw new Error(error);
  const percent = round2(disallowedPercent);
  if (percent > 0) account.ctDisallowedPercent = percent;
  else delete account.ctDisallowedPercent;
  audit(
    actorId,
    {
      en: `set the corporate tax treatment of account ${account.code} to ${percent}% non-deductible`,
      ar: `جعل ${percent}% من الحساب ${account.code} غير قابل للخصم من ضريبة الشركات`
    },
    account.code
  );
  return account;
}

/** ACC-EXT-01: where an expense account shows on the profit and loss; the accounts under a header follow it. */
export function setAccountStatement(id: string, statement: ExpenseStatement | undefined, actorId: string): Account {
  const account = accountOf(id);
  if (account.type !== 'expense') throw new Error('acct.err.statementExpenseOnly');
  const apply = (a: Account) => {
    a.statement = statement;
    accounts.filter((c) => c.parentId === a.id).forEach(apply);
  };
  apply(account);
  const shown = statement ?? 'operating';
  audit(
    actorId,
    {
      en: `showed account ${account.code} under ${shown} on the profit and loss`,
      ar: `نقل الحساب ${account.code} إلى بند ${shown} في قائمة الدخل`
    },
    account.code
  );
  return account;
}

export function setAccountActive(id: string, active: boolean, actorId: string): Account {
  const account = accountOf(id);
  if (!active && account.systemKey) throw new Error('acct.err.systemAccount');
  account.active = active;
  audit(
    actorId,
    active
      ? { en: `reactivated account ${account.code}`, ar: `أعاد تفعيل الحساب ${account.code}` }
      : { en: `deactivated account ${account.code}`, ar: `أوقف الحساب ${account.code}` },
    account.code
  );
  return account;
}

/** Only an unused account can be deleted; one with postings is deactivated instead. */
export function deleteAccount(id: string, actorId: string) {
  const account = accountOf(id);
  if (account.systemKey) throw new Error('acct.err.systemAccount');
  if (hasLines(id)) throw new Error('acct.err.hasPostings');
  if (accounts.some((a) => a.parentId === id)) throw new Error('acct.err.hasChildren');
  accounts.splice(accounts.indexOf(account), 1);
  audit(actorId, { en: `deleted account ${account.code}`, ar: `حذف الحساب ${account.code}` }, account.code);
}

/** Accounts with whether each has postings, for the tree. */
export const listAccounts = () => accounts.map((a) => ({ ...a, used: hasLines(a.id) }));

/* ---------- reports ---------- */

export interface ReportFilter {
  from?: string;
  to?: string;
  projectId?: string;
}

export const postedLines = ({ from, to, projectId }: ReportFilter = {}) =>
  journalEntries
    .filter((e) => e.status === 'posted' && (!from || e.date >= from) && (!to || e.date <= to))
    .flatMap((e) => e.lines.filter((l) => !projectId || l.projectId === projectId).map((line) => ({ entry: e, line })));

const signed = (account: Account, debit: number, credit: number) =>
  account.normal === 'debit' ? debit - credit : credit - debit;

const dayBefore = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

export function ledger(accountId: string, filter: ReportFilter = {}): LedgerReport {
  const account = accountOf(accountId);
  const opening = filter.from
    ? round2(
        postedLines({ to: dayBefore(filter.from), projectId: filter.projectId })
          .filter(({ line }) => line.accountId === accountId)
          .reduce((s, { line }) => s + signed(account, line.debit, line.credit), 0)
      )
    : 0;
  let running = opening;
  const rows = postedLines(filter)
    .filter(({ line }) => line.accountId === accountId)
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.code.localeCompare(b.entry.code))
    .map(({ entry, line }) => {
      running = round2(running + signed(account, line.debit, line.credit));
      return {
        entryId: entry.id,
        entryCode: entry.code,
        lineId: line.id,
        date: entry.date,
        reference: entry.reference,
        memo: line.memo ?? entry.memo,
        source: entry.source,
        sourceId: entry.sourceId,
        sourceCode: entry.sourceCode,
        projectId: line.projectId,
        debit: line.debit,
        credit: line.credit,
        balance: running
      };
    });
  return { account, opening, rows, closing: running };
}

export function trialBalance(filter: ReportFilter = {}): TrialBalance & { periodDebit: number; periodCredit: number } {
  const before = filter.from ? postedLines({ to: dayBefore(filter.from), projectId: filter.projectId }) : [];
  const within = postedLines(filter);
  const rows = accounts
    .filter((a) => !a.isHeader)
    .map((a) => {
      const opening = round2(
        before.filter(({ line }) => line.accountId === a.id).reduce((s, { line }) => s + line.debit - line.credit, 0)
      );
      const own = within.filter(({ line }) => line.accountId === a.id);
      const debit = round2(own.reduce((s, { line }) => s + line.debit, 0));
      const credit = round2(own.reduce((s, { line }) => s + line.credit, 0));
      return {
        accountId: a.id,
        code: a.code,
        name: a.name,
        type: a.type,
        opening,
        debit,
        credit,
        closing: round2(opening + debit - credit)
      };
    })
    .filter((r) => r.opening !== 0 || r.debit !== 0 || r.credit !== 0);
  const totalDebit = round2(rows.reduce((s, r) => s + Math.max(r.closing, 0), 0));
  const totalCredit = round2(rows.reduce((s, r) => s + Math.max(-r.closing, 0), 0));
  return {
    rows,
    totalDebit,
    totalCredit,
    difference: round2(totalDebit - totalCredit),
    periodDebit: round2(rows.reduce((s, r) => s + r.debit, 0)),
    periodCredit: round2(rows.reduce((s, r) => s + r.credit, 0))
  };
}

function section(
  key: string,
  filter: (a: Account) => boolean,
  lines: ReturnType<typeof postedLines>,
  sign: 1 | -1,
  budget?: Map<string, number>
): StatementSection {
  const rows = accounts
    .filter((a) => !a.isHeader && filter(a))
    .map((a) => ({
      accountId: a.id,
      code: a.code,
      name: a.name,
      amount: round2(
        sign *
          lines.filter(({ line }) => line.accountId === a.id).reduce((s, { line }) => s + line.debit - line.credit, 0)
      )
    }))
    .filter((r) => r.amount !== 0 || (budget?.get(r.accountId) ?? 0) !== 0);
  const total = round2(rows.reduce((s, r) => s + r.amount, 0));
  if (!budget) return { key, rows, total };
  // ACC-01: each row and the section against the approved budget (budgets.ts).
  const compared = rows.map((r) => ({ ...r, ...compareBudget(r.amount, budget.get(r.accountId) ?? 0) }));
  return {
    key,
    rows: compared,
    total,
    ...compareBudget(total, round2(compared.reduce((s, r) => s + r.budget, 0)))
  };
}

export function balanceSheet(asOf = today(), projectId?: string): BalanceSheet {
  const lines = postedLines({ to: asOf, projectId });
  const assets = section('assets', (a) => a.type === 'asset', lines, 1);
  const liabilities = section('liabilities', (a) => a.type === 'liability', lines, -1);
  const equity = section('equity', (a) => a.type === 'equity', lines, -1);
  const revenue = section('revenue', (a) => a.type === 'revenue', lines, -1).total;
  const expenses = section('expenses', (a) => a.type === 'expense', lines, 1).total;
  const currentEarnings = round2(revenue - expenses);
  return {
    asOf,
    assets,
    liabilities,
    equity,
    currentEarnings,
    difference: round2(assets.total - liabilities.total - equity.total - currentEarnings)
  };
}

/** ACC-02: revenue and expenses by day as posted, for the dashboard; only these projects' when given. */
export function resultByDay(projectIds?: ReadonlySet<string>): BookRow[] {
  syncLedger();
  const typeOf = new Map(accounts.map((a) => [a.id, a.type]));
  return journalEntries
    .filter((e) => e.status === 'posted' && e.source !== 'yearClose')
    .flatMap((e) =>
      e.lines.flatMap((l): BookRow[] => {
        const type = typeOf.get(l.accountId);
        if (type !== 'revenue' && type !== 'expense') return [];
        if (projectIds && !projectIds.has(l.projectId ?? '')) return [];
        const net = l.debit - l.credit;
        return [{ date: e.date.slice(0, 10), type, amount: type === 'revenue' ? -net : net }];
      })
    );
}

/**
 * ACC-01: with a cost centre only its lines. Without a project, every row and section also carries the approved
 * budget of the period (budgetForPeriod), the variance (actual less budget) and the variance percent of the budget;
 * accounts with a budget and nothing posted show too.
 */
/**
 * One project's budget by account, for its profit and loss (the backend's ReportService::projectBudget): the contract
 * value on its revenue account (construction, fit-out or infrastructure, by its type), and the cost baseline (the estimate
 * on older records without one) on the project cost accounts: material, labour, and subcontract and other on site
 * expenses together with the approved changes, the way the project's costing reads them.
 */
export function projectBudget(projectId: string): Map<string, number> | undefined {
  const p = projects.find((x) => x.id === projectId);
  if (!p) return undefined;
  const base: Partial<Record<'material' | 'labor' | 'subcontract' | 'other' | 'total', number>> =
    p.budgetBaseline ?? p.budget;
  const part = (k: 'material' | 'labor' | 'subcontract' | 'other') => base[k] ?? 0;
  const categories = part('material') + part('labor') + part('subcontract') + part('other');
  // A baseline kept as a total only goes to site expenses.
  const rest = base.total !== undefined ? Math.max(0, base.total - categories) : 0;
  const { approvedChanges } = budgetFigures(p);
  const out = new Map<string, number>();
  (
    [
      [revenueKey(p), p.value],
      ['projectMaterials', part('material')],
      ['projectLabor', part('labor')],
      ['projectSiteExpenses', part('subcontract') + part('other') + rest + approvedChanges]
    ] as [SystemAccountKey, number][]
  ).forEach(([key, amount]) => {
    const id = accountByKey(key).id;
    out.set(id, round2((out.get(id) ?? 0) + amount));
  });
  return out;
}

export function profitAndLoss(filter: ReportFilter & { from: string; to: string; costCentre?: string }): ProfitAndLoss {
  const { costCentre } = filter;
  // ACC-08: closing the year moves its result to equity; the year's own figures stay.
  const lines = postedLines(filter).filter(
    ({ entry, line }) => entry.source !== 'yearClose' && (!costCentre || line.costCentre === costCentre)
  );
  // ACC-01: one project is set against its own budget (for the whole project), the company against the period's.
  const budget = filter.projectId
    ? projectBudget(filter.projectId)
    : budgetForPeriod(filter.from, filter.to, costCentre);
  const revenue = section('revenue', (a) => a.type === 'revenue', lines, -1, budget);
  const costOfSales = section(
    'costOfSales',
    (a) => a.type === 'expense' && a.statement === 'costOfSales',
    lines,
    1,
    budget
  );
  const expenses = section('expenses', (a) => a.type === 'expense' && a.statement !== 'costOfSales', lines, 1, budget);
  const grossProfit = round2(revenue.total - costOfSales.total);
  const netProfit = round2(grossProfit - expenses.total);
  const grossBudget = round2((revenue.budget ?? 0) - (costOfSales.budget ?? 0));
  return {
    from: filter.from,
    to: filter.to,
    revenue,
    costOfSales,
    grossProfit,
    expenses,
    netProfit,
    ...(costCentre ? { costCentre } : {}),
    ...(budget
      ? {
          budget: {
            grossProfit: compareBudget(grossProfit, grossBudget),
            netProfit: compareBudget(netProfit, round2(grossBudget - (expenses.budget ?? 0)))
          },
          budgetBasis: filter.projectId ? ('project' as const) : ('period' as const)
        }
      : {})
  };
}

/**
 * The UAE VAT return for a period (VAT 201 boxes this business uses). Standard-rated figures come from the VAT
 * accounts; zero-rated, exempt and out-of-scope amounts from the treatment on the sale and purchase lines.
 */
export function vatReturn(from: string, to: string): VatReturn {
  const lines = postedLines({ from, to }).map(({ line }) => line);
  const on = (key: SystemAccountKey) => lines.filter((line) => line.accountId === accountByKey(key).id);
  const output = on('vatOutput');
  const input = on('vatInput');
  const outputVat = round2(output.reduce((s, l) => s + l.credit - l.debit, 0));
  const inputVat = round2(input.reduce((s, l) => s + l.debit - l.credit, 0));
  /** Net amount of the sale (credit) or purchase (debit) lines with a treatment; a reversal counts negative. */
  const base = (side: 'output' | 'input', treatments: BillVatTreatment[]) =>
    round2(
      lines
        .filter((l) => l.vatSide === side && l.vatTreatment && treatments.includes(l.vatTreatment))
        .reduce((s, l) => {
          const sign = side === 'output' ? (l.credit > 0 ? 1 : -1) : l.debit > 0 ? 1 : -1;
          return s + (l.taxBase ?? 0) * sign;
        }, 0)
    );
  const signed = (l: (typeof output)[number]) => (l.taxBase ?? 0) * (l.credit > 0 ? 1 : -1);
  // PRC-05: VAT self-assessed on an import (reverse charge) is box 3, not a sale of ours.
  const reverse = output.filter((l) => l.vatTreatment === 'reverseCharge');
  const taxableSales = round2(
    output.filter((l) => l.vatTreatment !== 'reverseCharge').reduce((s, l) => s + signed(l), 0)
  );
  const zeroRatedSales = base('output', ['zeroRated']);
  const exemptSales = base('output', ['exempt']);
  return {
    from,
    to,
    trn: accountingSettings.trn,
    taxableSales,
    outputVat,
    reverseChargeSupplies: round2(reverse.reduce((s, l) => s + signed(l), 0)),
    reverseChargeVat: round2(reverse.reduce((s, l) => s + l.credit - l.debit, 0)),
    zeroRatedSales,
    exemptSales,
    outOfScopeSales: base('output', ['outOfScope']),
    totalSales: round2(taxableSales + zeroRatedSales + exemptSales),
    taxablePurchases: round2(input.reduce((s, l) => s + (l.taxBase ?? 0) * (l.debit > 0 ? 1 : -1), 0)),
    inputVat,
    nonVatPurchases: base('input', ['zeroRated', 'exempt', 'outOfScope']),
    netPayable: round2(outputVat - inputVat)
  };
}

/** UAE-02: the corporate tax computation of a tax period from the profit and loss of the books. */
export function corporateTax(from: string, to: string): CorporateTaxComputation {
  return computeCorporateTax(
    profitAndLoss({ from, to }),
    (id) => accounts.find((a) => a.id === id)?.ctDisallowedPercent ?? 0
  );
}

/* ---------- cash flow ---------- */

const CASH_KEYS: SystemAccountKey[] = ['bank', 'pettyCash', 'cashOnHand'];

/** Cash and bank: every postable account under the cash-and-bank header (bank, petty cash, cash on hand…). */
export function cashAccountIds(): Set<string> {
  const header = accountByKey('bank').parentId;
  return new Set(
    accounts
      .filter(
        (a) => !a.isHeader && ((header && a.parentId === header) || (a.systemKey && CASH_KEYS.includes(a.systemKey)))
      )
      .map((a) => a.id)
  );
}

type FlowSection = 'adjustments' | 'workingCapital' | 'investing' | 'financing';

/** Where a balance-sheet account's movement goes on the cash flow statement, and on which line. */
function flowLine(account: Account): { key: string; section: FlowSection; label: L } {
  const parent = account.parentId ? accountById(account.parentId) : undefined;
  const group = parent ?? account;
  if (account.systemKey === 'accumulatedDepreciation')
    return { key: 'depreciation', section: 'adjustments', label: { en: 'Depreciation', ar: 'الإهلاك' } };
  if (
    account.systemKey === 'vatInput' ||
    account.systemKey === 'vatOutput' ||
    account.parentId === accountByKey('vatOutput').parentId
  )
    return {
      key: 'vat',
      section: 'workingCapital',
      label: { en: 'Change in VAT payable (net)', ar: 'التغير في ضريبة القيمة المضافة المستحقة (صافي)' }
    };
  if (account.type === 'equity') return { key: `equity:${account.id}`, section: 'financing', label: account.name };
  if (account.parentId === accountByKey('fixedAssets').parentId)
    return {
      key: `fixed:${group.id}`,
      section: 'investing',
      label: { en: `Purchase and sale of ${group.name.en.toLowerCase()}`, ar: `شراء وبيع ${group.name.ar}` }
    };
  return {
    key: `wc:${group.id}`,
    section: 'workingCapital',
    label: { en: `Change in ${group.name.en.toLowerCase()}`, ar: `التغير في ${group.name.ar}` }
  };
}

/**
 * Cash flow statement by the indirect method: net profit, non-cash items added back, changes in working capital,
 * then investing and financing. The opening balances entry belongs to opening cash, not to the period's flows, so
 * closing cash always equals the cash and bank balances on the balance sheet at the end date.
 */
/**
 * DASH-04 cash position of a period from the cash and bank accounts: the balance at the start, what came in and went
 * out, and the balance at the end. A transfer between two cash accounts is neither a receipt nor a payment.
 */
export function cashPosition(
  from: string,
  to: string
): { opening: number; receipts: number; payments: number; closing: number } {
  syncLedger();
  const cash = cashAccountIds();
  let opening = 0;
  let receipts = 0;
  let payments = 0;
  journalEntries
    .filter((e) => e.status === 'posted' && e.date <= to)
    .forEach((e) => {
      const lines = e.lines.filter((l) => cash.has(l.accountId));
      if (!lines.length) return;
      if (e.date < from || e.source === 'opening') {
        opening += lines.reduce((s, l) => s + l.debit - l.credit, 0);
        return;
      }
      if (lines.length === e.lines.length) return; // cash moved between own accounts
      receipts += lines.reduce((s, l) => s + l.debit, 0);
      payments += lines.reduce((s, l) => s + l.credit, 0);
    });
  return {
    opening: round2(opening),
    receipts: round2(receipts),
    payments: round2(payments),
    closing: round2(opening + receipts - payments)
  };
}

export function cashFlow(from: string, to: string): CashFlowStatement {
  const cash = cashAccountIds();
  const all = postedLines({ to }).filter(({ entry }) => entry.source !== 'yearClose');
  const isBefore = (e: JournalEntry) => e.date < from || e.source === 'opening';
  const before = all.filter(({ entry }) => isBefore(entry));
  const within = all.filter(({ entry }) => !isBefore(entry));
  const balanceOf = (rows: typeof all, id: string) =>
    round2(rows.filter(({ line }) => line.accountId === id).reduce((s, { line }) => s + line.debit - line.credit, 0));
  const cashAccounts = accounts
    .filter((a) => cash.has(a.id))
    .map((a) => ({
      accountId: a.id,
      code: a.code,
      name: a.name,
      opening: balanceOf(before, a.id),
      closing: balanceOf(all, a.id)
    }))
    .filter((a) => a.opening !== 0 || a.closing !== 0);
  const openingCash = round2(cashAccounts.reduce((s, a) => s + a.opening, 0));
  const closingCash = round2(cashAccounts.reduce((s, a) => s + a.closing, 0));

  const isPnl = (type?: AccountType) => type === 'revenue' || type === 'expense';
  const netProfit = round2(
    -within
      .filter(({ line }) => isPnl(accountById(line.accountId)?.type))
      .reduce((s, { line }) => s + line.debit - line.credit, 0)
  );

  // Every other balance-sheet account: its movement as cash (a credit brings cash in, a debit uses it).
  const groups = new Map<string, { section: FlowSection; label: L; amount: number }>();
  within.forEach(({ line }) => {
    const account = accountById(line.accountId);
    if (!account || cash.has(account.id) || isPnl(account.type)) return;
    const { key, section, label } = flowLine(account);
    const row = groups.get(key) ?? { section, label, amount: 0 };
    row.amount += line.credit - line.debit;
    groups.set(key, row);
  });
  const rowsOf = (section: FlowSection): CashFlowRow[] =>
    [...groups.entries()]
      .filter(([, g]) => g.section === section)
      .map(([key, g]) => ({ key, label: g.label, amount: round2(g.amount) }))
      .filter((r) => r.amount !== 0);
  const adjustments = rowsOf('adjustments');
  if (!adjustments.some((r) => r.key === 'depreciation'))
    adjustments.unshift({ key: 'depreciation', label: { en: 'Depreciation', ar: 'الإهلاك' }, amount: 0 });
  const workingCapital = rowsOf('workingCapital');
  const investing = rowsOf('investing');
  const financing = rowsOf('financing');
  const total = (rows: CashFlowRow[]) => round2(rows.reduce((s, r) => s + r.amount, 0));
  const operating = round2(netProfit + total(adjustments) + total(workingCapital));
  const investingTotal = total(investing);
  const financingTotal = total(financing);
  const netChange = round2(operating + investingTotal + financingTotal);
  return {
    from,
    to,
    netProfit,
    adjustments,
    workingCapital,
    operating,
    investing,
    investingTotal,
    financing,
    financingTotal,
    netChange,
    openingCash,
    closingCash,
    cashAccounts,
    difference: round2(closingCash - openingCash - netChange)
  };
}

/** Contract value against estimated and actual cost; revenue and cost are read from the ledger. */
export function projectProfitability(projectId: string): ProjectProfitability {
  const p = must(
    projects.find((x) => x.id === projectId),
    'Project'
  );
  // The current budget: the frozen baseline plus approved variations.
  const estimatedCost = budgetFigures(p).current;
  const lines = postedLines({ projectId });
  const sum = (type: AccountType) =>
    lines
      .filter(({ line }) => accountById(line.accountId)?.type === type)
      .reduce((s, { line }) => s + (type === 'revenue' ? line.credit - line.debit : line.debit - line.credit), 0);
  const revenue = round2(sum('revenue'));
  const actualCost = round2(sum('expense'));
  const pct = (profit: number, base: number) => (base > 0 ? round2((profit / base) * 100) : 0);
  return {
    projectId,
    currency: p.currency,
    contractValue: p.value,
    estimatedCost,
    estimatedProfit: p.value - estimatedCost,
    estimatedMargin: pct(p.value - estimatedCost, p.value),
    recognizedRevenue: revenue,
    actualCost,
    actualProfit: round2(revenue - actualCost),
    actualMargin: pct(revenue - actualCost, revenue)
  };
}

/* ---------- bank reconciliation ---------- */

const statementOf = (id: string) =>
  must(
    bankStatements.find((s) => s.id === id),
    'Statement'
  );

const matchedLineIds = () => new Set(bankStatements.flatMap((s) => s.lines.flatMap(bookLinesOf)));

/** The book lines a statement line is matched to. */
function bookLinesOf(line: StatementLine): string[] {
  return line.match ? [line.match.lineId, ...(line.match.also ?? []).map((a) => a.lineId)] : [];
}

/** Posted bank lines not yet matched on any statement. */
export function bookItems(): BookItem[] {
  const banks = bankAccountIds();
  const taken = matchedLineIds();
  return journalEntries
    .filter((e) => e.status === 'posted')
    .flatMap((e) =>
      e.lines
        .filter((l) => banks.has(l.accountId) && !taken.has(l.id))
        .map((l) => ({
          accountId: l.accountId,
          entryId: e.id,
          entryCode: e.code,
          lineId: l.id,
          date: e.date,
          reference: e.reference,
          memo: l.memo ?? e.memo,
          amount: round2(l.debit - l.credit)
        }))
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function reconciliation(statement: BankStatement) {
  // A book line several bank lines share counts once.
  const matched = new Set(statement.lines.flatMap(bookLinesOf));
  const statementTotal = round2(statement.lines.reduce((s, l) => s + l.amount, 0));
  const matchedTotal = round2(
    journalEntries
      .flatMap((e) => e.lines)
      .filter((l) => matched.has(l.id) && l.accountId === statement.accountId)
      .reduce((s, l) => s + l.debit - l.credit, 0)
  );
  return {
    statementTotal,
    matchedTotal,
    difference: round2(statementTotal - matchedTotal),
    unmatched: statement.lines.filter((l) => !l.match).length
  };
}

export interface StatementInput {
  /** ACC-04: the bank account it is of; the main one when not given. */
  accountId?: string;
  fileName: string;
  lines: { date: string; description: string; reference: string; amount: number }[];
}

export function importStatement(input: StatementInput, actorId: string): BankStatement {
  if (input.lines.length === 0) throw new Error('acct.err.emptyStatement');
  const statement: BankStatement = {
    id: `bst-${nextSerial()}`,
    code: nextCode('bankStatement'),
    accountId: resolveBankAccount(input.accountId),
    fileName: input.fileName,
    importedAt: nowIso(),
    importedBy: actorId,
    lines: input.lines.map((l) => ({
      id: `bsl-${nextSerial()}`,
      date: dayOf(l.date),
      description: l.description.trim(),
      reference: l.reference.trim(),
      amount: round2(l.amount)
    })),
    status: 'open'
  };
  bankStatements.unshift(statement);
  audit(
    actorId,
    { en: `imported bank statement ${statement.code}`, ar: `استورد كشف الحساب ${statement.code}` },
    statement.code
  );
  return statement;
}

const openStatement = (id: string) => {
  const statement = statementOf(id);
  if (statement.status !== 'open') throw new Error('acct.err.statementFinalized');
  return statement;
};

const daysApart = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;
const refMatch = (ref: string, item: BookItem) => {
  const r = ref.trim().toLowerCase();
  return (
    r.length >= 3 &&
    (item.reference.toLowerCase().includes(r) ||
      r.includes(item.reference.toLowerCase()) ||
      item.memo.toLowerCase().includes(r))
  );
};

/** Matches equal amounts, preferring the same reference, then the closest date within three days. */
export function autoMatch(id: string, actorId: string): number {
  const statement = openStatement(id);
  const pool = bookItems().filter((b) => b.accountId === statement.accountId);
  let matched = 0;
  statement.lines
    .filter((l) => !l.match)
    .forEach((line) => {
      const same = pool.filter((b) => Math.abs(b.amount - line.amount) < EPS);
      const pick =
        same.find((b) => refMatch(line.reference, b)) ??
        same
          .filter((b) => daysApart(b.date, line.date) <= 3)
          .sort((a, b) => daysApart(a.date, line.date) - daysApart(b.date, line.date))[0];
      if (!pick) return;
      line.match = { entryId: pick.entryId, lineId: pick.lineId, auto: true };
      pool.splice(pool.indexOf(pick), 1);
      matched += 1;
    });
  audit(
    actorId,
    {
      en: `auto-matched ${matched} lines on ${statement.code}`,
      ar: `طابق ${matched} سطرًا تلقائيًا في ${statement.code}`
    },
    statement.code
  );
  return matched;
}

/** A part of a bank line posted to an account of the accountant's choice. */
export interface BankSplit {
  accountId: string;
  amount: number;
}

/**
 * ACC-04: matches bank lines to book lines. One to one is the accountant's word; several on either side must come to
 * the same total, so a split receipt or a batched transfer leaves nothing unexplained.
 */
export function matchLine(
  id: string,
  statementLineId: string,
  entryId: string,
  lineId: string,
  actorId: string,
  more: { alsoBookLines?: string[]; alsoLines?: string[] } = {}
) {
  const statement = openStatement(id);
  const lines = [...new Set([statementLineId, ...(more.alsoLines ?? [])])].map((l) =>
    must(
      statement.lines.find((x) => x.id === l),
      'Statement line'
    )
  );
  const items = [...new Set([lineId, ...(more.alsoBookLines ?? [])])].map((b) => {
    const item = bookItems().find(
      (x) => x.accountId === statement.accountId && x.lineId === b && (b !== lineId || x.entryId === entryId)
    );
    if (!item) throw new Error('acct.err.bookItemTaken');
    return item;
  });
  if (lines.length + items.length > 2) {
    if (lines.some((l) => l.match)) throw new Error('acct.err.alreadyMatched');
    const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
    if (Math.abs(sum(lines) - sum(items)) > EPS) throw new Error('acct.err.matchTotal');
  }
  const [first, ...rest] = items.map((x) => ({ entryId: x.entryId, lineId: x.lineId }));
  lines.forEach((line) => {
    line.match = {
      ...first,
      auto: false,
      ...(rest.length ? { also: rest } : {}),
      ...(lines.length > 1 ? { with: lines.filter((l) => l !== line).map((l) => l.id) } : {})
    };
  });
  audit(actorId, { en: `matched a line on ${statement.code}`, ar: `طابق سطرًا في ${statement.code}` }, statement.code);
}

/** Lines matched together are unmatched together. */
export function unmatchLine(id: string, statementLineId: string, actorId: string) {
  const statement = openStatement(id);
  const line = must(
    statement.lines.find((l) => l.id === statementLineId),
    'Statement line'
  );
  const group = [statementLineId, ...(line.match?.with ?? [])];
  statement.lines
    .filter((l) => group.includes(l.id))
    .forEach((l) => {
      l.match = undefined;
    });
  audit(
    actorId,
    { en: `unmatched a line on ${statement.code}`, ar: `ألغى مطابقة سطر في ${statement.code}` },
    statement.code
  );
}

/**
 * Bank-only items: posts the entry and matches it in one step. Money out is a bank charge. Money in is interest only
 * when Accounts says so; otherwise its payer is unknown and it waits on the suspense account. ACC-04: or it is split
 * over any accounts Accounts names (a loan payment's principal and interest, a fee and its VAT).
 */
export function postBankItem(
  id: string,
  statementLineId: string,
  actorId: string,
  interest = false,
  splits: BankSplit[] = []
): JournalEntry {
  const statement = openStatement(id);
  const line = must(
    statement.lines.find((l) => l.id === statementLineId),
    'Statement line'
  );
  if (line.match) throw new Error('acct.err.alreadyMatched');
  const amount = Math.abs(line.amount);
  const out = line.amount < 0;
  if (splits.length) {
    if (Math.abs(splits.reduce((s, p) => s + round2(p.amount), 0) - amount) > EPS)
      throw new Error('acct.err.splitTotal');
    if (splits.some((p) => bankAccountIds().has(p.accountId))) throw new Error('acct.err.splitBank');
  }
  const bankLine: LineInput = {
    accountId: statement.accountId,
    debit: out ? 0 : amount,
    credit: out ? amount : 0
  };
  const entry = createEntry(
    {
      date: line.date,
      reference: line.reference || statement.code,
      memo:
        line.description ||
        (line.amount < 0 ? 'Bank charges' : interest ? 'Bank interest' : 'Unidentified bank receipt'),
      lines: splits.length
        ? [
            ...splits.map((p) => ({
              accountId: p.accountId,
              debit: out ? round2(p.amount) : 0,
              credit: out ? 0 : round2(p.amount)
            })),
            bankLine
          ]
        : out
          ? [dr('bankCharges', amount), cr('bank', amount, { accountId: statement.accountId })]
          : [dr('bank', amount, { accountId: statement.accountId }), cr(interest ? 'otherIncome' : 'suspense', amount)]
    },
    actorId
  );
  entry.source = 'bank';
  entry.sourceId = statement.id;
  entry.sourceCode = statement.code;
  postEntry(entry.id, actorId);
  const posted = entry.lines.find((l) => l.accountId === statement.accountId)!;
  line.match = { entryId: entry.id, lineId: posted.id, auto: false };
  return entry;
}

export function finalizeStatement(id: string, actorId: string): BankStatement {
  const statement = openStatement(id);
  const { difference, unmatched } = reconciliation(statement);
  if (unmatched > 0) throw new Error('acct.err.unmatchedLines');
  if (Math.abs(difference) > EPS) throw new Error('acct.err.differenceNotZero');
  Object.assign(statement, { status: 'finalized', finalizedAt: nowIso(), finalizedBy: actorId });
  audit(
    actorId,
    { en: `finalized reconciliation ${statement.code}`, ar: `اعتمد التسوية ${statement.code}` },
    statement.code
  );
  return statement;
}

/** Deletes an imported statement while nothing on it is matched (a wrong or duplicate file). */
export function deleteStatement(id: string, actorId: string) {
  const statement = openStatement(id);
  if (statement.lines.some((l) => l.match)) throw new Error('finForms.statement.err.matched');
  bankStatements.splice(bankStatements.indexOf(statement), 1);
  audit(
    actorId,
    { en: `deleted bank statement ${statement.code}`, ar: `حذف كشف الحساب ${statement.code}` },
    statement.code
  );
}

/* ---------- petty cash fund ---------- */

export interface PettyTopUpInput {
  amount: number;
  date: string;
  from: 'bank' | 'cashOnHand';
  /** ACC-04: which bank account, when it comes from the bank. */
  bankAccountId?: string;
  reference: string;
}

export interface PettyTopUp {
  code: string;
  entryCode: string;
  amount: number;
  date: string;
}

/** Refills the petty cash fund: Dr petty cash / Cr bank (or cash on hand), posted at once on its date. */
export function topUpPettyCash(input: PettyTopUpInput, actorId: string): PettyTopUp {
  const amount = round2(Number(input.amount));
  if (!(amount > 0)) throw new Error('finance.bill.invalidAmount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '') || input.date > today() || input.date < BOOKS_START)
    throw new Error('validation.date');
  if (input.from !== 'bank' && input.from !== 'cashOnHand') throw new Error('validation.required');
  const source =
    input.from === 'bank' ? resolveBankAccount(input.bankAccountId || undefined) : accountByKey('cashOnHand').id;
  const code = nextCode('pettyCashTopUp');
  const entry = postRunEntry(
    {
      key: `pettyTopUp:${code}`,
      date: input.date,
      source: 'pettyCash',
      sourceCode: code,
      reference: input.reference.trim() || code,
      memo: 'Petty cash fund top-up',
      lines: [
        { key: 'pettyCash', debit: amount, credit: 0 },
        { accountId: source, debit: 0, credit: amount }
      ]
    },
    actorId
  );
  return { code, entryCode: entry.code, amount, date: entry.date };
}

/* ---------- settings ---------- */

export function updateSettings(
  input: { trn?: string; revenuePolicy?: RevenuePolicy; amcPolicy?: AmcPolicy },
  actorId: string
) {
  if (input.trn !== undefined && !/^\d{15}$/.test(input.trn)) throw new Error('acct.err.trn');
  if (input.trn !== undefined && input.trn !== accountingSettings.trn) {
    accountingSettings.trn = input.trn;
    audit(actorId, { en: `changed the company TRN`, ar: 'غيّر الرقم الضريبي للشركة' }, 'TRN');
  }
  if (input.revenuePolicy && input.revenuePolicy !== accountingSettings.revenuePolicy) {
    accountingSettings.revenuePolicy = input.revenuePolicy;
    audit(
      actorId,
      {
        en: `changed the revenue policy to ${input.revenuePolicy}`,
        ar: `غيّر سياسة الإيراد إلى ${input.revenuePolicy}`
      },
      'POLICY'
    );
  }
  if (input.amcPolicy && input.amcPolicy !== accountingSettings.amcPolicy) {
    accountingSettings.amcPolicy = input.amcPolicy;
    audit(
      actorId,
      {
        en: `changed the maintenance revenue policy to ${input.amcPolicy}`,
        ar: `غيّر سياسة إيراد عقود الصيانة إلى ${input.amcPolicy}`
      },
      'POLICY'
    );
  }
  return accountingSettings;
}

/** For tests: empties the books so each test starts from a known state. */
export function resetBooksForTests() {
  journalEntries.length = 0;
  accountingPeriods.length = 0;
  bankStatements.length = 0;
  accountingAudit.length = 0;
  posted.clear();
  seeded = false;
  manualSeeded = false;
}
