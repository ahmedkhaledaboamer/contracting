import type { CalendarEntry, Lead, Quotation } from '../types/records';
import type { CatalogProduct, Client, RoleId, WorkflowCase } from '../types/domain';
import { CATALOG_PRICE_KEYS } from '../features/presales/catalogPricing';
import type { CompanyAsset, EmployeeProfile, Invoice, Payment, Ticket } from '../types/backoffice';
import type { MaterialRequest, Project, PurchaseOrder, Supplier } from '../types/operations';
import type { AlertsLog } from '../features/alerts/engine';
import type { companyFigures } from '../features/backoffice/metrics';
import type { BoqDocument, BoqVersion } from '../data/boq';
import { can, seesCost } from '../lib/permissions';
import { mayCall, rowScopeKind } from '../lib/accessPolicy';
import type { CaseFacts } from '../features/workflow/repository';
import type { Client360 } from '../features/clients/repository';
import { boqs, contracts, leads, quotations, surveys } from '../data/chain';
import { projects, siteReports, techTasks } from '../data/projects';
import { clientById } from '../data/clients';
import { deals } from '../data/deals';
import { followUps } from '../data/salesRecords';
import { workflowCases } from '../data/workflows';
import { amcContracts, invoices, payments } from '../data/finance';
import { profiles } from '../data/hr';
import { isMarketingStaff, salesTeamOf } from '../data/team';
import { currentStep } from '../utils/workflow';

/**
 * Row-level scope for the mock API (rules and the endpoint list: `rowScopePolicy` in src/lib/accessPolicy.ts).
 * Each scoped endpoint says which record decides: `row` maps a returned row, `targets` maps the request to the
 * records it reads or changes. `createHandlers` drops rows outside the caller's scope and answers 403 for targets.
 * `view` is what the caller gets of a row that is in scope: without the fields his role does not see.
 */
export interface Owned {
  ownerId?: string;
  createdBy?: string;
  /** Inside Marketing's scope (its own or inbound leads, their clients, cases at the lead stage). */
  marketing?: boolean;
  /** Not a sales record: everyone who may call the endpoint sees it. */
  open?: boolean;
  /**
   * A delivery record (project, site task): the listed roles see it only when it is assigned to them; every other
   * role follows the sales scope of its owner.
   */
  assigned?: { roles: RoleId[]; to: (string | undefined)[] };
}

export interface Viewer {
  role: RoleId;
  userId: string;
}

/** Whether the viewer may see / change one record. Teams are read once per call. */
function visibilityFor({ role, userId }: Viewer): (row: Owned) => boolean {
  const kind = rowScopeKind(role);
  const team = kind === 'team' ? new Set(salesTeamOf(userId)) : null;
  return (row) => {
    if (row.assigned?.roles.includes(role)) return row.assigned.to.includes(userId);
    if (kind === 'all' || row.open) return true;
    if (kind === 'own') return row.ownerId === userId;
    if (kind === 'marketing') return Boolean(row.marketing);
    return !row.ownerId || row.createdBy === userId || Boolean(team?.has(row.ownerId));
  };
}

export const rowVisible = (viewer: Viewer, row: Owned) => visibilityFor(viewer)(row);

/** Marketing keeps the leads its staff entered and the inbound queue it hands to Sales. */
const isMarketingLead = (lead: Lead) => lead.status === 'new' || isMarketingStaff(lead.createdBy);

const owned = (record: { ownerId?: string } | undefined): Owned[] => (record ? [{ ownerId: record.ownerId }] : []);
const leadRow = (lead: Lead): Owned => ({
  ownerId: lead.ownerId,
  createdBy: lead.createdBy,
  marketing: isMarketingLead(lead)
});
const clientRow = (clientId: string): Owned[] => {
  const client = clientById[clientId];
  if (!client) return [];
  return [{ ownerId: client.ownerId, marketing: leads.some((l) => l.clientId === clientId && isMarketingLead(l)) }];
};
const caseRow = (c: WorkflowCase): Owned => ({ ownerId: c.steps[1]?.ownerId, marketing: currentStep(c).index <= 1 });
const salesCalendarKinds: CalendarEntry['kind'][] = ['survey', 'followUp', 'contract'];

