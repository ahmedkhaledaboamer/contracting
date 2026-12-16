/**
 * Search params that report and dashboard links pass to list pages ("from data to decision": every number opens
 * the records behind it). Each target page parses its own params here, so a link and the page that reads it agree on
 * the names and the values. Parsers drop unknown keys and values, so a hand-edited URL never breaks a page.
 */
import type { RangeId } from '../utils/periods';
import { branches } from '../config/cities';
import { clientInScope, projectInScope, recordInScope, type ScopeLookups } from './dashboardScope';
import type { BranchId } from '../types/domain';
import { journalSources, type JournalSource } from '../types/accounting';

export type SearchInput = Record<string, unknown>;

const text = (v: unknown): string | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return s ? s : undefined;
};

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  const s = text(v);
  return s !== undefined && (allowed as readonly string[]).includes(s) ? (s as T) : undefined;
}

function wholeNumber(v: unknown, min: number, max: number): number | undefined {
  const s = text(v);
  if (s === undefined || !/^\d+$/.test(s)) return undefined;
  const n = Number(s);
  return n >= min && n <= max ? n : undefined;
}

/** Removes undefined keys so the parsed object only lists the filters that are on. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/* ---------- dashboard filters carried by a link (DASH-01) ---------- */

/** The dashboard's branch, project manager and salesperson, kept when a figure opens its records. */
export interface ScopeParams {
  branch?: BranchId;
  pm?: string;
  owner?: string;
}
const branchIds = branches.map((b) => b.id) as BranchId[];
const scopeParams = (s: SearchInput): ScopeParams => ({
  branch: oneOf(s.branch, branchIds),
  pm: text(s.pm),
  owner: text(s.owner)
});

/* ---------- projects ---------- */

const projectStatusFilters = [
  'open',
  'active',
  'delayed',
  'atRisk',
  'planning',
  'execution',
  'testing',
  'handover',
  'completed',
  'onHold'
] as const;
type ProjectStatusFilter = (typeof projectStatusFilters)[number];
export interface ProjectsSearch extends ScopeParams {
  status?: ProjectStatusFilter;
  client?: string;
}
export const parseProjectsSearch = (s: SearchInput): ProjectsSearch =>
  compact({
    // `health=delayed` is the older link form.
    status: oneOf(s.status, projectStatusFilters) ?? (s.health === 'delayed' ? ('delayed' as const) : undefined),
    client: text(s.client),
    ...scopeParams(s)
  });

/** `lookups` resolves clients for the branch and salesperson filters; without it those filters are not applied. */
export function matchesProjectSearch(
  p: { status: string; health: string; clientId: string; pmId?: string },
  s: ProjectsSearch,
  lookups?: ScopeLookups
): boolean {
  if (s.client && p.clientId !== s.client) return false;
  if (s.pm && p.pmId !== s.pm) return false;
  if (lookups && !projectInScope(p, { branch: s.branch, owner: s.owner }, lookups)) return false;
  const live = p.status !== 'completed';
  switch (s.status) {
    case undefined:
      return true;
    case 'open':
      return live;
    case 'active':
      return p.status === 'execution' || p.status === 'testing';
    case 'delayed':
      return live && p.health === 'delayed';
    case 'atRisk':
      return live && p.health === 'atRisk';
    default:
      return p.status === s.status;
  }
}

/* ---------- invoices and receivables ---------- */

const invoiceStatusFilters = [
  'open',
  'proforma',
  'pendingApproval',
  'sent',
  'partial',
  'paid',
  'overdue',
  'rejected',
  'void',
  'writtenOff'
] as const;
type InvoiceStatusFilter = (typeof invoiceStatusFilters)[number];
export interface InvoicesSearch extends ScopeParams {
  status?: InvoiceStatusFilter;
  client?: string;
  project?: string;
  /** Shows this invoice (code or id), for example from a notification. */
  invoice?: string;
}
export const parseInvoicesSearch = (s: SearchInput): InvoicesSearch =>
  compact({
    status: oneOf(s.status, invoiceStatusFilters),
    client: text(s.client),
    project: text(s.project),
    invoice: text(s.invoice),
    ...scopeParams(s)
  });

