import type { BranchId, DeptId, L, SystemId } from '../../types/domain';
import { bills, invoices, payments, pettyCash, tickets } from '../../data/finance';
import { attendance, evaluations, profileOf } from '../../data/hr';
import { clientById } from '../../data/clients';
import { deals } from '../../data/deals';
import { employees, salesEngineers } from '../../data/employees';
import { contracts, leads, quotations } from '../../data/chain';
import { costPostings, purchaseOrders, purchaseRequests } from '../../data/procurement';
import { checklists, projects, techTasks } from '../../data/projects';
import { campaignRecords } from '../../data/marketing';
import { aging, issued, ledger, openBalance, shareBySystem } from '../../utils/finance';
import { periodsFor, type Period, type RangeId } from '../../utils/periods';
import { financials, recognizedRevenue } from '../../utils/projects';
import {
  achievedIn,
  departmentValues,
  periodTotals,
  quoteConversion,
  slaCompliance,
  trend,
  type PeriodTotals
} from '../dashboard/calculations';
import { resultByDay } from '../accounting/engine';
import { wonTargetFor } from '../settings/engine';
import { conversionSteps } from '../sales/quotationConversion';
import {
  clientInScope,
  dealInScope,
  projectInScope,
  recordInScope,
  type DashboardScope,
  type ScopeLookups
} from '../../lib/dashboardScope';

/** The monthly won-value target of the salespeople in scope: one person, a branch's team, or everyone. */
export function targetFor(scope: DashboardScope): number {
  return salesEngineers
    .filter((e) => (!scope.branch || e.branch === scope.branch) && (!scope.owner || e.id === scope.owner))
    .reduce((s, e) => s + wonTargetFor(e.id), 0);
}

/** The records the engine looks scope rules up in. */
const engineLookups: ScopeLookups = {
  client: (id) => clientById[id],
  project: (id) => projects.find((p) => p.id === id)
};

/** A branch id (older callers) or the dashboard's full filter set. */
export type ScopeInput = 'all' | BranchId | DashboardScope;
export const scopeOf = (input: ScopeInput): DashboardScope =>
  typeof input === 'string' ? (input === 'all' ? {} : { branch: input }) : input;

/**
 * The records behind every company figure, narrowed by the dashboard filters (DASH-01, rules in dashboardScope.ts).
 * Overheads (payroll and petty cash) are shared by branch and department headcount. A project manager or salesperson
 * view has no fair basis to share them, so it leaves them out and its profit is a contribution before overheads.
 */
export function branchRecords(input: ScopeInput) {
  const scope = scopeOf(input);
  const narrow = Boolean(scope.pm || scope.owner);
  const here = (clientId?: string) => !clientId || clientInScope(clientId, scope, engineLookups);
  const inv = invoices.filter((i) => recordInScope(i, scope, engineLookups));
  const live = projects.filter((p) => projectInScope(p, scope, engineLookups));
  const liveIds = new Set(live.map((p) => p.id));
  // Bills with no project are company overheads: only the whole-company view carries them.
  const billRows = bills.filter((b) => (b.projectId ? liveIds.has(b.projectId) : !narrow && !scope.branch));
  const staff = employees.filter(
    (e) => (!scope.branch || e.branch === scope.branch) && (!scope.dept || e.dept === scope.dept)
  );
  const staffShare = narrow ? 0 : staff.length / employees.length;
  const petty = narrow ? [] : pettyCash;
  const signed = live.map((p) => ({ date: p.startDate, value: p.value, currency: p.currency }));
  // ACC-02: the books, whole or (a branch, manager or salesperson) only what they hold on its projects.
  const books = () => resultByDay(narrow || scope.branch ? liveIds : undefined);
  return { scope, here, inv, live, billRows, staffShare, petty, signed, books, overheads: !narrow };
}

/** Sales, revenue, expenses and profit of a branch for any period. */
export function companyTotals(branch: ScopeInput, period: Period): PeriodTotals {
  const { inv, signed, books } = branchRecords(branch);
  return periodTotals({ invoices: inv, contracts: signed, books: books() }, period);
}

