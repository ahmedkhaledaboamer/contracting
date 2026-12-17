import type { RoleId } from '../../types/domain';
import type {
  AdvanceSettlement,
  CashAdvance,
  ExpenseClaim,
  ExpenseLine,
  ExpenseLineInput,
  ExpenseMoney,
  ExpenseMoneyMethod
} from '../../types/expenses';
import { cashAdvances, expenseClaims, pettyCash } from '../../data/finance';
import { employees } from '../../data/employees';
import { nextCode } from '../../data/settings';
import { receiptFileError } from '../../utils/dataFile';
import { businessDay } from '../../utils/periods';
import { resolveBankAccount } from '../accounting/bankAccounts';
import { must } from '../engineUtils';
import { pettyVatBlocked, vatInside } from './pettyVat';
import { todayDubai } from './advanceViews';

export { todayDubai };

/**
 * ACC-06: cash advances to employees and expense claims (the backend's Finance/Services/AdvanceService.php keeps the
 * same rules). An advance is requested, approved (never by the employee or whoever asked for it), issued by Accounts
 * (Dr employee advances / Cr petty cash, cash or bank: an advance is not an expense), settled with receipts and/or the
 * cash returned, each settlement accepted by Accounts, and closed once nothing is outstanding. A claim is the employee's
 * own money: submitted with its receipts, approved, then reimbursed by Accounts. One receipt is spent once across petty
 * cash, advances and claims.
 */

/** Who sees everyone's advances and claims; everyone else sees their own. */
const SEE_ALL: RoleId[] = ['accountant', 'ceo', 'gm'];

const round2 = (n: number) => Math.round(n * 100) / 100;
const nowIso = () => new Date().toISOString();

