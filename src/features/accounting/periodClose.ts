import type { AccountingPeriod, CloseCheck, CloseCheckKey, JournalEntry } from '../../types/accounting';
import { accountingPeriods, accounts, bankStatements, journalEntries } from '../../data/accounting';
import { invoices, payments, payrollRuns } from '../../data/finance';
import { stockAdjustments } from '../../data/procurement';
import { fixedAssets } from '../../data/fixedAssets';
import { chargeFor, monthEnd } from '../fixedAssets/engine';
import { bankAccountIds } from './bankAccounts';
import {
  accountByKey,
  audit,
  BOOKS_START,
  closePeriod,
  postedLines,
  postYearClose,
  reopenPeriod,
  round2,
  today,
  trialBalance,
  unmappedAccounts
} from './engine';

/**
 * ACC-08: the month-end checklist, and closing and reopening a month or a year. The Accountant asks with a note on
 * every open point; the GM or CEO, never who asked, closes. A critical point blocks closing. A closed year's result
 * moves to retained earnings once; reopening one of its months takes that entry back.
 */

/** Points Accounts confirm themselves. */
const CONFIRM: CloseCheckKey[] = ['revenue', 'tax', 'accruals'];
const FIRST_MONTH = BOOKS_START.slice(0, 7);

function assertMonth(id: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(id) || id < FIRST_MONTH || id > today().slice(0, 7))
    throw new Error('acct.err.periodInvalid');
}

export function closeChecklist(id: string): CloseCheck[] {
  assertMonth(id);
  const end = monthEnd(id);
  const inMonth = (date: string) => date.slice(0, 7) === id;
  const due = (date: string) => date.slice(0, 10) <= end;
  const banks = bankAccountIds();
  const moved = new Set(
    journalEntries
      .filter((e) => e.status === 'posted' && e.source !== 'opening' && inMonth(e.date))
      .flatMap((e) => e.lines.filter((l) => banks.has(l.accountId)).map((l) => l.accountId))
  );
  const covered = new Set(bankStatements.filter((s) => s.lines.some((l) => inMonth(l.date))).map((s) => s.accountId));
  const suspense = accountByKey('suspense').id;
  const unknown = round2(
    postedLines({ to: end })
      .filter(({ line }) => line.accountId === suspense)
      .reduce((s, { line }) => s + line.credit - line.debit, 0)
  );
  const counts: [CloseCheckKey, boolean, number][] = [
    ['drafts', true, journalEntries.filter((e) => e.status === 'draft' && inMonth(e.date)).length],
    ['balanced', true, Math.abs(trialBalance({ to: end }).difference) > 0.005 ? 1 : 0],
    [
      'bank',
      true,
      bankStatements
        .filter((s) => s.status === 'open')
        .flatMap((s) => s.lines)
        .filter((l) => inMonth(l.date) && !l.match).length
    ],
    ['depreciation', true, fixedAssets.filter((a) => chargeFor(a, id) > 0).length],
    ['bankStatements', false, [...moved].filter((a) => !covered.has(a)).length],
    ['receipts', false, payments.filter((p) => p.direction === 'in' && p.status === 'pending' && due(p.date)).length],
    ['invoices', false, invoices.filter((i) => i.status === 'pendingApproval' && due(i.issueDate)).length],
    [
      'payments',
      false,
      payments.filter(
        (p) => p.direction === 'out' && (p.status === 'pendingApproval' || p.status === 'approved') && due(p.date)
      ).length
    ],
    [
      'payroll',
      false,
      payrollRuns.filter((r) => r.month === id && ['draft', 'submitted', 'reviewed'].includes(r.status)).length
    ],
    ['stock', false, stockAdjustments.filter((a) => a.status === 'pending' && due(a.requestedAt)).length],
    ['suspense', false, Math.abs(unknown) > 0.005 ? 1 : 0],
    // T-38: every posting account is mapped to an event, or says how it is used or why not.
    ['accounts', false, unmappedAccounts().length],
    ['monthEnd', false, end > today() ? 1 : 0]
  ];
  return [
    ...counts.map(([key, critical, count]) => ({ key, critical, confirm: false, count, ok: count === 0 })),
    ...CONFIRM.map((key) => ({ key, critical: false, confirm: true, count: 0, ok: false }))
  ];
}

function refuseCritical(items: CloseCheck[]) {
  const stop = items.find((i) => i.critical && !i.ok);
  if (stop) throw new Error(stop.key === 'drafts' ? 'acct.err.periodHasDrafts' : `acct.close.blocked.${stop.key}`);
}

