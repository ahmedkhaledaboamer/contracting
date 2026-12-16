import type { Client, Currency, Deal, DeptId } from '../../types/domain';
import type { AttendanceRecord, Bill, Invoice, Ticket } from '../../types/backoffice';
import type { Checklist, Project, PurchaseOrder } from '../../types/operations';
import type { CampaignRecord, Contract, Lead, Quotation } from '../../types/records';
import { collectableBalance, isDisputed, issued, openBalance, retentionHeld, type BookRow } from '../../utils/finance';
import { businessDay, inPeriod, monthsIn, type Period } from '../../utils/periods';

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const at = (iso: string) => new Date(iso).getTime();

export interface TotalsInput {
  invoices: Invoice[];
  contracts: { date: string; value: number; currency: Currency }[];
  /** ACC-02: revenue and expenses by day, as the books have them. */
  books: BookRow[];
}

export interface PeriodTotals {
  sales: number;
  /** Invoices issued, net of VAT: billing, not earnings. */
  invoiced: number;
  revenue: number;
  expenses: number;
  profit: number;
}

/** Sales, invoices, and the books' revenue, expenses and profit for any period, in AED (ACC-02: as the P&L). */
export function periodTotals(input: TotalsInput, period: Period): PeriodTotals {
  const sales = input.contracts.filter((c) => inPeriod(c.date, period)).reduce((s, c) => s + c.value, 0);
  const invoiced = input.invoices
    .filter((i) => issued(i) && inPeriod(i.issueDate, period))
    .reduce((s, i) => s + i.net, 0);
  const [from, to] = [businessDay(period.start), businessDay(period.end - 1)];
  const of = (type: BookRow['type']) =>
    round2(
      input.books.filter((r) => r.type === type && r.date >= from && r.date <= to).reduce((s, r) => s + r.amount, 0)
    );
  const [revenue, expenses] = [of('revenue'), of('expense')];
  return { sales, invoiced, revenue, expenses, profit: round2(revenue - expenses) };
}

type ProjectDates = Pick<Project, 'startDate' | 'status' | 'health'>;

/** Projects that had started by `time` and are not finished. Records keep only their current status. */
export function openProjectsAt(projects: ProjectDates[], time: number): number {
  return projects.filter((p) => p.status !== 'completed' && at(p.startDate) < time).length;
}

export function delayedProjectsAt(projects: ProjectDates[], time: number): number {
  return projects.filter((p) => p.status !== 'completed' && p.health === 'delayed' && at(p.startDate) < time).length;
}

export function newClientsIn(clients: Pick<Client, 'since'>[], period: Period): number {
  return clients.filter((c) => inPeriod(c.since, period)).length;
}

const isWon = (d: Pick<Deal, 'stage'>) => d.stage === 'won' || d.stage === 'handover';

/**
 * Quote conversion (KPI definitions): of the quotations sent to customers in the period (one cohort, the latest
 * version of each, as in the conversion report), the share won (contract signed), by count and separately by value.
 */
export function quoteConversion(
  steps: { quotationId: string; createdAt: string; sent: boolean; signed: boolean }[],
  valueOf: (quotationId: string) => number,
  period: Period
): { count: number; value: number } {
  const cohort = steps.filter((s) => s.sent && inPeriod(s.createdAt, period));
  const won = cohort.filter((s) => s.signed);
  const value = (rows: typeof cohort) => rows.reduce((s, r) => s + valueOf(r.quotationId), 0);
  return { count: round2(pct(won.length, cohort.length)), value: round2(pct(value(won), value(cohort))) };
}

/** Contract value signed by one engineer in a period, in AED. */
export function achievedIn(contracts: Contract[], ownerId: string, period: Period): number {
  return contracts
    .filter((c) => c.ownerId === ownerId && c.signedAt && inPeriod(c.signedAt, period))
    .reduce((s, c) => s + c.value, 0);
}