const byIds = <T extends { id: string }>(rows: T[], ids: string[]) => rows.filter((r) => ids.includes(r.id));
/** A Project Manager sees the projects he manages; a technician the site tasks assigned to him. */
const projectRow = (p: { pmId?: string; ownerId?: string }): Owned => ({
  ownerId: p.ownerId,
  assigned: { roles: ['projectManager'], to: [p.pmId] }
});
const taskRow = (task: { assigneeId?: string }): Owned => ({
  assigned: { roles: ['technician'], to: [task.assigneeId] }
});
const projectTarget = { targets: ({ id }: { id: string }) => byIds(projects, [id]).map(projectRow) };
const taskTarget = { targets: ({ id }: { id: string }) => byIds(techTasks, [id]).map(taskRow) };
const leadsFor = (ids: string[]) => byIds(leads, ids).map(leadRow);
const quotation = (id: string) => owned(quotations.find((q) => q.id === id));
const contract = (id: string) => owned(contracts.find((c) => c.id === id));
const boq = (code: string) => owned(boqs.find((b) => b.code === code));

/*
 * Inputs and rows are typed by each endpoint's contract. The members are methods, whose parameters TypeScript checks
 * both ways, so an entry written for its own row type (a Lead, a Contract…) fits the shared `unknown` signature.
 */
interface Scope {
  row?(row: unknown): Owned;
  targets?(input: unknown, actorId: string): Owned[];
  /** The row as the viewer gets it; null leaves it out. Also applied to a single record and to a report. */
  view?(row: unknown, viewer: Viewer): unknown;
}

/* ---------- fields ---------- */

const NO_ONE = '-';
/** Roles that keep the client file (Sales, Pre-Sales, Accounts, management); the rest see name, site and contact. */
const CLIENT_FILE: RoleId[] = ['ceo', 'gm', 'salesManager', 'salesEngineer', 'presalesEngineer', 'accountant'];
/** Roles that see a supplier's bank details: whoever enters, verifies or pays to them. */
const SUPPLIER_BANK: RoleId[] = ['ceo', 'gm', 'accountant', 'procurementOfficer', 'procurementManager'];
/** On site: orders and requests without prices. */
const SITE: RoleId[] = ['technicalEngineer', 'technician'];
/** HR records are read in full by HR and management (and the Accountant for payroll profiles). */
const HR_READERS: RoleId[] = ['hrManager', 'ceo', 'gm'];
const SEES_AUDIT: RoleId[] = ['ceo', 'gm', 'systemAdmin'];

function clientView(c: Client, { role }: Viewer): Client {
  if (CLIENT_FILE.includes(role)) return c;
  return {
    ...c,
    lifetimeValue: 0,
    outstanding: 0,
    trn: undefined,
    creditLimit: undefined,
    paymentTermsDays: undefined
  };
}

/** Each price in place of the cost behind it, with no margin: the totals are the same and the cost is not in them. */
function atSellingPrice<T extends Pick<BoqVersion, 'items' | 'costs' | 'serviceMargin'>>(doc: T): T {
  const service = 1 + doc.serviceMargin / 100;
  return {
    ...doc,
    serviceMargin: 0,
    costs: {
      labor: doc.costs.labor * service,
      programming: doc.costs.programming * service,
      other: doc.costs.other * service
    },
    items: doc.items.map((i) => ({ ...i, unitCost: i.unitCost * (1 + i.margin / 100), margin: 0 }))
  };
}

function boqView(doc: BoqDocument, { role }: Viewer): BoqDocument {
  if (seesCost(role)) return doc;
  return { ...atSellingPrice(doc), targetMargin: 0, history: doc.history.map(atSellingPrice) };
}

const NO_BUDGET: Project['budget'] = {
  material: 0,
  labor: 0,
  subcontract: 0,
  other: 0,
  laborActual: 0,
  subcontractActual: 0,
  otherActual: 0
};