/** `open` means issued and not fully paid. `lookups` applies the branch, manager and salesperson filters. */
export function matchesInvoiceSearch(
  i: { id?: string; code?: string; status: string; clientId: string; projectId?: string; total: number; paid: number },
  s: InvoicesSearch,
  lookups?: ScopeLookups
): boolean {
  if (lookups && !recordInScope(i, { branch: s.branch, pm: s.pm, owner: s.owner }, lookups)) return false;
  if (s.invoice && i.code !== s.invoice && i.id !== s.invoice) return false;
  if (s.client && i.clientId !== s.client) return false;
  if (s.project && i.projectId !== s.project) return false;
  if (!s.status) return true;
  if (s.status === 'open')
    return (
      i.status !== 'proforma' &&
      i.status !== 'pendingApproval' &&
      i.status !== 'rejected' &&
      i.status !== 'void' &&
      i.status !== 'writtenOff' &&
      i.total - i.paid > 0.004
    );
  return i.status === s.status;
}

/* ---------- journal entries (FIN-02) ---------- */

const isoDate = (v: unknown): string | undefined => {
  const s = text(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined;
};

export interface JournalSearch {
  /** Accounting dates, YYYY-MM-DD, inclusive. */
  from?: string;
  to?: string;
  /** An account code; a header (1100 Cash and bank, 4000 Revenue…) takes in every account under it. */
  account?: string;
  source?: JournalSource;
}
export const parseJournalSearch = (s: SearchInput): JournalSearch =>
  compact({
    from: isoDate(s.from),
    to: isoDate(s.to),
    account: text(s.account),
    source: oneOf(s.source, journalSources)
  });

/** Account ids at or under an account code, from the chart of accounts. */
export function accountsUnder(
  accounts: readonly { id: string; code: string; parentId?: string }[],
  code: string
): Set<string> {
  const root = accounts.find((a) => a.code === code);
  const ids = new Set<string>(root ? [root.id] : []);
  for (let grew = true; grew;) {
    grew = false;
    for (const a of accounts)
      if (a.parentId && ids.has(a.parentId) && !ids.has(a.id)) {
        ids.add(a.id);
        grew = true;
      }
  }
  return ids;
}

/** Entries dated in the range, from the source, with a line on one of `accountIds` (when an account is set). */
export function matchesJournalSearch(
  e: { date: string; source: string; lines: readonly { accountId: string }[] },
  s: JournalSearch,
  accountIds?: Set<string>
): boolean {
  if (s.from && e.date < s.from) return false;
  if (s.to && e.date > s.to) return false;
  if (s.source && e.source !== s.source) return false;
  if (s.account && !e.lines.some((l) => accountIds?.has(l.accountId))) return false;
  return true;
}

/* ---------- service tickets ---------- */

const ticketStatusFilters = ['open', 'assigned', 'inProgress', 'resolved', 'closed', 'unresolved', 'breached'] as const;
type TicketStatusFilter = (typeof ticketStatusFilters)[number];
export const ticketPriorities = ['low', 'medium', 'high', 'critical'] as const;
export type TicketPriorityFilter = (typeof ticketPriorities)[number];
export interface TicketsSearch {
  status?: TicketStatusFilter;
  priority?: TicketPriorityFilter;
  tech?: string;
  project?: string;
  /** Opens this ticket's details. */
  ticket?: string;
}
export const parseTicketsSearch = (s: SearchInput): TicketsSearch =>
  compact({
    status: oneOf(s.status, ticketStatusFilters),
    priority: oneOf(s.priority, ticketPriorities),
    tech: text(s.tech),
    project: text(s.project),
    ticket: text(s.ticket)
  });

/** `breached` matches the dashboard count: no first response and the SLA deadline has passed. */
export function matchesTicketSearch(
  x: {
    status: string;
    priority: string;
    techId?: string;
    projectId?: string;
    firstResponseAt?: string;
    slaDue: string;
  },
  s: TicketsSearch,
  nowIso: string
): boolean {
  if (s.priority && x.priority !== s.priority) return false;
  if (s.tech && x.techId !== s.tech) return false;
  if (s.project && x.projectId !== s.project) return false;
  const unresolved = x.status !== 'resolved' && x.status !== 'closed';
  switch (s.status) {
    case undefined:
      return true;
    case 'unresolved':
      return unresolved;
    case 'breached':
      return unresolved && !x.firstResponseAt && x.slaDue < nowIso;
    default:
      return x.status === s.status;
  }
}

/* ---------- sales ---------- */

export const leadStatusFilters = ['new', 'assigned', 'converted', 'disqualified'] as const;
export const quotationStatusFilters = [
  'draft',
  'pendingApproval',
  'submitted',
  'approved',
  'rejected',
  'expired'
] as const;
const dealStageFilters = [
  'new',
  'contacted',
  'meeting',
  'survey',
  'quotePrep',
  'quoteSent',
  'negotiation',
  'won',
  'lost',
  'handover'
] as const;

export interface SalesListSearch<S extends string> {
  status?: S;
  owner?: string;
  /** Shows this lead or quotation (code or id), for example from a notification. */
  code?: string;
}
export const parseLeadsSearch = (s: SearchInput): SalesListSearch<(typeof leadStatusFilters)[number]> =>
  compact({ status: oneOf(s.status, leadStatusFilters), owner: text(s.owner), code: text(s.code) });
export const parseQuotationsSearch = (s: SearchInput): SalesListSearch<(typeof quotationStatusFilters)[number]> =>
  compact({ status: oneOf(s.status, quotationStatusFilters), owner: text(s.owner), code: text(s.code) });

export function matchesSalesSearch(
  r: { id?: string; code?: string; status: string; ownerId: string },
  s: SalesListSearch<string>
): boolean {
  if (s.code && r.code !== s.code && r.id !== s.code) return false;
  return (!s.status || r.status === s.status) && (!s.owner || r.ownerId === s.owner);
}

export interface PipelineSearch {
  stage?: (typeof dealStageFilters)[number];
  owner?: string;
  branch?: BranchId;
  /** Deals that came from a campaign: a campaign id, or `any` for every campaign (Marketing's lead-to-won KPI). */
  campaign?: string;
}
export const parsePipelineSearch = (s: SearchInput): PipelineSearch =>
  compact({
    stage: oneOf(s.stage, dealStageFilters),
    owner: text(s.owner),
    branch: oneOf(s.branch, branchIds),
    campaign: text(s.campaign)
  });

/** `won` includes deals already handed over to projects, as the won value on the reports does. */
export function matchesPipelineSearch(
  d: { stage: string; ownerId: string; campaignId?: string; clientId?: string },
  s: PipelineSearch,
  lookups?: ScopeLookups
): boolean {
  if (s.owner && d.ownerId !== s.owner) return false;
  if (s.branch && lookups && !clientInScope(d.clientId, { branch: s.branch }, lookups)) return false;
  if (s.campaign && (!d.campaignId || (s.campaign !== 'any' && d.campaignId !== s.campaign))) return false;
  if (!s.stage) return true;
  return d.stage === s.stage || (s.stage === 'won' && d.stage === 'handover');
}

/* ---------- procurement ---------- */

const purchaseRequestStatusFilters = ['draft', 'pending', 'approved', 'rejected', 'rfq', 'ordered'] as const;
export interface PurchaseRequestsSearch {
  status?: (typeof purchaseRequestStatusFilters)[number];
  project?: string;
  /** Shows this purchase request (code or id). */
  pr?: string;
}
export const parsePurchaseRequestsSearch = (s: SearchInput): PurchaseRequestsSearch =>
  compact({ status: oneOf(s.status, purchaseRequestStatusFilters), project: text(s.project), pr: text(s.pr) });

export function matchesPurchaseRequestSearch(
  r: { id?: string; code?: string; status: string; projectId: string },
  s: PurchaseRequestsSearch
) {
  if (s.pr && r.code !== s.pr && r.id !== s.pr) return false;
  return (!s.status || r.status === s.status) && (!s.project || r.projectId === s.project);
}

/* ---------- new reports ---------- */

export const reportPeriods = ['all', 'month', '30d', 'quarter', 'ytd', '12m'] as const satisfies readonly (
  RangeId | 'all'
)[];
export type ReportPeriod = (typeof reportPeriods)[number];

const serviceReportTabs = ['breaches', 'repeats'] as const;
export type ServiceReportTab = (typeof serviceReportTabs)[number];
export const DEFAULT_REPEAT_WINDOW = 90;

export interface ServiceReportsSearch {
  tab?: ServiceReportTab;
  period?: ReportPeriod;
  priority?: TicketPriorityFilter;
  tech?: string;
  project?: string;
  /** Repeat-fault window in days. */
  window?: number;
}
export const parseServiceReportsSearch = (s: SearchInput): ServiceReportsSearch =>
  compact({
    tab: oneOf(s.tab, serviceReportTabs),
    period: oneOf(s.period, reportPeriods),
    priority: oneOf(s.priority, ticketPriorities),
    tech: text(s.tech),
    project: text(s.project),
    window: wholeNumber(s.window, 1, 730)
  });

/* ---------- pre-sales reports ---------- */

const presalesReportTabs = ['turnaround', 'revisions'] as const;
export type PresalesReportTab = (typeof presalesReportTabs)[number];
/** Survey statuses for the turnaround tab, BOQ statuses for the revisions tab. */
const presalesReportStatuses = [
  'requested',
  'scheduled',
  'completed',
  'draft',
  'submitted',
  'approved',
  'rejected',
  'quoted'
] as const;
export type PresalesReportStatus = (typeof presalesReportStatuses)[number];
export interface PresalesReportsSearch {
  tab?: PresalesReportTab;
  period?: ReportPeriod;
  engineer?: string;
  status?: PresalesReportStatus;
  system?: string;
  /** Survey turnaround target in days. */
  target?: number;
  /** Only surveys over the target. */
  over?: number;
}
export const parsePresalesReportsSearch = (s: SearchInput): PresalesReportsSearch =>
  compact({
    tab: oneOf(s.tab, presalesReportTabs),
    period: oneOf(s.period, reportPeriods),
    engineer: text(s.engineer),
    status: oneOf(s.status, presalesReportStatuses),
    system: text(s.system),
    target: wholeNumber(s.target, 1, 90),
    over: wholeNumber(s.over, 1, 1)
  });

/** `?history=1` opens the BOQ's version history. */
export const parseBoqSearch = (s: SearchInput): { history?: number } =>
  compact({ history: wholeNumber(s.history, 1, 1) });

/** `?survey=SS-…` narrows the site surveys list to that survey. */
export const parseSurveysSearch = (s: SearchInput): { survey?: string } => compact({ survey: text(s.survey) });

/* ---------- technical reports ---------- */

const technicalReportTabs = ['failed', 'progress'] as const;
export type TechnicalReportTab = (typeof technicalReportTabs)[number];
export const failedTestFilters = ['open', 'retest', 'passed', 'blocking'] as const;
export type FailedTestFilter = (typeof failedTestFilters)[number];
export interface TechnicalReportsSearch {
  tab?: TechnicalReportTab;
  period?: ReportPeriod;
  project?: string;
  system?: string;
  status?: FailedTestFilter;
}
export const parseTechnicalReportsSearch = (s: SearchInput): TechnicalReportsSearch =>
  compact({
    tab: oneOf(s.tab, technicalReportTabs),
    period: oneOf(s.period, reportPeriods),
    project: text(s.project),
    system: text(s.system),
    status: oneOf(s.status, failedTestFilters)
  });

export const shortageStatusFilters = ['noPr', 'requested', 'ordered', 'partial', 'delivered', 'late'] as const;
export type ShortageStatusFilter = (typeof shortageStatusFilters)[number];
export interface ShortageSearch {
  project?: string;
  status?: ShortageStatusFilter;
  supplier?: string;
}
export const parseShortageSearch = (s: SearchInput): ShortageSearch =>
  compact({ project: text(s.project), status: oneOf(s.status, shortageStatusFilters), supplier: text(s.supplier) });

/** AMC and warranty lookup: `q` is a contract, project or serial to show (from an expiry reminder). */
export interface ServiceLookupSearch {
  q?: string;
}
export const parseServiceLookupSearch = (s: SearchInput): ServiceLookupSearch => compact({ q: text(s.q) });

/** `visit` opens that preventive visit (from the calendars). */
export interface PreventiveSearch {
  visit?: string;
}
export const parsePreventiveSearch = (s: SearchInput): PreventiveSearch => compact({ visit: text(s.visit) });

/* ---------- single records (from notifications) ---------- */

/** `payment` shows that payment (code or id) on the payments list. */
export const parsePaymentsSearch = (s: SearchInput): { payment?: string } => compact({ payment: text(s.payment) });

/** `request` shows that leave request (code or id) on the leave list. */
export const parseLeaveSearch = (s: SearchInput): { request?: string } => compact({ request: text(s.request) });

/** `item` shows that stock item (id or model) on the inventory and stock alert lists. */
export const parseStockItemSearch = (s: SearchInput): { item?: string } => compact({ item: text(s.item) });

/** `tab` opens that tab of a project (for example the team awaiting approval). */
const projectDetailTabs = [
  'overview',
  'schedule',
  'team',
  'materials',
  'financials',
  'variations',
  'documents',
  'reports',
  'issues',
  'timeline'
] as const;
export type ProjectDetailTab = (typeof projectDetailTabs)[number];
export const parseProjectDetailSearch = (s: SearchInput): { tab?: ProjectDetailTab } =>
  compact({ tab: oneOf(s.tab, projectDetailTabs) });

/** `tab` opens that Approvals tab; `quotation` (code or id) shows its approvals and opens the quotation. */
const approvalTabs = ['quotes', 'ops', 'admin', 'team', 'delegations', 'changes'] as const;
export type ApprovalTab = (typeof approvalTabs)[number];
export interface ApprovalsSearch {
  tab?: ApprovalTab;
  quotation?: string;
}
export const parseApprovalsSearch = (s: SearchInput): ApprovalsSearch =>
  compact({ tab: oneOf(s.tab, approvalTabs), quotation: text(s.quotation) });

/** Whether a row is the one record a link names, by code or id. */
export const isNamedRecord = (r: { id: string; code?: string }, wanted: string | undefined) =>
  !wanted || r.id === wanted || r.code === wanted;

/* ---------- payroll and HR reports ---------- */

/** `run` opens that payroll run (from the payroll cost report). */
export interface PayrollSearch {
  run?: string;
}
export const parsePayrollSearch = (s: SearchInput): PayrollSearch => compact({ run: text(s.run) });

const hrReportTabs = ['leave', 'payroll', 'documents'] as const;
export type HrReportTab = (typeof hrReportTabs)[number];
export const expiryBucketFilters = ['expired', 'within7', 'within15', 'within30', 'ok'] as const;
export interface HrReportsSearch {
  tab?: HrReportTab;
  dept?: string;
  type?: string;
  bucket?: (typeof expiryBucketFilters)[number];
}
export const parseHrReportsSearch = (s: SearchInput): HrReportsSearch =>
  compact({
    tab: oneOf(s.tab, hrReportTabs),
    dept: text(s.dept),
    type: typeof s.type === 'string' && s.type ? s.type : undefined,
    bucket: oneOf(s.bucket, expiryBucketFilters)
  });

/* ---------- supplier delays ---------- */

export const supplierDelayStatusFilters = ['onTime', 'late', 'openLate', 'open'] as const;
type SupplierDelayStatusFilter = (typeof supplierDelayStatusFilters)[number];
export interface SupplierDelaysSearch {
  supplier?: string;
  project?: string;
  status?: SupplierDelayStatusFilter;
}
export const parseSupplierDelaysSearch = (s: SearchInput): SupplierDelaysSearch =>
  compact({
    supplier: text(s.supplier),
    project: text(s.project),
    status: oneOf(s.status, supplierDelayStatusFilters)
  });

/** A true/false flag in the URL: `true`, `1` (or a boolean the router already decoded) turn it on. */
const flag = (v: unknown): true | undefined => (v === true || v === 'true' || v === '1' || v === 1 ? true : undefined);

/* ---------- purchase orders ---------- */

/** Approval status, delivery status, or `open` (not rejected and not fully delivered). */
const purchaseOrderStatusFilters = [
  'pendingApproval',
  'approved',
  'rejected',
  'ordered',
  'partial',
  'delivered',
  'open'
] as const;
type PurchaseOrderStatusFilter = (typeof purchaseOrderStatusFilters)[number];
export interface PurchaseOrdersSearch {
  status?: PurchaseOrderStatusFilter;
  supplier?: string;
  project?: string;
  /** Past its ETA and not fully delivered. */
  late?: true;
  /** Opens this order (code or id). */
  po?: string;
}
export const parsePurchaseOrdersSearch = (s: SearchInput): PurchaseOrdersSearch =>
  compact({
    status: oneOf(s.status, purchaseOrderStatusFilters),
    supplier: text(s.supplier),
    project: text(s.project),
    late: flag(s.late),
    po: text(s.po)
  });

type PoRow = {
  id: string;
  code: string;
  status: string;
  delivery: string;
  supplierId: string;
  projectId: string;
  eta: string;
};

/** Late: not rejected, not fully delivered, and the ETA day has passed. */
export const isLatePurchaseOrder = (po: Pick<PoRow, 'status' | 'delivery' | 'eta'>, nowIso: string) =>
  po.status !== 'rejected' && po.delivery !== 'delivered' && po.eta.slice(0, 10) < nowIso.slice(0, 10);

export function matchesPurchaseOrderSearch(po: PoRow, s: PurchaseOrdersSearch, nowIso: string): boolean {
  if (s.po && po.code !== s.po && po.id !== s.po) return false;
  if (s.supplier && po.supplierId !== s.supplier) return false;
  if (s.project && po.projectId !== s.project) return false;
  if (s.late && !isLatePurchaseOrder(po, nowIso)) return false;
  switch (s.status) {
    case undefined:
      return true;
    case 'open':
      return po.status !== 'rejected' && po.delivery !== 'delivered';
    case 'ordered':
    case 'partial':
    case 'delivered':
      return po.status !== 'rejected' && po.delivery === s.status;
    default:
      return po.status === s.status;
  }
}

/* ---------- technical tasks ---------- */

/** A board column, or `open` (not done). */
const taskStatusFilters = ['todo', 'inProgress', 'review', 'done', 'open'] as const;
type TaskStatusFilter = (typeof taskStatusFilters)[number];
export interface TasksSearch {
  status?: TaskStatusFilter;
  project?: string;
  assignee?: string;
  /** Open and past its due date. */
  overdue?: true;
  /** Finished late, or open past its planned finish (the delay report). */
  delayed?: true;
  /** Shows this task (code or id). */
  task?: string;
}
export const parseTasksSearch = (s: SearchInput): TasksSearch =>
  compact({
    status: oneOf(s.status, taskStatusFilters),
    project: text(s.project),
    assignee: text(s.assignee),
    overdue: flag(s.overdue) ?? (s.status === 'overdue' ? (true as const) : undefined),
    delayed: flag(s.delayed) ?? (s.status === 'delayed' ? (true as const) : undefined),
    task: text(s.task)
  });

type TaskRow = {
  id: string;
  code: string;
  status: string;
  projectId: string;
  assigneeId: string;
  due: string;
  plannedFinish?: string;
  actualFinish?: string;
};

const DAY_MS = 86_400_000;
const dayStart = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Open and more than a day past its due time, as the task board marks it. */
export const isTaskOverdue = (x: Pick<TaskRow, 'status' | 'due'>, nowMs: number) =>
  x.status !== 'done' && new Date(x.due).getTime() < nowMs - DAY_MS;

/** Finished after its planned finish, or still open past it (same rule as the delay report). */
export function isTaskDelayed(x: Pick<TaskRow, 'status' | 'due' | 'plannedFinish' | 'actualFinish'>, nowMs: number) {
  const planned = dayStart(x.plannedFinish ?? x.due);
  if (x.actualFinish) return dayStart(x.actualFinish) > planned;
  if (x.status === 'done') return false;
  return dayStart(new Date(nowMs).toISOString()) > planned;
}

export function matchesTaskSearch(x: TaskRow, s: TasksSearch, nowMs: number): boolean {
  if (s.task && x.code !== s.task && x.id !== s.task) return false;
  if (s.project && x.projectId !== s.project) return false;
  if (s.assignee && x.assigneeId !== s.assignee) return false;
  if (s.overdue && !isTaskOverdue(x, nowMs)) return false;
  if (s.delayed && !isTaskDelayed(x, nowMs)) return false;
  if (!s.status) return true;
  return s.status === 'open' ? x.status !== 'done' : x.status === s.status;
}

/* ---------- labour timesheets ---------- */

const laborStatusFilters = ['submitted', 'posted', 'rejected'] as const;
export interface LaborSearch {
  project?: string;
  status?: (typeof laborStatusFilters)[number];
}
export const parseLaborSearch = (s: SearchInput): LaborSearch =>
  compact({ project: text(s.project), status: oneOf(s.status, laborStatusFilters) });