export interface DepartmentRecords {
  deals: Pick<Deal, 'stage' | 'createdAt'>[];
  campaigns: Pick<CampaignRecord, 'spent' | 'startDate'>[];
  leads: Pick<Lead, 'createdAt'>[];
  quotations: Pick<Quotation, 'status' | 'createdAt'>[];
  checklists: Pick<Checklist, 'kind' | 'items' | 'date'>[];
  projects: ProjectDates[];
  purchaseOrders: Pick<PurchaseOrder, 'delivery' | 'createdAt' | 'migrated'>[];
  invoices: Invoice[];
  attendance: Pick<AttendanceRecord, 'status' | 'date' | 'migrated'>[];
}

export type DepartmentValues = Record<Exclude<DeptId, 'management'>, number>;

/**
 * The headline metric of each department, using only the records that existed at `time`. Maintenance (SLA compliance)
 * is measured over a period instead: slaCompliance.
 */
export function departmentValues(r: DepartmentRecords, time: number): Partial<DepartmentValues> {
  const before = (iso: string) => at(iso) < time;
  const deals = r.deals.filter((d) => before(d.createdAt));
  const won = deals.filter(isWon).length;
  const lost = deals.filter((d) => d.stage === 'lost').length;
  const spent = r.campaigns.filter((c) => before(c.startDate)).reduce((s, c) => s + c.spent, 0);
  const leads = r.leads.filter((l) => before(l.createdAt)).length;
  const quotes = r.quotations.filter((q) => before(q.createdAt));
  const checks = r.checklists
    .filter((c) => c.kind === 'qc' && before(c.date))
    .flatMap((c) => c.items)
    .filter((i) => i.state !== 'pending');
  const open = r.projects.filter((p) => p.status !== 'completed' && before(p.startDate));
  const orders = r.purchaseOrders.filter((o) => !o.migrated && before(o.createdAt));
  const billed = r.invoices.filter((i) => issued(i) && before(i.issueDate));
  const days = r.attendance.filter((a) => !a.migrated && before(a.date));

  return {
    sales: pct(won, won + lost),
    marketing: spent / Math.max(leads, 1),
    presales: pct(quotes.filter((q) => q.status !== 'draft').length, quotes.length),
    technical: pct(checks.filter((i) => i.state === 'pass').length, checks.length),
    projects: pct(open.filter((p) => p.health === 'onTrack').length, open.length),
    procurement: pct(orders.filter((o) => o.delivery === 'delivered').length, orders.length),
    finance: pct(
      billed.reduce((s, i) => s + i.paid, 0),
      billed.reduce((s, i) => s + i.total, 0)
    ),
    hr: pct(days.filter((a) => a.status === 'present' || a.status === 'late').length, days.length)
  };
}

/** Change between two readings, to one decimal place. */
export function trend(current: number, previous: number): number {
  return Math.round((current - previous) * 10) / 10;
}

/* ---------- management dashboard sections (requirements v0.2 §3, defined in metricDictionary.ts) ---------- */

const DAY_MS = 86_400_000;
const round2 = (v: number) => Math.round(v * 100) / 100;
const isOpenDeal = (d: Pick<Deal, 'stage'>) => d.stage !== 'won' && d.stage !== 'handover' && d.stage !== 'lost';

/**
 * When a deal was closed: won when its contract was signed, lost when the Sales Manager approved the request to close
 * it. Records from before either was kept fall back to the creation date.
 */
export function closedAt(
  d: Pick<Deal, 'id' | 'stage' | 'createdAt' | 'lostRequests'>,
  signedAtOf: Map<string, string>
): string | undefined {
  if (isWon(d)) return signedAtOf.get(d.id) ?? d.createdAt;
  if (d.stage !== 'lost') return undefined;
  const approved = (d.lostRequests ?? []).filter((r) => r.status === 'approved' && r.decidedAt);
  return approved[approved.length - 1]?.decidedAt ?? d.createdAt;
}

