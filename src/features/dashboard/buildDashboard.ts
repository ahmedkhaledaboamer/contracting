import type { DateRange } from '../../store/filtersSlice';
import { clients } from '../../data/clients';
import { deals } from '../../data/deals';
import { salesEngineers } from '../../data/employees';
import { inventory } from '../../data/inventory';
import type { projects } from '../../data/projects';
import { daysLate, financials, projectProgress, recognizedIn } from '../../utils/projects';
import { forecastByCode } from '../../utils/costForecast';
import { committedCost } from '../ai/predictions';
import { isLowStock } from '../../utils/stock';
import {
  achievedBy,
  branchRecords,
  companyTotals,
  companyFigures,
  departmentFigures,
  employeeFigures,
  funnelFigures,
  monthlyPayroll,
  quoteConversionIn,
  salesInScope,
  scopeOf,
  slaBreaches,
  targetFor,
  type ScopeInput
} from '../backoffice/metrics';
import { scopeIsSet, type DashboardScope } from '../../lib/dashboardScope';
import { pendingCount } from '../backoffice/pending';
import { periodsFor } from '../../utils/periods';
import {
  cashForecast,
  collectionFigures,
  delayedProjectsAt,
  dsoDays,
  newClientsIn,
  openProjectsAt,
  projectHealthFigures,
  revenueAndProfit,
  salesPerformance,
  type PeriodTotals
} from './calculations';
import { stageProbability, wonTargetFor } from '../settings/engine';
import { invoices, payments, tickets } from '../../data/finance';
import { costPostings, purchaseOrders } from '../../data/procurement';
import { contracts } from '../../data/chain';
import { clientById } from '../../data/clients';
import { billNet, issued, openBalance } from '../../utils/finance';
import { BUSINESS_TIME_ZONE, businessDay, inPeriod, type Period } from '../../utils/periods';
import { cashPosition } from '../accounting/engine';
import { budgetUsage } from '../finance/budgetUsage';
import { operationalAlerts } from './alerts';
import { getRole } from '../../lib/permissions';

/** Tickets of the projects in scope, and project-less tickets of in-scope clients when no PM filter is set. */
function ticketsInScope(records: ReturnType<typeof branchRecords>) {
  const ids = new Set(records.live.map((p) => p.id));
  return tickets.filter((x) => (x.projectId ? ids.has(x.projectId) : records.here(x.clientId) && !records.scope.pm));
}

/** DASH-08: the records that need someone to act, most severe first (the full count, and the first ten). */
function alertsFor(records: ReturnType<typeof branchRecords>, nowMs: number) {
  const rows = operationalAlerts(
    {
      invoices: records.inv.filter(issued),
      tickets: ticketsInScope(records),
      projects: records.live,
      items: inventory
    },
    {
      accounts: getRole('accountant').userId,
      store: getRole('storekeeper').userId,
      service: getRole('maintenanceManager').userId
    },
    nowMs
  );
  return { total: rows.length, high: rows.filter((r) => r.severity === 'high').length, rows: rows.slice(0, 10) };
}

/**
 * The proposal's CEO dashboard (p.17), one figure set per card: pipeline, collections, projects, budget risk and
 * maintenance SLA. Each card opens the page behind it.
 */
function glanceFigures(records: ReturnType<typeof branchRecords>) {
  const billed = records.inv.filter(issued);
  const scoped = records.live;
  const dealRows = salesInScope(deals, records.scope);
  const openTickets = ticketsInScope(records).filter((x) => x.status !== 'closed' && x.status !== 'resolved');
  const risky = scoped
    .filter((p) => p.status !== 'completed')
    .map((p) => ({ code: p.code, usage: budgetUsage(p, costPostings, purchaseOrders) }))
    .filter((r) => r.usage.state !== 'ok')
    .sort((a, b) => b.usage.usedPct - a.usage.usedPct);
  return {
    pipeline: {
      new: dealRows.filter((d) => d.stage === 'new').length,
      negotiation: dealRows.filter((d) => d.stage === 'negotiation').length,
      won: dealRows.filter((d) => d.stage === 'won' || d.stage === 'handover').length
    },
    collections: {
      received: billed.reduce((sum, i) => sum + i.paid, 0),
      outstanding: billed.reduce((sum, i) => sum + openBalance(i), 0)
    },
    projects: {
      open: scoped.filter((p) => p.status !== 'completed').length,
      delayed: scoped.filter((p) => p.status !== 'completed' && p.health === 'delayed').length,
      completed: scoped.filter((p) => p.status === 'completed').length
    },
    budget: {
      over: risky.filter((r) => r.usage.state === 'over').length,
      near: risky.filter((r) => r.usage.state === 'near').length,
      top: risky[0]?.code
    },
    sla: {
      open: openTickets.length,
      breached: openTickets.filter((x) => !x.firstResponseAt && x.slaDue < new Date().toISOString()).length
    }
  };
}