/** One calculation for every dashboard: everything comes from the live records. */
export function companyFigures(branch: ScopeInput = 'all') {
  const { scope, here, inv, live, billRows, staffShare, petty, signed, books, overheads } = branchRecords(branch);
  const pay = payments.filter((p) =>
    p.billId
      ? billRows.some((b) => b.id === p.billId)
      : p.invoiceId
        ? inv.some((i) => i.id === p.invoiceId)
        : p.clientId
          ? here(p.clientId)
          : overheads
  );
  const monthlyTarget = targetFor(scope);

  const months = ledger({
    payments: pay,
    books: books(),
    petty,
    contracts: signed,
    monthlyTarget,
    payroll: monthlyPayroll() * staffShare
  });

  const open = inv.filter((i) => issued(i) && openBalance(i) > 0);
  const overdue = inv.filter((i) => i.status === 'overdue');
  const bySystemMap = new Map<SystemId, number>();
  const byClient = new Map<string, { revenue: number; projects: Set<string> }>();
  const byCity = new Map<string, number>();
  inv.filter(issued).forEach((i) => {
    const value = i.net;
    const p = projects.find((x) => x.id === i.projectId);
    if (p) shareBySystem(p.systems, value, bySystemMap);
    const row = byClient.get(i.clientId) ?? { revenue: 0, projects: new Set<string>() };
    row.revenue += value;
    if (p) row.projects.add(p.id);
    byClient.set(i.clientId, row);
    const city = clientById[i.clientId].cityId;
    byCity.set(city, (byCity.get(city) ?? 0) + value);
  });

  const marginByProject = live
    .filter((p) => p.status !== 'planning')
    .map((p) => ({ project: p, margin: financials(p, costPostings).margin }));
  const paid = inv.filter(issued).reduce((s, i) => s + i.paid, 0);
  /** FIN-03: four numbers that are easy to confuse, kept apart: signed value, invoiced, verified cash, earned revenue. */
  const running = live.filter((p) => p.status !== 'completed');
  const portfolio = {
    projects: running.length,
    contractValue: running.reduce((s, p) => s + p.value, 0),
    cashCollected: running.reduce((s, p) => s + p.received, 0),
    /** FIN-03: billed on those projects, net of VAT, after approved credit notes; drafts, rejected and void excluded. */
    invoiced: inv
      .filter((i) => issued(i) && i.kind !== 'amc' && i.kind !== 'service' && running.some((p) => p.id === i.projectId))
      .reduce((s, i) => s + i.net, 0),
    recognizedRevenue: running.reduce((s, p) => s + recognizedRevenue(p), 0)
  };
  const billed = inv.filter(issued).reduce((s, i) => s + i.total, 0);

  return {
    months,
    receivables: aging(
      open,
      (i) => i.dueDate,
      (i) => openBalance(i)
    ),
    payables: aging(
      billRows.filter((b) => b.amount > b.paid),
      (b) => b.dueDate,
      (b) => b.amount - b.paid
    ),
    overdueCount: overdue.length,
    overdueAmount: overdue.reduce((s, i) => s + openBalance(i), 0),
    bySystem: [...bySystemMap].map(([system, value]) => ({ system, value })).sort((a, b) => b.value - a.value),
    byCity: [...byCity].map(([cityId, value]) => ({ cityId, value })).sort((a, b) => b.value - a.value),
    topClients: [...byClient]
      .map(([clientId, r]) => ({ clientId, revenue: r.revenue, projects: r.projects.size }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6),
    marginByProject,
    portfolio,
    collectionRate: billed ? (paid / billed) * 100 : 0
  };
}

/**
 * Sales records (leads, quotations, deals, contracts) that pass the branch and salesperson filters. Records imported
 * from an old system (`migrated`) are history and count in no sales figure.
 */
export function salesInScope<T extends { clientId?: string; ownerId: string; migrated?: boolean }>(
  rows: T[],
  input: ScopeInput = 'all'
): T[] {
  const scope = scopeOf(input);
  return rows.filter((r) => !r.migrated && dealInScope(r, scope, engineLookups));
}

export function funnelFigures(scope: ScopeInput = 'all') {
  const own = { leads: salesInScope(leads, scope), quotes: salesInScope(quotations, scope) };
  const won = salesInScope(deals, scope).filter((d) => d.stage === 'won' || d.stage === 'handover').length;
  const steps: [string, L, number][] = [
    ['leads', { en: 'Leads', ar: 'عملاء محتملون' }, own.leads.length],
    ['contacted', { en: 'Assigned', ar: 'تم التعيين' }, own.leads.filter((l) => l.status !== 'new').length],
    ['surveys', { en: 'Clients', ar: 'عملاء' }, own.leads.filter((l) => l.status === 'converted').length],
    ['quotes', { en: 'Quotations', ar: 'عروض أسعار' }, own.quotes.length],
    ['won', { en: 'Projects won', ar: 'مشاريع مكسوبة' }, won]
  ];

  return steps.map(([key, label, value]) => ({ key, label, value }));
}

/** Quote conversion of the quotations sent in a period, by count and by value (excl. VAT). */
export function quoteConversionIn(period: Period, scope: ScopeInput = 'all') {
  const quotes = salesInScope(quotations, scope);
  const net = new Map(quotes.map((q) => [q.id, q.net]));
  return quoteConversion(conversionSteps(quotes, contracts, deals), (id) => net.get(id) ?? 0, period);
}

type MetricFormat = 'percent' | 'money' | 'days';

export interface DepartmentScore {
  dept: DeptId;
  score: number;
  metric: L;
  value: number;
  format: MetricFormat;
  trend: number;
  goodWhenDown?: boolean;
}

const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));