/** DASH-05 sales performance for a period. */
export function salesPerformance(
  input: {
    deals: Pick<Deal, 'id' | 'stage' | 'value' | 'createdAt' | 'lostRequests'>[];
    contracts: Pick<Contract, 'dealId' | 'value' | 'signedAt'>[];
    monthlyTarget: number;
    probability: (stage: string) => number;
  },
  period: Period
) {
  const signed = input.contracts.filter((c) => c.signedAt && inPeriod(c.signedAt, period));
  const achieved = signed.reduce((s, c) => s + c.value, 0);
  const target = round2(input.monthlyTarget * monthsIn(period));
  const open = input.deals.filter(isOpenDeal);
  // Win rate: deals closed in the period, won ÷ (won + lost).
  const signedAtOf = new Map(input.contracts.flatMap((c) => (c.signedAt ? [[c.dealId, c.signedAt] as const] : [])));
  const closed = input.deals.filter((d) => {
    const when = closedAt(d, signedAtOf);
    return when !== undefined && inPeriod(when, period);
  });
  const won = closed.filter(isWon).length;
  const lost = closed.filter((d) => d.stage === 'lost').length;
  const createdOf = new Map(input.deals.map((d) => [d.id, d.createdAt]));
  const cycles = signed
    .map((c) => (createdOf.has(c.dealId) ? (at(c.signedAt!) - at(createdOf.get(c.dealId)!)) / DAY_MS : undefined))
    .filter((d): d is number => d !== undefined && d >= 0);
  return {
    target,
    achieved,
    achievementPct: round2(pct(achieved, target)),
    openPipeline: open.reduce((s, d) => s + d.value, 0),
    weightedPipeline: round2(open.reduce((s, d) => s + (d.value * input.probability(d.stage)) / 100, 0)),
    winRate: round2(pct(won, won + lost)),
    avgDealSize: signed.length ? round2(achieved / signed.length) : 0,
    cycleDays: cycles.length ? Math.round(cycles.reduce((s, d) => s + d, 0) / cycles.length) : 0
  };
}

/** DASH-02 and DASH-03: the four revenue figures kept apart, and profit and margins on the same basis. */
export function revenueAndProfit(
  input: {
    totals: PeriodTotals;
    payments: { direction: 'in' | 'out'; status: string; date: string; amount: number }[];
    /** Direct project cost in the period: material issued to projects and site bills charged to a project. */
    directCost: number;
    /** Revenue recognized in the period: contract value × approved progress made in it (utils/projects.ts). */
    recognizedRevenue: number;
  },
  period: Period
) {
  const { totals } = input;
  const cashReceived = input.payments
    .filter((p) => p.direction === 'in' && p.status === 'verified' && inPeriod(p.date, period))
    .reduce((s, p) => s + p.amount, 0);
  // KPI definitions: both margins are on the revenue recognized in the period.
  const recognized = round2(input.recognizedRevenue);
  const grossProfit = round2(recognized - input.directCost);
  return {
    signedSales: totals.sales,
    invoicedRevenue: totals.invoiced,
    recognizedRevenue: recognized,
    cashReceived: round2(cashReceived),
    directCost: round2(input.directCost),
    grossProfit,
    grossMargin: round2(pct(grossProfit, recognized)),
    expenses: totals.expenses,
    netProfit: totals.profit,
    netMargin: round2(pct(totals.profit, recognized))
  };
}

/**
 * DASH-04 forecast: closing cash plus customer balances falling due in the next 30 days, less supplier balances due
 * by then (overdue ones included: they must be paid) and one month of payroll.
 */
export function cashForecast(
  input: {
    closing: number;
    invoices: Pick<Invoice, 'status' | 'total' | 'paid' | 'dueDate' | 'retention' | 'writeOff'>[];
    bills: Pick<Bill, 'amount' | 'paid' | 'dueDate'>[];
    monthlyPayroll: number;
  },
  nowMs: number
) {
  const horizon = nowMs + 30 * DAY_MS;
  const open = input.invoices.filter((i) => issued(i as Invoice) && openBalance(i) > 0.004);
  // Retention held back comes in on its release date, not the invoice due date (DASH-07).
  const inWindow = (iso: string) => at(iso) >= nowMs && at(iso) <= horizon;
  const inflow =
    open.filter((i) => inWindow(i.dueDate)).reduce((s, i) => s + collectableBalance(i), 0) +
    open.reduce((s, i) => s + (i.retention && inWindow(i.retention.releaseDate) ? retentionHeld(i) : 0), 0);
  const overdueAr = open.filter((i) => at(i.dueDate) < nowMs).reduce((s, i) => s + collectableBalance(i), 0);
  const outflow =
    input.bills
      .filter((b) => b.amount > b.paid && at(b.dueDate) <= horizon)
      .reduce((s, b) => s + b.amount - b.paid, 0) + input.monthlyPayroll;
  return {
    inflow30: round2(inflow),
    outflow30: round2(outflow),
    forecast30: round2(input.closing + inflow - outflow),
    overdueAr: round2(overdueAr)
  };
}