export interface Kpi {
  value: number;
  prev: number;
  spark: number[];
}

function liveDelayed(scoped: typeof projects) {
  return scoped
    .filter((p) => p.health === 'delayed' && p.status !== 'completed')
    .slice(0, 4)
    .map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      clientId: p.clientId,
      daysLate: daysLate(p) || 1,
      progress: projectProgress(p),
      pmId: p.pmId
    }));
}

/** FIN-05: a project's budget, actual cost and forecast at completion, summed over its cost codes. */
function costForecast(p: (typeof projects)[number]) {
  const fin = financials(p, costPostings);
  const committed = committedCost({ purchaseOrders }, p.id).amount;
  const { totals } = forecastByCode(
    p,
    { materials: fin.material, labor: fin.labor, other: fin.other },
    { materials: committed },
    projectProgress(p)
  );
  return { budget: totals.budget, actual: totals.actual, committed, eac: totals.eac };
}

/** DASH-06: open, delayed, at-risk and completed projects with delay days, budget variance and forecast finish. */
function projectHealth(scoped: typeof projects) {
  return projectHealthFigures(
    scoped.map((p) => ({
      id: p.id,
      code: p.code,
      title: p.title,
      clientId: p.clientId,
      pmId: p.pmId,
      status: p.status,
      health: p.health,
      startDate: p.startDate,
      endDate: p.endDate,
      progress: projectProgress(p),
      ...costForecast(p)
    })),
    Date.now()
  );
}

/** Books dates are calendar days in business time (UAE), as the dashboard periods are. */
const isoDay = businessDay;

/**
 * The money sections of the dashboard (DASH-02, -03, -04, -05, -07) for one period and branch. Definitions are in
 * metricDictionary.ts; the API's InsightsService computes the same.
 */
function moneySections(records: ReturnType<typeof branchRecords>, period: Period, totals: PeriodTotals) {
  const { scope, here, inv, live, billRows, staffShare } = records;
  const nowMs = Math.min(Date.now(), period.end - 1);
  const projectIds = new Set(live.map((p) => p.id));
  const directCost =
    costPostings
      .filter((c) => projectIds.has(c.projectId) && inPeriod(c.date, period))
      .reduce((s, c) => s + c.amount, 0) +
    billRows.filter((b) => b.projectId && !b.poId && inPeriod(b.issueDate, period)).reduce((s, b) => s + billNet(b), 0);
  const cash = cashPosition(isoDay(period.start), isoDay(nowMs));
  const payroll = monthlyPayroll() * staffShare;
  const monthlyTarget = targetFor(scope);
  const invoiceIds = new Set(inv.map((i) => i.id));
  const received = payments.filter((p) =>
    p.invoiceId ? invoiceIds.has(p.invoiceId) : p.clientId ? here(p.clientId) : !scopeIsSet(scope)
  );
  return {
    finance: revenueAndProfit(
      { totals, payments: received, directCost, recognizedRevenue: recognizedIn(live, period) },
      period
    ),
    cash: {
      ...cash,
      /** The books period behind these figures (the journal drill-down opens it, FIN-02). */
      from: isoDay(period.start),
      to: isoDay(nowMs),
      /** The cash position comes from the books, which are kept for the whole company: filters do not narrow it. */
      companyWide: scopeIsSet(scope),
      ...cashForecast({ closing: cash.closing, invoices: inv, bills: billRows, monthlyPayroll: payroll }, nowMs)
    },
    sales: salesPerformance(
      {
        deals: salesInScope(deals, scope),
        contracts: salesInScope(contracts, scope),
        monthlyTarget,
        probability: stageProbability
      },
      period
    ),
    collections: { ...collectionFigures(inv, (id) => clientById[id]?.ownerId, nowMs), dso: dsoDays(inv, period, nowMs) }
  };
}