function projectView(p: Project, { role }: Viewer): Project {
  if (seesCost(role)) return p;
  // The Sales Engineer signed the contract, so he knows its value; nobody else without cost access sees money.
  const sales = role === 'salesEngineer';
  return {
    ...p,
    value: sales ? p.value : 0,
    received: sales ? p.received : 0,
    paymentTerms: sales ? p.paymentTerms : [],
    variations: p.variations.map((v) => ({
      ...v,
      ...(sales ? {} : { costImpact: 0, paymentSchedule: undefined }),
      boqLines: v.boqLines?.map((l) => ({ ...l, unitCost: undefined }))
    })),
    boqRevisions: p.boqRevisions?.map((r) => ({
      ...r,
      items: r.items.map((i) => ({ ...i, unitCost: 0, margin: 0 }))
    })),
    boqItems: p.boqItems.map((i) => ({ ...i, unitCost: 0, margin: 0 })),
    budget: NO_BUDGET,
    budgetBaseline: undefined,
    budgetAdjustments: undefined
  };
}

function supplierView(s: Supplier, { role }: Viewer): Supplier {
  if (SUPPLIER_BANK.includes(role)) return s;
  return {
    ...s,
    bankName: undefined,
    iban: undefined,
    swift: undefined,
    bankChange: undefined,
    bankVerified: undefined,
    bankAccounts: undefined
  };
}

/** The site team only confirms orders delivered straight to site: those, without prices. */
function purchaseOrderView(po: PurchaseOrder, { role }: Viewer): PurchaseOrder | null {
  if (!SITE.includes(role)) return po;
  if (!po.directToSite) return null;
  return { ...po, total: 0, lines: po.lines.map((l) => ({ ...l, unitCost: 0, unitPrice: 0 })) };
}

function materialRequestView(mr: MaterialRequest, { role }: Viewer): MaterialRequest {
  return SITE.includes(role) ? { ...mr, lines: mr.lines.map((l) => ({ ...l, unitCost: 0 })) } : mr;
}

/** The price of paid work without what it costs, and for whoever does the work without the price too. */
function ticketView(x: Ticket, { role }: Viewer): Ticket {
  if (!x.quote || seesCost(role) || role === 'maintenanceManager' || role === 'customerServiceAgent') return x;
  const onSite = SITE.includes(role) || role === 'maintenanceEngineer';
  return {
    ...x,
    quote: {
      ...x.quote,
      cost: 0,
      lines: x.quote.lines.map((l) => ({ ...l, unitCost: 0, unitPrice: onSite ? 0 : l.unitPrice })),
      ...(onSite ? { net: 0, vat: 0, total: 0 } : {})
    }
  };
}

/** HR and management see everyone's records; anybody else his own and those of the people who report to him. */
const staffView =
  (readers: RoleId[]) =>
  <T extends { employeeId: string }>(row: T, { role, userId }: Viewer): T | null => {
    const mine =
      row.employeeId === userId || profiles.find((p) => p.employeeId === row.employeeId)?.managerId === userId;
    return readers.includes(role) || mine ? row : null;
  };

/** The Sales Manager's report compares monthly sales with the target; revenue, cash and margins stay with Accounts. */
function figuresView(figures: ReturnType<typeof companyFigures>, { role }: Viewer): ReturnType<typeof companyFigures> {
  if (role !== 'salesManager') return figures;
  return {
    ...figures,
    months: figures.months.map((m) => ({ ...m, revenue: 0, expenses: 0, profit: 0, cashIn: 0, cashOut: 0 })),
    receivables: [],
    payables: [],
    overdueCount: 0,
    overdueAmount: 0,
    bySystem: [],
    byCity: [],
    topClients: [],
    marginByProject: [],
    portfolio: { projects: 0, contractValue: 0, cashCollected: 0, invoiced: 0, recognizedRevenue: 0 },
    collectionRate: 0
  };
}

/** Client 360 shows nobody more than the modules' own lists do: no invoices or payments without the finance lists. */
function client360View(page: Client360, { role }: Viewer): Client360 {
  return {
    ...page,
    invoices: mayCall(role, 'finance', 'listInvoices', true) ? page.invoices : [],
    timeline: mayCall(role, 'finance', 'listPayments', true)
      ? page.timeline
      : page.timeline.filter((e) => e.dept !== 'finance')
  };
}

