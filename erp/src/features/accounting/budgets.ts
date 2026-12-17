import { BUDGET_APPROVERS, BUDGET_PREPARERS } from './budgetRoles';
import type { Account, AccountBudget, BudgetComparison } from '../../types/accounting';
import { accounts } from '../../data/accounting';
import { fixedLists } from '../../data/settingsStore';
import { companyProfile } from '../../data/systemSettings';
import { roleOfUser } from '../../lib/permissions';
import { auditSensitive } from '../security/audit';
import { nextSerial } from '../engineUtils';

/*
 * ACC-01: the P&L budget (the backend's Finance/Services/BudgetService and Migration/Services/BudgetRows). A line is a
 * fiscal year, a revenue or expense account that takes postings and optionally one cost centre, with twelve monthly
 * amounts (or one annual amount split evenly, the last month taking the rounding). The fiscal year starts in the month
 * of Settings › Company (fiscal year Y starting in April runs April Y … March Y+1); each line keeps the start month it
 * was prepared with. The Accountant prepares and
 * corrects it while it is a draft (or was sent back); the GM or CEO approves it, never whoever prepared it. Only
 * approved lines count in the P&L, the months of a period prorated by day.
 */

export { BUDGET_APPROVERS, BUDGET_PREPARERS };

/** The budget lines on file. */
export const accountBudgets: AccountBudget[] = [];

const round2 = (n: number) => Math.round(n * 100) / 100 + 0;

export interface BudgetInput {
  fiscalYear: number;
  accountId: string;
  costCentre?: string;
  /** Twelve amounts, the fiscal year's first month first; or `annual`, split evenly. */
  months?: number[];
  annual?: number;
  note?: string;
}

/** The month the fiscal year starts in (1 = January), from Settings › Company. */
export const fiscalStartMonth = (): number => {
  const m = Math.trunc(Number(companyProfile.fiscalYearStartMonth));
  return m >= 1 && m <= 12 ? m : 1;
};

/** The calendar months (1–12) of a fiscal year in order, from its start month. */
export const fiscalMonthOrder = (startMonth = 1): number[] =>
  Array.from({ length: 12 }, (_, i) => ((startMonth - 1 + i) % 12) + 1);

/** A line's amount for a calendar month (1–12), whatever month its fiscal year starts in. */
export const budgetAmountFor = (b: Pick<AccountBudget, 'months' | 'startMonth'>, calendarMonth: number): number =>
  b.months[(calendarMonth - (b.startMonth ?? 1) + 12) % 12] ?? 0;

/** Twelve amounts from the months given, or the annual amount split evenly (the last month takes the rounding). */
export function budgetMonths(months?: number[] | null, annual?: number | null): number[] {
  let out: number[];
  if (months && months.length) {
    if (months.length !== 12) throw new Error('acct.budget.err.months');
    out = months.map((m) => round2(Number(m)));
  } else if (annual !== undefined && annual !== null && !Number.isNaN(Number(annual))) {
    const each = Math.floor((Number(annual) * 100) / 12) / 100;
    out = [...Array<number>(11).fill(each), round2(Number(annual) - each * 11)];
  } else throw new Error('acct.budget.err.amounts');
  if (out.some((m) => !(m >= 0))) throw new Error('acct.budget.err.amounts');
  return out;
}

/** The active cost centres (Settings › Fixed lists). */
export const activeCentres = () => fixedLists.costCentres.filter((c) => c.active).map((c) => c.id);

/** A revenue or expense account that takes postings, and an active cost centre. */
export function assertBudgetTarget(accountId: string, centre?: string): Account {
  const a = accounts.find((x) => x.id === accountId);
  if (!a || a.isHeader || !a.active || (a.type !== 'revenue' && a.type !== 'expense'))
    throw new Error('acct.budget.err.account');
  if (centre && !activeCentres().includes(centre)) throw new Error('acct.budget.err.costCentre');
  return a;
}

export const budgetTaken = (year: number, accountId: string, centre?: string, except?: string) =>
  accountBudgets.some(
    (b) =>
      b.fiscalYear === year && b.accountId === accountId && (b.costCentre ?? '') === (centre ?? '') && b.id !== except
  );

const sum = (months: number[]) => round2(months.reduce((s, m) => s + m, 0));

function lineOf(id: string) {
  const b = accountBudgets.find((x) => x.id === id);
  if (!b) throw new Error('errors.notFound');
  return b;
}