/** DASH-10: when the figures were built, and what is still waiting and so not in them yet. */
function freshness() {
  return {
    generatedAt: new Date().toISOString(),
    pendingInvoices: invoices.filter((i) => i.status === 'pendingApproval').length,
    unverifiedReceipts: payments.filter((p) => p.direction === 'in' && p.status === 'pending').length,
    pendingCreditNotes: invoices.reduce(
      (n, i) => n + (i.creditNotes ?? []).filter((c) => c.status === 'pendingApproval').length,
      0
    )
  };
}

/**
 * Every figure below is calculated from the linked records, narrowed by the dashboard filters (DASH-01): `branch`
 * is a branch id (older callers) or the full filter set (branch, department, project manager, salesperson).
 */
export function buildDashboard(range: DateRange, branch: ScopeInput, filters: DashboardScope = {}) {
  const scope: DashboardScope = { ...scopeOf(branch), ...filters };
  const records = branchRecords(scope);
  const c = companyFigures(scope);
  const { months } = c;
  const { current, previous } = periodsFor(range);
  const now = companyTotals(scope, current);
  const before = companyTotals(scope, previous);
  const kpi = (key: Exclude<keyof PeriodTotals, 'invoiced'>): Kpi => ({
    value: now[key],
    prev: before[key],
    spark: months.map((m) => m[key])
  });
  const compare = (value: number, prev: number): Kpi => ({ value, prev, spark: [] });
  const conversion = quoteConversionIn(current, scope);
  const conversionBefore = quoteConversionIn(previous, scope);
  const scoped = records.live;
  const live = scoped.filter((p) => p.status !== 'completed');
  const scopedClients = clients.filter(
    (x) => records.here(x.id) && (!scope.pm || scoped.some((p) => p.clientId === x.id))
  );
  const engineers = salesEngineers
    .filter((e) => (!scope.branch || e.branch === scope.branch) && (!scope.owner || e.id === scope.owner))
    .map((e) => {
      const own = deals.filter((d) => d.ownerId === e.id && !d.migrated);
      const won = own.filter((d) => d.stage === 'won' || d.stage === 'handover').length;
      const lost = own.filter((d) => d.stage === 'lost').length;
      return {
        id: e.id,
        target: wonTargetFor(e.id),
        actual: achievedBy(e.id),
        won,
        winRate: won + lost ? (won / (won + lost)) * 100 : 0
      };
    });

  return {
    /** TC-04: the one period (and time zone) every card, chart and export of this dashboard uses. */
    period: {
      from: businessDay(current.start),
      to: businessDay(Math.min(Date.now(), current.end - 1)),
      timeZone: BUSINESS_TIME_ZONE
    },
    months,
    /** The filters these figures were built with, echoed so exports and drill-downs can state them. */
    scope,
    kpis: {
      sales: kpi('sales'),
      revenue: kpi('revenue'),
      expenses: kpi('expenses'),
      profit: kpi('profit'),
      openProjects: compare(live.length, openProjectsAt(scoped, previous.end)),
      delayedProjects: compare(
        live.filter((p) => p.health === 'delayed').length,
        delayedProjectsAt(scoped, previous.end)
      ),
      newClients: compare(newClientsIn(scopedClients, current), newClientsIn(scopedClients, previous)),
      conversion: compare(conversion.count, conversionBefore.count),
      /** Reported separately from the count (KPI definitions): the share of the quoted value won. */
      conversionValue: compare(conversion.value, conversionBefore.value)
    },
    target: { annual: months.reduce((s, m) => s + m.target, 0), actual: months.reduce((s, m) => s + m.sales, 0) },
    engineers,
    employees: employeeFigures(scope),
    funnel: funnelFigures(scope),
    departments: departmentFigures(range).filter((d) => !scope.dept || d.dept === scope.dept),
    bySystem: c.bySystem,
    byCity: c.byCity.slice(0, 9),
    topClients: c.topClients,
    delayed: liveDelayed(scoped),
    projectHealth: projectHealth(scoped),
    alerts: alertsFor(records, Date.now()),
    attention: {
      approvals: pendingCount(),
      overdueInvoices: c.overdueCount,
      overdueAmount: c.overdueAmount,
      lowStock: inventory.filter(isLowStock).length,
      slaBreaches: slaBreaches()
    },
    receivables: c.receivables,
    glance: glanceFigures(records),
    ...moneySections(records, current, now),
    freshness: freshness()
  };
}

export type DashboardData = ReturnType<typeof buildDashboard>;