/** The records behind a workflow step: each only for a role that may read its list, and as that list shows it. */
function factsView(facts: CaseFacts, viewer: Viewer): CaseFacts {
  const reads = (domain: string, operation: string) => mayCall(viewer.role, domain, operation, true);
  const { project, mr, pr, po, invoice, amc } = facts;
  return {
    ...facts,
    project: project && reads('projects', 'list') ? projectView(project, viewer) : undefined,
    mr: mr && reads('procurement', 'listMaterialRequests') ? materialRequestView(mr, viewer) : undefined,
    pr: reads('procurement', 'listPurchaseRequests') ? pr : undefined,
    po: (po && reads('procurement', 'listPurchaseOrders') && purchaseOrderView(po, viewer)) || undefined,
    invoice:
      invoice && reads('finance', 'listInvoices') && rowVisible(viewer, invoiceRow(invoice)) ? invoice : undefined,
    amc: reads('service', 'listAmc') ? amc : undefined
  };
}

/* ---------- rows of other departments that follow a client or a project ---------- */

const ownerOfClient = (clientId: string | undefined) => (clientId ? clientById[clientId]?.ownerId : undefined);
const invoiceRow = (i: Invoice): Owned => ({
  ownerId: ownerOfClient(i.clientId) ?? NO_ONE,
  assigned: { roles: ['projectManager'], to: [projects.find((p) => p.id === i.projectId)?.pmId] }
});
/** Receipts follow their client; what the company pays out is never a sales record. */
const paymentRow = (p: Payment): Owned => {
  const clientId = p.clientId ?? invoices.find((i) => i.id === p.invoiceId)?.clientId;
  return { ownerId: (p.billId ? undefined : ownerOfClient(clientId)) ?? NO_ONE };
};
const invoiceTarget = { targets: ({ id }: { id: string }) => invoices.filter((i) => i.id === id).map(invoiceRow) };
const paymentTarget = { targets: ({ id }: { id: string }) => payments.filter((p) => p.id === id).map(paymentRow) };
/** A technician sees what he recorded and the records of the sites he works on. */
const siteRow = (projectId: string, personId: string | undefined): Owned => ({
  assigned: {
    roles: ['technician'],
    to: [
      personId,
      ...(projects.find((p) => p.id === projectId)?.technicianIds ?? []),
      ...techTasks.filter((x) => x.projectId === projectId).map((x) => x.assigneeId)
    ]
  }
});

const own = { row: (r: { ownerId?: string }) => ({ ownerId: r.ownerId }) };
const ownsQuotation = { targets: ({ id }: { id: string }) => quotation(id) };
const ownsQuotations = { targets: ({ ids }: { ids: string[] }) => ids.flatMap(quotation) };
const ownsContract = { targets: ({ id }: { id: string }) => contract(id) };
const ownsLeads = { targets: ({ ids }: { ids: string[] }) => leadsFor(ids) };