/** Department scorecards, each from one real metric, with the change since the previous period. */
export function departmentFigures(range: RangeId = '30d'): DepartmentScore[] {
  // Imported sales history is left out of the department scores.
  const records = {
    deals: deals.filter((d) => !d.migrated),
    campaigns: campaignRecords,
    leads: leads.filter((l) => !l.migrated),
    quotations: quotations.filter((q) => !q.migrated),
    checklists,
    projects,
    purchaseOrders,
    invoices,
    attendance
  };
  const periods = periodsFor(range);
  const now = { ...departmentValues(records, Infinity), maintenance: slaCompliance(tickets, periods.current) };
  const before = {
    ...departmentValues(records, periods.previous.end),
    maintenance: slaCompliance(tickets, periods.previous)
  };
  const change = (dept: keyof typeof now) => trend(now[dept] ?? 0, before[dept] ?? 0);
  const approved = purchaseRequests.filter((r) => r.status !== 'pending').length;
  const winRate = now.sales ?? 0;
  const costPerLead = now.marketing ?? 0;
  const quotedShare = now.presales ?? 0;
  const qcRate = now.technical ?? 0;
  const onTrack = now.projects ?? 0;
  const delivered = now.procurement ?? 0;
  const collection = now.finance ?? 0;
  const presence = now.hr ?? 0;
  const inSla = now.maintenance ?? 0;
  return [
    {
      dept: 'sales',
      score: clamp(winRate),
      metric: { en: 'Win rate', ar: 'نسبة الفوز' },
      value: winRate,
      format: 'percent',
      trend: change('sales')
    },
    {
      dept: 'marketing',
      score: clamp(100 - costPerLead / 110),
      metric: { en: 'Cost per lead', ar: 'تكلفة العميل المحتمل' },
      value: costPerLead,
      format: 'money',
      trend: change('marketing'),
      goodWhenDown: true
    },
    {
      dept: 'presales',
      score: clamp(quotedShare),
      metric: { en: 'Quotations submitted', ar: 'العروض المقدمة' },
      value: quotedShare,
      format: 'percent',
      trend: change('presales')
    },
    {
      dept: 'technical',
      score: clamp(qcRate),
      metric: { en: 'QC pass rate', ar: 'نسبة نجاح الجودة' },
      value: qcRate,
      format: 'percent',
      trend: change('technical')
    },
    {
      dept: 'projects',
      score: clamp(onTrack),
      metric: { en: 'Projects on track', ar: 'مشاريع في المسار' },
      value: onTrack,
      format: 'percent',
      trend: change('projects')
    },
    {
      dept: 'procurement',
      score: clamp(delivered + pct(approved, purchaseRequests.length) * 0.2),
      metric: { en: 'Orders delivered', ar: 'الأوامر الموردة' },
      value: delivered,
      format: 'percent',
      trend: change('procurement')
    },
    {
      dept: 'finance',
      score: clamp(collection),
      metric: { en: 'Collection rate', ar: 'نسبة التحصيل' },
      value: collection,
      format: 'percent',
      trend: change('finance')
    },
    {
      dept: 'hr',
      score: clamp(presence),
      metric: { en: 'Attendance rate', ar: 'نسبة الحضور' },
      value: presence,
      format: 'percent',
      trend: change('hr')
    },
    {
      dept: 'maintenance',
      score: clamp(inSla),
      metric: { en: 'SLA compliance', ar: 'الالتزام بالخدمة' },
      value: inSla,
      format: 'percent',
      trend: change('maintenance')
    }
  ];
}

/** Score per employee from their own evaluation, with real task counts for field staff. */
export function employeeFigures(branch: ScopeInput = 'all') {
  const scope = scopeOf(branch);
  return employees
    .filter((e) => (!scope.branch || e.branch === scope.branch) && (!scope.dept || e.dept === scope.dept))
    .map((e) => {
      // Imported history (past cycles, old attendance) is left out of the current figures.
      const ev = evaluations.find((x) => x.employeeId === e.id && !x.migrated);
      const own = techTasks.filter((x) => x.assigneeId === e.id);
      const done = own.filter((x) => x.status === 'done');
      const score = Math.round((ev?.rating ?? 3.5) * 20);
      const days = attendance.filter((a) => a.employeeId === e.id && !a.migrated);
      return {
        id: e.id,
        dept: e.dept,
        title: e.title,
        tasks: own.length ? done.length : (ev?.kpis.length ?? 0),
        onTime: pct(days.filter((a) => a.status === 'present').length, days.length),
        score
      };
    });
}

export const slaBreaches = () =>
  tickets.filter((x) => !x.firstResponseAt && x.slaDue < new Date().toISOString()).length;
/** Contract value an engineer signed in the current calendar month, in AED. */
export function achievedBy(id: string, range: RangeId = 'month'): number {
  return achievedIn(
    contracts.filter((c) => !c.migrated),
    id,
    periodsFor(range).current
  );
}

export const monthlyPayroll = () =>
  employees.reduce((s, e) => {
    const p = profileOf(e.id);
    return s + (p?.basic ?? 0) + (p?.allowances ?? 0);
  }, 0);