/**
 * DASH-07 collections: due (not yet), overdue, retention held back and disputed balances, and who chases each
 * client's balance (the client's owner). Retention held is neither due nor overdue until released, so
 * due + overdue + retention = the open receivables. Disputed balances stay in due or overdue and are also shown apart.
 */
export function collectionFigures(
  invoices: Pick<
    Invoice,
    'status' | 'total' | 'paid' | 'dueDate' | 'clientId' | 'retention' | 'dispute' | 'writeOff'
  >[],
  ownerOf: (clientId: string) => string | undefined,
  nowMs: number
) {
  const open = invoices.filter((i) => issued(i as Invoice) && openBalance(i) > 0.004);
  const byOwner = new Map<string, { employeeId: string; outstanding: number; overdue: number; invoices: number }>();
  let due = 0;
  let overdue = 0;
  let retention = 0;
  let disputed = 0;
  let disputedCount = 0;
  open.forEach((i) => {
    const held = retentionHeld(i);
    retention += held;
    if (isDisputed(i)) {
      disputed += openBalance(i);
      disputedCount += 1;
    }
    const balance = openBalance(i) - held;
    const late = at(i.dueDate) < nowMs;
    if (late) overdue += balance;
    else due += balance;
    const key = ownerOf(i.clientId) ?? '';
    const row = byOwner.get(key) ?? { employeeId: key, outstanding: 0, overdue: 0, invoices: 0 };
    row.outstanding += balance;
    if (late) row.overdue += balance;
    row.invoices += 1;
    byOwner.set(key, row);
  });
  return {
    due: round2(due),
    overdue: round2(overdue),
    retention: round2(retention),
    disputed: round2(disputed),
    disputedCount,
    owners: [...byOwner.values()]
      .map((r) => ({ ...r, outstanding: round2(r.outstanding), overdue: round2(r.overdue) }))
      .sort((a, b) => b.overdue - a.overdue || b.outstanding - a.outstanding)
  };
}

/**
 * DSO (KPI definitions): closing receivables ÷ invoiced revenue for the period × days in the period. Both sides include
 * VAT; closing receivables are the open balances of invoices issued by the period end.
 */
export function dsoDays(
  invoices: Pick<Invoice, 'status' | 'issueDate' | 'total' | 'paid' | 'writeOff'>[],
  period: Period,
  nowMs: number
): number {
  const billed = invoices.filter((i) => issued(i as Invoice));
  const invoiced = billed.filter((i) => inPeriod(i.issueDate, period)).reduce((s, i) => s + i.total, 0);
  const closing = billed
    .filter((i) => at(i.issueDate) < period.end)
    .reduce((s, i) => s + Math.max(0, openBalance(i)), 0);
  const days = Math.max(1, Math.round((Math.min(nowMs, period.end) - period.start) / DAY_MS));
  return invoiced > 0 ? Math.round((closing / invoiced) * days) : 0;
}

/**
 * SLA compliance (KPI definitions): tickets closed in the period that met their SLA ÷ tickets closed in the period.
 * The SLA set per priority is the first-response time, so a ticket met it when it was answered by its SLA due time.
 */
export function slaCompliance(
  tickets: Pick<Ticket, 'resolvedAt' | 'firstResponseAt' | 'slaDue'>[],
  period: Period
): number {
  const closed = tickets.filter((t) => t.resolvedAt && inPeriod(t.resolvedAt, period));
  const met = closed.filter((t) => t.firstResponseAt && at(t.firstResponseAt) <= at(t.slaDue));
  return pct(met.length, closed.length);
}