/* ---------- duplicate receipts ---------- */

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** A stable fingerprint of an uploaded file's content (the file travels as a data URL). */
export function fileKey(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const body = url.slice(url.indexOf(',') + 1);
  let h = 0x811c9dc5;
  for (let i = 0; i < body.length; i++) {
    h ^= body.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${body.length}:${h.toString(16)}`;
}

/** What identifies a receipt: its number, supplier, amount and date, or the file itself. */
export interface ReceiptFacts {
  no?: string;
  supplier?: string;
  amount: number;
  date: string;
  url?: string;
}

const keyOf = (r: ReceiptFacts) =>
  r.no && r.supplier ? `${norm(r.no)}|${norm(r.supplier)}|${round2(r.amount).toFixed(2)}|${r.date}` : undefined;

/** Every receipt already used and not rejected: petty cash, advance settlements and claims. */
function usedReceipts(except: { pettyId?: string; claimId?: string }): ReceiptFacts[] {
  const fromLine = (l: ExpenseLine): ReceiptFacts => ({
    no: l.receipt?.no,
    supplier: l.receipt?.supplier,
    amount: l.amount,
    date: l.date,
    url: l.attachment?.url
  });
  return [
    ...pettyCash
      .filter((p) => p.status !== 'rejected' && p.id !== except.pettyId)
      .map((p) => ({
        no: p.receipt?.no,
        supplier: p.receipt?.supplier,
        amount: p.amount,
        date: businessDay(Date.parse(p.date)),
        url: p.attachment?.url
      })),
    ...cashAdvances.flatMap((a) =>
      a.settlements.filter((s) => s.status !== 'rejected').flatMap((s) => s.lines.map(fromLine))
    ),
    ...expenseClaims
      .filter((c) => c.status !== 'rejected' && c.id !== except.claimId)
      .flatMap((c) => c.lines.map(fromLine))
  ];
}

/**
 * Refuses receipts already used elsewhere (or twice in the same submission): the same number, supplier, amount and
 * date, or the same file.
 */
export function assertReceiptsUnused(candidates: ReceiptFacts[], except: { pettyId?: string; claimId?: string } = {}) {
  const keys = new Set<string>();
  const files = new Set<string>();
  usedReceipts(except).forEach((r) => {
    const k = keyOf(r);
    const f = fileKey(r.url);
    if (k) keys.add(k);
    if (f) files.add(f);
  });
  candidates.forEach((c) => {
    const k = keyOf(c);
    const f = fileKey(c.url);
    if ((k && keys.has(k)) || (f && files.has(f))) throw new Error('finance.receipt.duplicate');
    if (k) keys.add(k);
    if (f) files.add(f);
  });
}

/* ---------- lines ---------- */

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

/** Checks one spending line and works out its VAT. */
function line(input: ExpenseLineInput, id: string): ExpenseLine {
  const amount = round2(Number(input.amount));
  if (!(amount > 0) || !input.category?.en?.trim() || !input.description?.trim()) throw new Error('validation.invalid');
  if (!isDay(input.date ?? '') || input.date > todayDubai()) throw new Error('finance.expense.err.lineDate');
  const receipt = input.receipt?.no?.trim()
    ? {
        no: input.receipt.no.trim(),
        supplier: (input.receipt.supplier ?? '').trim(),
        ...(input.receipt.trn ? { trn: input.receipt.trn.trim() } : {})
      }
    : undefined;
  if (receipt?.trn && (!/^\d{15}$/.test(receipt.trn) || !receipt.supplier)) throw new Error('validation.invalid');
  const reason = input.noReceiptReason?.trim() ?? '';
  if (!input.attachment && !receipt && reason.length < 3) throw new Error('finance.expense.err.evidence');
  const fileError = input.attachment && receiptFileError(input.attachment.url);
  if (fileError) throw new Error(fileError);
  if (receipt?.trn && pettyVatBlocked(input.category.en)) throw new Error('finance.petty.vatBlocked');
  return {
    id,
    category: input.category,
    description: input.description.trim(),
    amount,
    date: input.date,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(receipt ? { receipt } : {}),
    ...(input.attachment ? { attachment: input.attachment } : {}),
    ...(!input.attachment && !receipt ? { noReceiptReason: reason } : {}),
    vat: receipt?.trn ? vatInside(amount) : 0
  };
}

const factsOf = (l: ExpenseLine): ReceiptFacts => ({
  no: l.receipt?.no,
  supplier: l.receipt?.supplier,
  amount: l.amount,
  date: l.date,
  url: l.attachment?.url
});

const sum = (lines: { amount: number }[]) => round2(lines.reduce((s, l) => s + l.amount, 0));

/* ---------- shared ---------- */

/** The employee a request is for: oneself, or anyone for Accounts and management. */
function employeeFor(employeeId: string | undefined, actorId: string, role: RoleId): string {
  const id = employeeId || actorId;
  if (id !== actorId && !SEE_ALL.includes(role)) throw new Error('finance.adv.err.ownOnly');
  if (!employees.some((e) => e.id === id)) throw new Error('validation.invalid');
  return id;
}

export interface MoneyInput {
  date: string;
  method: ExpenseMoneyMethod;
  reference: string;
  bankAccountId?: string;
}

function money(input: MoneyInput, actorId: string): ExpenseMoney {
  if (!isDay(input.date ?? '') || input.date > todayDubai()) throw new Error('validation.invalid');
  if (!['pettyCash', 'cash', 'bank'].includes(input.method) || !input.reference?.trim())
    throw new Error('validation.invalid');
  return {
    date: input.date,
    method: input.method,
    reference: input.reference.trim(),
    ...(input.method === 'bank' ? { bankAccountId: resolveBankAccount(input.bankAccountId) } : {}),
    by: actorId,
    at: nowIso()
  };
}

/* ---------- advances ---------- */

/** Works out what was spent, returned and is still outstanding, and whether it is overdue. */
export function refreshAdvance(a: CashAdvance): CashAdvance {
  const accepted = a.settlements.filter((s) => s.status === 'accepted');
  a.spent = round2(accepted.reduce((s, x) => s + sum(x.lines), 0));
  a.returnedTotal = round2(accepted.reduce((s, x) => s + x.returned, 0));
  a.outstanding = ['issued', 'settled', 'closed'].includes(a.status) ? round2(a.amount - a.spent - a.returnedTotal) : 0;
  a.overdue = a.status === 'issued' && a.outstanding > 0 && a.dueDate < todayDubai();
  return a;
}

const findAdvance = (id: string) =>
  must(
    cashAdvances.find((a) => a.id === id),
    'Advance'
  );

export const listAdvances = (actorId: string, role: RoleId): CashAdvance[] =>
  cashAdvances
    .map(refreshAdvance)
    .filter((a) => SEE_ALL.includes(role) || a.employeeId === actorId || a.requestedBy === actorId);

export interface AdvanceInput {
  employeeId?: string;
  amount: number;
  purpose: string;
  dueDate: string;
  projectId?: string;
  department?: string;
}

export function requestAdvance(input: AdvanceInput, actorId: string, role: RoleId): CashAdvance {
  const employeeId = employeeFor(input.employeeId, actorId, role);
  const amount = round2(Number(input.amount));
  const purpose = input.purpose?.trim() ?? '';
  if (!(amount > 0) || purpose.length < 3) throw new Error('validation.invalid');
  if (!isDay(input.dueDate ?? '') || input.dueDate < todayDubai()) throw new Error('finance.adv.err.dueDate');
  if (cashAdvances.some((a) => a.employeeId === employeeId && refreshAdvance(a).overdue))
    throw new Error('finance.adv.err.overdue');
  const made: CashAdvance = {
    id: `adv-${crypto.randomUUID()}`,
    code: nextCode('cashAdvance'),
    employeeId,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.department ? { department: input.department } : {}),
    purpose,
    amount,
    dueDate: input.dueDate,
    status: 'pending',
    requestedBy: actorId,
    createdAt: nowIso(),
    settlements: [],
    spent: 0,
    returnedTotal: 0,
    outstanding: 0,
    overdue: false
  };
  cashAdvances.unshift(made);
  return made;
}

/** Nobody approves an advance for themselves or one they asked for. */
export function decideAdvance(id: string, approve: boolean, actorId: string, note?: string): CashAdvance {
  const a = findAdvance(id);
  if (a.status !== 'pending') throw new Error('finance.blocked.alreadyDecided');
  if (a.employeeId === actorId || a.requestedBy === actorId) throw new Error('finance.blocked.ownRequest');
  Object.assign(a, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    ...(note?.trim() ? { note: note.trim() } : {})
  });
  return refreshAdvance(a);
}

/** Accounts pays the advance out: never the employee, whoever asked for it nor whoever approved it. */
export function issueAdvance(id: string, input: MoneyInput, actorId: string): CashAdvance {
  const a = findAdvance(id);
  if (a.status !== 'approved') throw new Error('finance.adv.err.notApproved');
  if ([a.employeeId, a.requestedBy, a.decidedBy].includes(actorId)) throw new Error('finance.expense.err.separation');
  a.issue = money(input, actorId);
  a.status = 'issued';
  return refreshAdvance(a);
}

export interface SettlementInput {
  lines: ExpenseLineInput[];
  returned?: number;
  returnMethod?: ExpenseMoneyMethod;
}

/** The employee (or Accounts) accounts for the advance: receipts and/or cash returned, up to what is outstanding. */
export function settleAdvance(id: string, input: SettlementInput, actorId: string, role: RoleId): CashAdvance {
  const a = refreshAdvance(findAdvance(id));
  if (a.employeeId !== actorId && role !== 'accountant') throw new Error('common.forbiddenAction');
  if (a.status !== 'issued') throw new Error('finance.adv.err.notIssued');
  if (a.settlements.some((s) => s.status === 'pending')) throw new Error('finance.adv.err.settlementPending');
  const n = a.settlements.reduce((m, s) => m + s.lines.length, 0);
  const lines = (input.lines ?? []).map((l, i) => line(l, `ln-${n + i + 1}`));
  const returned = round2(Number(input.returned ?? 0));
  if (returned < 0) throw new Error('validation.invalid');
  const total = round2(sum(lines) + returned);
  if (total <= 0) throw new Error('finance.adv.err.empty');
  if (total > a.outstanding) throw new Error('finance.adv.err.overSettle');
  if (returned > 0 && !['pettyCash', 'cash', 'bank'].includes(input.returnMethod ?? ''))
    throw new Error('validation.invalid');
  assertReceiptsUnused(lines.map(factsOf));
  const settlement: AdvanceSettlement = {
    id: `set-${a.settlements.length + 1}`,
    lines,
    returned,
    ...(returned > 0 ? { returnMethod: input.returnMethod } : {}),
    status: 'pending',
    by: actorId,
    at: nowIso()
  };
  a.settlements.push(settlement);
  return refreshAdvance(a);
}

/** Accounts accepts (posts) or rejects a settlement; never the employee nor whoever entered it. */
export function reviewSettlement(
  id: string,
  settlementId: string,
  approve: boolean,
  actorId: string,
  note?: string
): CashAdvance {
  const a = findAdvance(id);
  const s = must(
    a.settlements.find((x) => x.id === settlementId),
    'Settlement'
  );
  if (s.status !== 'pending') throw new Error('finance.adv.err.settlementDecided');
  if (a.employeeId === actorId || s.by === actorId) throw new Error('finance.blocked.ownRequest');
  if (!approve && (note?.trim().length ?? 0) < 3) throw new Error('finance.adv.err.note');
  Object.assign(s, {
    status: approve ? 'accepted' : 'rejected',
    reviewedBy: actorId,
    reviewedAt: nowIso(),
    ...(note?.trim() ? { note: note.trim() } : {})
  });
  refreshAdvance(a);
  if (a.status === 'issued' && a.outstanding <= 0) a.status = 'settled';
  return refreshAdvance(a);
}

/** Clearance: Accounts closes an advance once nothing is outstanding. */
export function closeAdvance(id: string, actorId: string): CashAdvance {
  const a = refreshAdvance(findAdvance(id));
  if (a.status !== 'settled') throw new Error('finance.adv.err.notSettled');
  Object.assign(a, { status: 'closed', closedBy: actorId, closedAt: nowIso() });
  return refreshAdvance(a);
}

/* ---------- expense claims ---------- */

const findClaim = (id: string) =>
  must(
    expenseClaims.find((c) => c.id === id),
    'Claim'
  );

export const listClaims = (actorId: string, role: RoleId): ExpenseClaim[] =>
  expenseClaims.filter((c) => SEE_ALL.includes(role) || c.employeeId === actorId || c.requestedBy === actorId);

export interface ClaimInput {
  employeeId?: string;
  purpose: string;
  projectId?: string;
  lines: ExpenseLineInput[];
}

export function submitClaim(input: ClaimInput, actorId: string, role: RoleId): ExpenseClaim {
  const employeeId = employeeFor(input.employeeId, actorId, role);
  const purpose = input.purpose?.trim() ?? '';
  if (purpose.length < 3 || !(input.lines?.length > 0)) throw new Error('validation.invalid');
  const lines = input.lines.map((l, i) => line(l, `ln-${i + 1}`));
  assertReceiptsUnused(lines.map(factsOf));
  const made: ExpenseClaim = {
    id: `clm-${crypto.randomUUID()}`,
    code: nextCode('expenseClaim'),
    employeeId,
    ...(input.projectId ? { projectId: input.projectId } : {}),
    purpose,
    lines,
    total: sum(lines),
    vat: round2(lines.reduce((s, l) => s + l.vat, 0)),
    status: 'pending',
    requestedBy: actorId,
    createdAt: nowIso()
  };
  expenseClaims.unshift(made);
  return made;
}

export function decideClaim(id: string, approve: boolean, actorId: string, note?: string): ExpenseClaim {
  const c = findClaim(id);
  if (c.status !== 'pending') throw new Error('finance.blocked.alreadyDecided');
  if (c.employeeId === actorId || c.requestedBy === actorId) throw new Error('finance.blocked.ownRequest');
  Object.assign(c, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: nowIso(),
    ...(note?.trim() ? { note: note.trim() } : {})
  });
  return c;
}

/** Accounts reimburses an approved claim: never the employee, whoever entered it nor whoever approved it. */
export function payClaim(id: string, input: MoneyInput, actorId: string): ExpenseClaim {
  const c = findClaim(id);
  if (c.status !== 'approved') throw new Error('finance.claim.err.notApproved');
  if ([c.employeeId, c.requestedBy, c.decidedBy].includes(actorId)) throw new Error('finance.expense.err.separation');
  c.payment = money(input, actorId);
  c.status = 'paid';
  return c;
}