/** A new draft line, prepared by the actor (also from an import). */
export function createBudget(input: BudgetInput, actorId: string, imported = false): AccountBudget {
  const year = Math.trunc(Number(input.fiscalYear));
  if (!(year >= 2000 && year <= 2100)) throw new Error('validation.invalid');
  const centre = input.costCentre?.trim() || undefined;
  const a = assertBudgetTarget(input.accountId, centre);
  if (budgetTaken(year, a.id, centre)) throw new Error('acct.budget.err.duplicate');
  const months = budgetMonths(input.months, input.annual);
  const note = input.note?.trim();
  const b: AccountBudget = {
    id: `bud-${nextSerial()}`,
    fiscalYear: year,
    accountId: a.id,
    accountCode: a.code,
    accountName: a.name,
    accountType: a.type,
    ...(centre ? { costCentre: centre } : {}),
    months,
    startMonth: fiscalStartMonth(),
    total: sum(months),
    status: 'draft',
    ...(note ? { note } : {}),
    preparedBy: actorId,
    ...(imported ? { imported: true } : {}),
    createdAt: new Date().toISOString()
  };
  accountBudgets.push(b);
  auditSensitive(actorId, 'finance', imported ? 'imported a budget line' : 'prepared a budget line', b.id);
  return b;
}

/** Corrects a draft (or one sent back, which becomes a draft again); whoever corrects it prepared it. */
export function updateBudget(
  id: string,
  input: Pick<BudgetInput, 'months' | 'annual' | 'note'>,
  actorId: string
): AccountBudget {
  const b = lineOf(id);
  if (b.status === 'approved') throw new Error('acct.budget.err.approved');
  const months = budgetMonths(input.months, input.annual);
  const note = input.note === undefined ? b.note : input.note.trim() || undefined;
  Object.assign(b, { months, total: sum(months), status: 'draft', preparedBy: actorId, note });
  delete b.decidedBy;
  delete b.decidedAt;
  delete b.decisionNote;
  auditSensitive(actorId, 'finance', 'changed a budget line', b.id);
  return b;
}

export function deleteBudget(id: string, actorId: string) {
  const b = lineOf(id);
  if (b.status === 'approved') throw new Error('acct.budget.err.approved');
  accountBudgets.splice(accountBudgets.indexOf(b), 1);
  auditSensitive(actorId, 'finance', 'deleted a budget line', id);
}

/** The GM or CEO approves drafts, or sends them back with a reason; never a line they prepared. */
export function decideBudgets(ids: string[], approve: boolean, actorId: string, comment?: string): AccountBudget[] {
  const role = roleOfUser(actorId);
  if (!role || !BUDGET_APPROVERS.includes(role)) throw new Error('acct.err.forbidden');
  const note = comment?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('validation.rejectReason');
  const lines = [...new Set(ids)].map(lineOf);
  // All or none, as the backend's transaction.
  for (const b of lines) {
    if (b.status !== 'draft') throw new Error('acct.budget.err.notDraft');
    if (b.preparedBy === actorId) throw new Error('acct.budget.err.own');
  }
  const at = new Date().toISOString();
  lines.forEach((b) => {
    Object.assign(b, { status: approve ? 'approved' : 'rejected', decidedBy: actorId, decidedAt: at });
    if (note) b.decisionNote = note;
    else delete b.decisionNote;
    auditSensitive(actorId, 'finance', `${approve ? 'approved' : 'sent back'} a budget line`, b.id);
  });
  return lines;
}

/** The lines, newest year first, then by account code and cost centre; one year when given. */
export const listBudgets = (year?: number) =>
  accountBudgets
    .filter((b) => !year || b.fiscalYear === year)
    .sort(
      (a, b) =>
        b.fiscalYear - a.fiscalYear ||
        a.accountCode.localeCompare(b.accountCode) ||
        (a.costCentre ?? '').localeCompare(b.costCentre ?? '')
    );

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

/**
 * The approved budget of each account for a period: each month's amount (of the line's fiscal year, from its start
 * month) times the share of its days inside the period. With a cost centre only its lines; without one every line (the
 * whole company).
 */
export function budgetForPeriod(from: string, to: string, centre?: string): Map<string, number> {
  const [start, end] = [utc(from), utc(to)];
  const out = new Map<string, number>();
  accountBudgets
    .filter((b) => b.status === 'approved' && (!centre || b.costCentre === centre))
    .forEach((b) =>
      b.months.forEach((amount, i) => {
        const first = (b.startMonth ?? 1) - 1 + i;
        const mStart = Date.UTC(b.fiscalYear, first, 1);
        const mEnd = Date.UTC(b.fiscalYear, first + 1, 1) - DAY;
        const lo = Math.max(mStart, start);
        const hi = Math.min(mEnd, end);
        if (hi < lo) return;
        const days = Math.round((hi - lo) / DAY) + 1;
        const inMonth = Math.round((mEnd - mStart) / DAY) + 1;
        out.set(b.accountId, (out.get(b.accountId) ?? 0) + (amount * days) / inMonth);
      })
    );
  return new Map([...out].map(([k, v]) => [k, round2(v)]));
}