/** One project's inputs for DASH-06, worked out by the caller from the live records. */
export interface ProjectHealthInput {
  id: string;
  code: string;
  title: Project['title'];
  clientId: string;
  pmId: string;
  status: Project['status'];
  health: Project['health'];
  startDate: string;
  endDate: string;
  /** Approved progress, 0–100. */
  progress: number;
  /** Current budget: baseline + approved variations (BAC). */
  budget: number;
  /** Actual cost to date (AC). */
  actual: number;
  /** Committed and not yet spent: the remaining value of approved, undelivered purchase orders. */
  committed: number;
  /** Forecast cost at completion, summed over the project's cost codes (utils/costForecast.ts). */
  eac: number;
}

/**
 * DASH-06 project health. Per project:
 * - delay days: days past the planned finish while still open;
 * - forecast cost at completion (EAC): per cost code, actual + the larger of the remaining budgeted work and what is
 *   already committed (FIN-05, utils/costForecast.ts), summed;
 * - budget variance (KPI definitions) = actual + committed − current budget (positive is an overrun); a forecast
 *   cost at completion above the budget also marks the project at risk;
 * - forecast finish: start + elapsed ÷ progress (the pace so far), never before today; none while nothing is done.
 */
export function projectHealthFigures(rows: ProjectHealthInput[], nowMs: number) {
  const days = (ms: number) => Math.round(ms / DAY_MS);
  const live = rows.filter((p) => p.status !== 'completed');
  const forecasts = live.map((p) => {
    const start = at(p.startDate);
    const end = at(p.endDate);
    const eac = p.eac;
    const elapsed = nowMs - start;
    let forecastEnd: number | null;
    if (elapsed <= 0) forecastEnd = end;
    else if (p.progress <= 0) forecastEnd = null;
    else forecastEnd = Math.max(start + elapsed / (p.progress / 100), nowMs);
    return {
      id: p.id,
      code: p.code,
      title: p.title,
      clientId: p.clientId,
      pmId: p.pmId,
      health: p.health,
      progress: p.progress,
      plannedEnd: new Date(end).toISOString(),
      forecastEnd: forecastEnd === null ? null : new Date(forecastEnd).toISOString(),
      /** Forecast finish minus planned finish, in days: positive is late. */
      slipDays: forecastEnd === null ? null : days(forecastEnd - end),
      /** Whole days since the planned finish. */
      delayDays: Math.max(0, Math.floor((nowMs - end) / DAY_MS)),
      budget: round2(p.budget),
      eac: round2(eac),
      variance: round2(p.actual + p.committed - p.budget)
    };
  });
  const risky = forecasts
    .filter(
      (r) =>
        r.health !== 'onTrack' ||
        r.delayDays > 0 ||
        r.forecastEnd === null ||
        (r.slipDays ?? 0) > 0 ||
        r.variance > 0.004 ||
        r.eac > r.budget + 0.004
    )
    .sort(
      (a, b) =>
        b.delayDays - a.delayDays || (b.slipDays ?? Infinity) - (a.slipDays ?? Infinity) || b.variance - a.variance
    );
  return {
    open: live.length,
    onTrack: live.filter((p) => p.health === 'onTrack').length,
    atRisk: live.filter((p) => p.health === 'atRisk').length,
    delayed: live.filter((p) => p.health === 'delayed').length,
    completed: rows.length - live.length,
    delayDays: forecasts.reduce((s, r) => s + r.delayDays, 0),
    budget: round2(forecasts.reduce((s, r) => s + r.budget, 0)),
    eac: round2(forecasts.reduce((s, r) => s + r.eac, 0)),
    variance: round2(forecasts.reduce((s, r) => s + r.variance, 0)),
    overBudget: forecasts.filter((r) => r.variance > 0.004).length,
    lateForecast: forecasts.filter((r) => (r.slipDays ?? 0) > 0).length,
    noForecast: forecasts.filter((r) => r.forecastEnd === null).length,
    projects: risky.slice(0, 8)
  };
}