export const rowScopes: Record<string, Record<string, Scope>> = {
  sales: {
    listLeads: { row: leadRow },
    listDeals: own,
    listQuotations: { ...own, view: (q: Quotation, { role }) => (seesCost(role) ? q : { ...q, cost: 0 }) },
    listApprovals: { row: (a: { quotationId: string }) => quotation(a.quotationId)[0] ?? {} },
    listContracts: own,
    quotationPdf: ownsQuotation,
    contractPdf: ownsContract,
    listHandoffs: own,
    listFollowUps: own,
    // Marketing sees the sales team so it can hand a lead to an engineer.
    listTeam: { row: (e: { id: string }) => ({ ownerId: e.id, marketing: true }) },
    createLead: {
      targets: ({ ownerId }: { ownerId: string }, actorId) => [{ ownerId, marketing: isMarketingStaff(actorId) }]
    },
    assignLeads: {
      targets: ({ ids, ownerId }: { ids: string[]; ownerId: string }) => [...leadsFor(ids), { ownerId }]
    },
    convertLeads: ownsLeads,
    disqualifyLeads: ownsLeads,
    setLeadFollowUp: { targets: ({ id }: { id: string }) => leadsFor([id]) },
    rateLead: { targets: ({ id }: { id: string }) => leadsFor([id]) },
    moveDeal: { targets: ({ id }: { id: string }) => owned(deals.find((d) => d.id === id)) },
    reopenDeal: { targets: ({ id }: { id: string }) => owned(deals.find((d) => d.id === id)) },
    requestLost: { targets: ({ id }: { id: string }) => owned(deals.find((d) => d.id === id)) },
    decideLost: { targets: ({ id }: { id: string }) => owned(deals.find((d) => d.id === id)) },
    cancelQuotation: ownsQuotation,
    updateDiscount: ownsQuotation,
    submitQuotations: ownsQuotations,
    reviewPaymentSchedule: ownsQuotation,
    proposeScheduleChange: ownsQuotation,
    reviewScheduleChange: ownsQuotation,
    recordScheduleChangeConsent: ownsQuotation,
    reviseQuotation: ownsQuotation,
    approveQuotations: ownsQuotations,
    rejectQuotation: ownsQuotation,
    sendContractLink: ownsContract,
    revokeContractLink: ownsContract,
    logVerbalAcceptance: ownsContract,
    requestStartException: ownsContract,
    convertToProject: ownsContract,
    createFollowUp: {
      targets: ({ clientId, ownerId }: { clientId: string; ownerId: string }) => [...clientRow(clientId), { ownerId }]
    },
    completeFollowUps: { targets: ({ ids }: { ids: string[] }) => byIds(followUps, ids).flatMap(owned) },
    updateFollowUp: { targets: ({ id }: { id: string }) => byIds(followUps, [id]).flatMap(owned) },
    closeFollowUp: { targets: ({ id }: { id: string }) => byIds(followUps, [id]).flatMap(owned) },
    setTarget: { targets: ({ id }: { id: string }) => [{ ownerId: id }] },
    reassignClients: {
      targets: ({ ids, ownerId }: { ids: string[]; ownerId: string }) => [...ids.flatMap(clientRow), { ownerId }]
    }
  },
  presales: {
    listSurveys: own,
    listBoqs: { ...own, view: boqView },
    getBoq: { targets: ({ code }: { code: string }) => boq(code), view: boqView },
    // PRE-02: the item's other prices go with the cost.
    listMaterials: {
      view: (m: CatalogProduct, { role }) => {
        if (seesCost(role)) return m;
        const view: CatalogProduct = { ...m, unitCost: 0 };
        for (const key of CATALOG_PRICE_KEYS) delete view[key];
        return view;
      }
    },
    generateQuotation: { targets: ({ code }: { code: string }) => boq(code) },
    requestSurvey: { targets: ({ dealId }: { dealId: string }) => owned(deals.find((d) => d.id === dealId)) },
    startBoq: { targets: ({ surveyId }: { surveyId: string }) => owned(surveys.find((s) => s.id === surveyId)) }
  },
  clients: {
    list: { row: (c: { id: string }) => clientRow(c.id)[0] ?? {}, view: clientView },
    get360: { targets: ({ id }: { id: string }) => clientRow(id), view: client360View },
    update: { targets: ({ id }: { id: string }) => clientRow(id) }
  },
  workflow: {
    listCases: {
      row: caseRow,
      view: (c: WorkflowCase, { role }) => (seesCost(role) || can(role, 'sales') ? c : { ...c, value: 0 })
    },
    getFacts: {
      targets: ({ id }: { id: string }) => workflowCases.filter((c) => c.id === id).map(caseRow),
      view: factsView
    }
  },
  projects: {
    list: { row: projectRow, view: projectView },
    get: { ...projectTarget, view: projectView },
    profitability: projectTarget,
    materialReconciliation: projectTarget,
    history: projectTarget
  },
  technical: {
    listTasks: { row: taskRow },
    listReports: { row: (r: { projectId: string; authorId: string }) => siteRow(r.projectId, r.authorId) },
    siteReportPdf: {
      targets: ({ id }: { id: string }) =>
        siteReports.filter((r) => r.id === id).map((r) => siteRow(r.projectId, r.authorId))
    },
    listChecklists: { row: (c: { projectId: string; inspectorId: string }) => siteRow(c.projectId, c.inspectorId) },
    listSnags: { row: (s: { projectId: string; assigneeId: string }) => siteRow(s.projectId, s.assigneeId) },
    listVisits: {
      row: (v: { employeeId: string }) => ({ assigned: { roles: ['technician'], to: [v.employeeId] } })
    },
    moveTask: taskTarget,
    updateTask: taskTarget
  },
  procurement: {
    listSuppliers: { view: supplierView },
    listMaterialRequests: { view: materialRequestView },
    listPurchaseOrders: { view: purchaseOrderView }
  },
  finance: {
    listInvoices: { row: invoiceRow },
    listPayments: { row: paymentRow },
    invoicePdf: invoiceTarget,
    creditNotePdf: invoiceTarget,
    voucherPdf: paymentTarget,
    refundVoucherPdf: paymentTarget,
    creditControl: { row: (r: { clientId: string }): Owned => ({ ownerId: ownerOfClient(r.clientId) ?? NO_ONE }) }
  },
  hr: {
    listProfiles: { view: (p: EmployeeProfile, viewer) => staffView([...HR_READERS, 'accountant'])(p, viewer) },
    listLeave: { view: staffView(HR_READERS) },
    listAttendance: { view: staffView(HR_READERS) },
    listAttendanceRequests: { view: staffView(HR_READERS) },
    listOvertime: { view: staffView(HR_READERS) },
    listEvaluations: { view: staffView(HR_READERS) },
    listTraining: { view: staffView(HR_READERS) },
    listAssets: {
      view: (a: CompanyAsset, { role, userId }) =>
        HR_READERS.includes(role) || role === 'accountant' || a.employeeId === userId ? a : null
    }
  },
  service: {
    listTickets: {
      view: ticketView,
      row: (x: Ticket) => ({
        ownerId: ownerOfClient(x.clientId),
        assigned: { roles: ['technician', 'technicalEngineer'], to: [x.techId] }
      })
    },
    listAmc: { row: (a: { clientId: string }) => ({ ownerId: ownerOfClient(a.clientId) }) },
    amcPdf: {
      targets: ({ id }: { id: string }) =>
        amcContracts.filter((a) => a.id === id).map((a) => ({ ownerId: ownerOfClient(a.clientId) }))
    },
    // An engineer sees only the preventive visits assigned to him; managers and dispatch see all.
    listPreventive: {
      row: (v: { engineerId: string }) => ({
        open: true,
        assigned: { roles: ['maintenanceEngineer', 'technician', 'technicalEngineer'], to: [v.engineerId] }
      })
    },
    listAmcReady: { view: projectView }
  },
  insights: {
    calendar: {
      // Staff events are already narrowed to their creator, attendees, CEO and GM by the calendar itself.
      row: (e: CalendarEntry) => (salesCalendarKinds.includes(e.kind) ? { ownerId: e.ownerId } : { open: true }),
      view: (e: CalendarEntry, { role, userId }) =>
        e.kind === 'event' || e.ownerId === userId || can(role, e.dept) ? e : null
    },
    figures: { view: figuresView },
    alertsLog: {
      view: (log: AlertsLog, { role }) =>
        SEES_AUDIT.includes(role) ? log : { ...log, reminders: [], duplicateOverrides: [], exports: [], denied: [] }
    }
  }
};

/** False when the request reads or changes a record outside the caller's scope (the API answers 403). */
export function targetsInScope(
  domain: string,
  operation: string,
  viewer: Viewer,
  input: unknown,
  actorId: string
): boolean {
  const targets = rowScopes[domain]?.[operation]?.targets;
  if (!targets) return true;
  const visible = visibilityFor(viewer);
  return targets(input, actorId).every(visible);
}

/** Drops rows outside the caller's scope from a list result, and the fields his role does not see. */
export function scopeRows<T>(domain: string, operation: string, viewer: Viewer, result: T): T {
  const { row, view } = rowScopes[domain]?.[operation] ?? {};
  if (!Array.isArray(result)) return view && result ? (view(result, viewer) as T) : result;
  if (!row && !view) return result;
  const visible = visibilityFor(viewer);
  const rows = row ? result.filter((r) => visible(row(r))) : result;
  return (view ? rows.map((r) => view(r, viewer)).filter((r) => r !== null) : rows) as T;
}