/** Actual against budget: the variance (actual less budget) and its percent of the budget (null without one). */
export function compareBudget(actual: number, budget: number): BudgetComparison {
  const variance = round2(actual - budget);
  return {
    budget,
    variance,
    variancePercent: budget !== 0 ? Math.round((variance * 1000) / Math.abs(budget)) / 10 : null
  };
}

/* ---------- import from Excel (the backend's BudgetRows) ---------- */

export const BUDGET_MONTH_FIELDS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec'
] as const;
export const budgetImportTemplate = [
  'fiscalYear',
  'accountCode',
  'costCentre',
  'annual',
  ...BUDGET_MONTH_FIELDS,
  'note'
];
export const budgetImportRequired = ['fiscalYear', 'accountCode'];

type Row = Record<string, string>;

/** What the books hold for previewing a budget file. */
export interface BudgetImportContext {
  accounts: Pick<Account, 'id' | 'code' | 'type' | 'isHeader' | 'active'>[];
  centres: string[];
  /** year|account code|cost centre of every line on file. */
  known: string[];
}

export const budgetImportContext = (): BudgetImportContext => ({
  accounts,
  centres: activeCentres(),
  known: accountBudgets.map((b) => budgetRowKey(String(b.fiscalYear), b.accountCode, b.costCentre))
});

export const budgetRowKey = (year: string, code: string, centre?: string) =>
  `${year.trim()}|${code.trim()}|${(centre ?? '').trim()}`.toLowerCase();

export const budgetRowId = (v: Row) => budgetRowKey(v.fiscalYear, v.accountCode, v.costCentreId ?? v.costCentre);

/** Checks one row of a budget file: fixes its values in place and adds reasons to `errors`. */
export function checkBudgetRow(
  v: Row,
  errors: string[],
  context: BudgetImportContext,
  amount: (v: Row, field: string, errors: string[]) => number | null
) {
  if (v.fiscalYear && (!/^\d{4}$/.test(v.fiscalYear) || +v.fiscalYear < 2000 || +v.fiscalYear > 2100))
    errors.push('migration.errors.budgetYear');
  if (v.accountCode) {
    const account = context.accounts.find((a) => a.code.toLowerCase() === v.accountCode.trim().toLowerCase());
    if (!account) errors.push('migration.errors.unknownAccount');
    else if (account.isHeader) errors.push('migration.errors.headerAccount');
    else if (!account.active) errors.push('migration.errors.inactiveAccount');
    else if (account.type !== 'revenue' && account.type !== 'expense') errors.push('migration.errors.budgetAccount');
    else {
      v.accountId = account.id;
      v.accountCode = account.code;
    }
  }
  if (v.costCentre) {
    const centre = context.centres.find((c) => c.toLowerCase() === v.costCentre.trim().toLowerCase());
    if (centre) v.costCentreId = centre;
    else errors.push('migration.errors.unknownCostCentre');
  }
  const annual = amount(v, 'annual', errors);
  const given = BUDGET_MONTH_FIELDS.filter((m) => v[m]);
  if (!given.length && annual === null) {
    errors.push('migration.errors.budgetAmounts');
    return;
  }
  if (given.length) {
    let total = 0;
    BUDGET_MONTH_FIELDS.forEach((m) => {
      v[m] ||= '0';
      total += amount(v, m, errors) ?? 0;
    });
    if (annual !== null && Math.abs(annual - total) > 0.005) errors.push('migration.errors.budgetTotal');
  }
}

/** An accepted row becomes a draft line; a year, account and cost centre budgeted since the preview is left alone. */
export function applyBudgetRow(v: Row, actorId: string) {
  const centre = v.costCentreId || undefined;
  if (budgetTaken(Number(v.fiscalYear), v.accountId, centre)) return;
  // The columns are calendar months; the line's amounts run from the fiscal year's first month.
  const months =
    v.jan || v.dec
      ? fiscalMonthOrder(fiscalStartMonth()).map((m) => Number(v[BUDGET_MONTH_FIELDS[m - 1]] || 0))
      : undefined;
  createBudget(
    {
      fiscalYear: Number(v.fiscalYear),
      accountId: v.accountId,
      costCentre: centre,
      months,
      annual: months ? undefined : Number(v.annual),
      note: v.note
    },
    actorId,
    true
  );
}