function openPeriod(id: string): AccountingPeriod {
  assertMonth(id);
  let period = accountingPeriods.find((p) => p.id === id);
  if (!period) {
    period = { id, closed: false };
    accountingPeriods.push(period);
  }
  if (period.closed) throw new Error('acct.err.periodAlreadyClosed');
  return period;
}

function assertReason(reason?: string) {
  if ((reason ?? '').trim().length < 3) throw new Error('validation.rejectReason');
}

/** The Accountant asks to close a month: nothing critical open, and a note on every other open point. */
export function requestPeriodClose(
  id: string,
  notes: Partial<Record<CloseCheckKey, string>>,
  actorId: string
): AccountingPeriod {
  const period = openPeriod(id);
  const items = closeChecklist(id);
  refuseCritical(items);
  const open = items.filter((i) => !i.ok);
  const noteOf = (key: CloseCheckKey) => (notes[key] ?? '').trim();
  if (open.some((i) => noteOf(i.key).length < 3)) throw new Error('acct.close.noteRequired');
  period.closeRequest = {
    status: 'pending',
    by: actorId,
    at: new Date().toISOString(),
    notes: open.map((i) => ({ key: i.key, count: i.count, note: noteOf(i.key) }))
  };
  audit(actorId, { en: `asked to close period ${id}`, ar: `طلب إقفال الفترة ${id}` }, id);
  return period;
}

/** Management closes the month or sends it back; the checklist is read again. */
export function decidePeriodClose(
  id: string,
  approve: boolean,
  reason: string | undefined,
  actorId: string
): AccountingPeriod {
  const period = openPeriod(id);
  const request = period.closeRequest;
  if (request?.status !== 'pending') throw new Error('acct.close.notRequested');
  if (request.by === actorId) throw new Error('finance.blocked.ownRequest');
  const decided = { decidedBy: actorId, decidedAt: new Date().toISOString() };
  if (!approve) {
    assertReason(reason);
    period.closeRequest = { ...request, ...decided, status: 'returned', reason: reason!.trim() };
    audit(actorId, { en: `returned the close of period ${id}`, ar: `أعاد طلب إقفال الفترة ${id}` }, id);
    return period;
  }
  refuseCritical(closeChecklist(id));
  period.closeRequest = { ...request, ...decided, status: 'approved' };
  return closePeriod(id, actorId);
}

const yearEntry = (year: string): JournalEntry | undefined =>
  journalEntries.find((e) => e.source === 'yearClose' && e.sourceId === year && !e.reversalOf && !e.reversedBy);

/** Reopens a month with its reason. A closed year it belongs to opens with it. */
export function reopenClosedPeriod(id: string, reason: string | undefined, actorId: string): AccountingPeriod {
  assertReason(reason);
  const period = reopenPeriod(id, actorId, reason!.trim());
  const closing = yearEntry(id.slice(0, 4));
  if (closing)
    postYearClose(
      id.slice(0, 4),
      closing.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit })),
      actorId,
      closing
    );
  return period;
}

/** Every month of the year is closed: revenue and expenses go to zero and the result to retained earnings. */
export function closeYear(year: string, actorId: string): JournalEntry {
  if (!/^\d{4}$/.test(year)) throw new Error('acct.err.periodInvalid');
  if (yearEntry(year)) throw new Error('acct.close.yearDone');
  const months = Array.from({ length: 12 }, (_, m) => `${year}-${String(m + 1).padStart(2, '0')}`).filter(
    (m) => m >= FIRST_MONTH
  );
  if (!months.length || months.some((m) => !accountingPeriods.some((p) => p.id === m && p.closed)))
    throw new Error('acct.close.yearOpen');
  const rows = postedLines({ to: `${year}-12-31` });
  const lines = accounts
    .filter((a) => a.type === 'revenue' || a.type === 'expense')
    .map((a) => ({
      accountId: a.id,
      net: round2(
        rows.filter(({ line }) => line.accountId === a.id).reduce((s, { line }) => s + line.debit - line.credit, 0)
      )
    }))
    .filter((r) => r.net !== 0);
  if (!lines.length) throw new Error('acct.close.yearEmpty');
  const result = round2(-lines.reduce((s, r) => s + r.net, 0));
  const side = (accountId: string, net: number) => ({
    accountId,
    debit: Math.max(net, 0),
    credit: Math.max(-net, 0)
  });
  return postYearClose(
    year,
    [...lines.map((r) => side(r.accountId, -r.net)), side(accountByKey('retainedEarnings').id, -result)].filter(
      (l) => l.debit > 0 || l.credit > 0
    ),
    actorId
  );
}
