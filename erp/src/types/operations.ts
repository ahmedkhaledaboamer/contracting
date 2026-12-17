import type { ReportMaterial, ReportReview } from './backoffice';
import type { ProjectDocumentType } from '../config/projectDocuments';
import type { BoqItem, Currency, Health, L, ProjectType, SystemId } from './domain';
import type { PaymentMilestone, TicketPriority } from './records';
import type { SupplierCurrency } from './fx';

/* ---------- Projects ---------- */

export type ProjectStatus = 'planning' | 'execution' | 'testing' | 'handover' | 'completed' | 'onHold';
export const projectStatuses: ProjectStatus[] = ['planning', 'execution', 'testing', 'handover', 'completed', 'onHold'];

export interface ProjectPhase {
  id: string;
  name: L;
  start: string;
  end: string;
  progress: number;
  /** Phase ids that must finish first. */
  dependsOn: string[];
  /** Percentage of the project's work, from the template it was registered with. */
  share?: number;
  /** BOQ material is needed on site by this phase. */
  materials?: boolean;
}

/** PRJ-03: a change of the dates, with its reason and approvals. `phaseId` "project" moves the project's end. */
export interface ScheduleChange {
  id: string;
  phaseId: string;
  /** Calendar days; negative brings it forward. */
  days: number;
  reason: string;
  cause?: DelayCause;
  by: string;
  at: string;
  endBefore: string;
  endAfter: string;
  /** A milestone change after work started (then phaseId is 'milestone' and days 0). */
  milestone?: MilestoneChange;
  status: 'technicalPending' | 'gmPending' | 'applied' | 'rejected';
  steps: {
    stage: 'technical' | 'gm';
    status: 'pending' | 'approved' | 'rejected';
    by?: string;
    at?: string;
    comment?: string;
  }[];
}

export interface MilestoneChange {
  op: 'add' | 'move' | 'remove';
  id: string;
  name?: string;
  date?: string;
}

/** PRJ-03: the step a project on hold returns to, and why it stopped and resumed. */
export interface ProjectHold {
  from: ProjectStatus;
  reason: string;
  by: string;
  at: string;
  resumedBy?: string;
  resumedAt?: string;
  resumeReason?: string;
}

/** The schedule as execution started. It never changes afterwards. */
export interface ScheduleBaseline {
  setAt: string;
  startDate: string;
  endDate: string;
  phases: Pick<ProjectPhase, 'id' | 'start' | 'end'>[];
}

/** PRJ-02: the planner submits the baseline; the Technical Manager approves (freezes) or rejects it. */
export type BaselineStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface BaselineApproval {
  status: BaselineStatus;
  submittedBy?: string;
  submittedAt?: string;
  note?: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  history: { action: 'submitted' | 'approved' | 'rejected'; by: string; at: string; note?: string }[];
}

/** PRJ-02: material allowed before the baseline is approved: these BOQ items, up to these quantities and value. */
export interface EarlyProcurement {
  id: string;
  reason: string;
  items: { model: string; qty: number }[];
  /** Total value (AED) the requests under it may reach. */
  limit?: number;
  status: 'pending' | 'approved' | 'rejected';
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** PRJ-04: the phase a BOQ item is needed by, and how many days its supplier takes. */
export interface MaterialPlanEntry {
  phaseId: string;
  leadDays: number;
}

export interface ProjectMilestone {
  id: string;
  name: L;
  date: string;
  done: boolean;
}

export interface ProgressArea {
  id: string;
  system: SystemId;
  floor: L;
  zone: L;
  percent: number;
}

export interface ProgressSubmission {
  id: string;
  projectId: string;
  areaId: string;
  boqItemId?: string;
  reportedPercent: number;
  executedQty?: number;
  reportedBy: string;
  reportedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  comment?: string;
}

/** PRJ-07: what a variation does to one BOQ line (its new quantity, 0 takes it out), or a line it adds. */
export interface VariationBoqLine {
  boqItemId?: string;
  name: L;
  model: string;
  from: number;
  qty: number;
  /** A new line only. */
  system?: SystemId;
  brand?: string;
  unitCost?: number;
}

/** The project's BOQ before an approved variation changed it. */
interface BoqRevision {
  version: number;
  variationId: string;
  variationCode: string;
  at: string;
  by: string;
  items: BoqItem[];
}

interface VariationVersion {
  version: number;
  description: L;
  costImpact: number;
  timeImpactDays: number;
  paymentSchedule?: PaymentMilestone[];
  boqLines?: VariationBoqLine[];
  changedAt: string;
  changedBy: string;
}

export interface Variation {
  id: string;
  code: string;
  projectId: string;
  /** Who raised it; with `makers` (who revised it), never an approver of it. */
  by?: string;
  makers?: string[];
  description: L;
  /** The change to what the customer pays. */
  costImpact: number;
  /** PRJ-07: the change to the budget (cost), when not the same as costImpact. */
  budgetImpact?: number;
  timeImpactDays: number;
  paymentSchedule?: PaymentMilestone[];
  /** FIN-11: the increase goes on the installments not billed yet, instead of one of its own. */
  spread?: boolean;
  boqLines?: VariationBoqLine[];
  status: 'draft' | 'gmPending' | 'accountsPending' | 'salesPending' | 'customerPending' | 'approved' | 'rejected';
  version: number;
  history: VariationVersion[];
  steps: {
    stage: 'gm' | 'accounts' | 'sales' | 'customer';
    status: 'pending' | 'approved' | 'rejected';
    by?: string;
    at?: string;
    comment?: string;
  }[];
}

export interface ProjectBudget {
  material: number;
  labor: number;
  subcontract: number;
  other: number;
  laborActual: number;
  subcontractActual: number;
  otherActual: number;
}

/** The budget frozen when the project is registered. Approved variations never change it. */
export interface BudgetBaseline {
  material: number;
  labor: number;
  subcontract: number;
  other: number;
  total: number;
  setAt: string;
  setBy: string;
}

/** An approved change to the budget, kept apart from the baseline: current budget = baseline + adjustments. */
interface BudgetAdjustment {
  id: string;
  variationId: string;
  variationCode: string;
  amount: number;
  approvedAt: string;
  approvedBy: string;
}

export type LaborCostSource = 'siteVisit' | 'task' | 'timesheet';

/**
 * Timesheet approval: the site team submits hours, the Project Manager approves them (they post to the ledger and
 * the project cost at once) or rejects them with a reason. An entry without a status was booked directly: posted.
 */
type LaborStatus = 'submitted' | 'posted' | 'rejected';

/** Where the hourly rate came from: the HR salary, the default for the person's role, or a rate typed in. */
export type LaborRateSource = 'salary' | 'role' | 'manual';

/** Direct labour charged to a project: hours × hourly cost rate, from a site visit, task or timesheet. */
export interface LaborCostEntry {
  status?: LaborStatus;
  rateSource?: LaborRateSource;
  submittedBy?: string;
  submittedAt?: string;
  decidedBy?: string;
  decidedAt?: string;
  rejectReason?: string;
  id: string;
  code: string;
  projectId: string;
  employeeId: string;
  date: string;
  hours: number;
  rate: number;
  amount: number;
  source: LaborCostSource;
  /** The task or visit the hours were booked against, for drill-down. */
  sourceCode?: string;
  note?: L;
}

export interface CoordinationLog {
  id: string;
  kind: 'client' | 'consultant';
  subject: L;
  contact: L;
  by: string;
  date: string;
  outcome: L;
}

type RiskKind = 'issue' | 'risk';
export type IssueStatus = 'open' | 'inProgress' | 'resolved';

export interface ProjectIssue {
  id: string;
  code: string;
  kind: RiskKind;
  title: L;
  severity: TicketPriority;
  status: IssueStatus;
  ownerId: string;
  date: string;
}

interface ProjectEvent {
  id: string;
  actorId: string;
  action: L;
  target?: string;
  time: string;
  dept: 'projects' | 'technical' | 'procurement' | 'sales';
}

/**
 * A project document revision. Revisions of one document share its title; `version` counts up from 1.
 * `date` is when it was uploaded, `documentDate` the date on the document itself.
 */
export interface ProjectDocument {
  id: string;
  /** File name. */
  name: string;
  type: ProjectDocumentType;
  title: string;
  version: number;
  by: string;
  date: string;
  documentDate: string;
  notes?: string;
  /** The stored file. Older demo records have none. */
  file?: { type: string; size: number; url: string };
}

interface HandoverRecord {
  certificateCode: string;
  warrantyStart: string;
  warrantyMonths: number;
  signedBy?: string;
  signedAt?: string;
  /** Drawn signature as a PNG data URL, when the client signed online. */
  signature?: string;
  /** The portal Terms of Use / Privacy Policy versions the customer had accepted when signing (absent: none set). */
  consent?: {
    kind: 'portalTerms' | 'portalPrivacy';
    version: number;
    acceptedAt: string;
    ip?: string;
    userAgent?: string;
  }[];
}

export interface Project {
  id: string;
  code: string;
  title: L;
  clientId: string;
  /** Sales engineer who won the job. */
  ownerId: string;
  pmId: string;
  engineerId: string;
  supervisorId: string;
  technicianIds: string[];
  consultantId: string;
  contractorId: string;
  caseId?: string;
  handoffId?: string;
  leadCode?: string;
  surveyCode: string;
  boqCode: string;
  quotationCode: string;
  contractCode: string;
  currency: Currency;
  value: number;
  systems: SystemId[];
  projectType?: ProjectType;
  boqItems: BoqItem[];
  paymentTerms: PaymentMilestone[];
  status: ProjectStatus;
  health: Health;
  startDate: string;
  endDate: string;
  phases: ProjectPhase[];
  milestones: ProjectMilestone[];
  scheduleBaseline?: ScheduleBaseline;
  /** PRJ-02: missing means draft (never submitted). */
  baselineApproval?: BaselineApproval;
  /** PRJ-02: newest first. */
  earlyProcurement?: EarlyProcurement[];
  hold?: ProjectHold;
  /** Newest first. */
  scheduleChanges?: ScheduleChange[];
  /** By BOQ item id. */
  materialPlan?: Record<string, MaterialPlanEntry>;
  areas: ProgressArea[];
  progressSubmissions: ProgressSubmission[];
  variations: Variation[];
  /** PRJ-07: the BOQ as it stood before each approved change, newest first. */
  boqRevisions?: BoqRevision[];
  /** The working cost estimate by category (the forecast). The frozen baseline is budgetBaseline. */
  budget: ProjectBudget;
  /** Frozen at registration; missing on older records, where the estimate stands in for it. */
  budgetBaseline?: BudgetBaseline;
  /** Approved variations: current budget = baseline + these. */
  budgetAdjustments?: BudgetAdjustment[];
  received: number;
  logs: CoordinationLog[];
  issues: ProjectIssue[];
  events: ProjectEvent[];
  documents: ProjectDocument[];
  handover?: HandoverRecord;
  /** The PM's proposed team and the Technical Manager's decision. Absent on legacy records: the team is approved. */
  teamAssignment?: TeamAssignment;
  /** One record per delayed task: cause, owner, corrective action and escalation. */
  delayRecords?: DelayRecord[];
  /** Site city; set on projects brought in by the legacy data migration (others use the client's city). */
  cityId?: string;
  /** Brought in by the legacy data migration. */
  migrated?: boolean;
}

/* ---------- Project team assignment ---------- */

type ProjectTeamRole = 'engineer' | 'supervisor' | 'technician';
type TeamAssignmentStatus = 'pending' | 'approved' | 'rejected';

export interface ProjectTeamMember {
  employeeId: string;
  role: ProjectTeamRole;
}

interface TeamAssignmentEvent {
  action: 'proposed' | 'approved' | 'rejected';
  by: string;
  at: string;
  members: ProjectTeamMember[];
  note?: string;
}

/** The Project Manager proposes the team; the Technical Manager approves the technical assignment. */
export interface TeamAssignment {
  members: ProjectTeamMember[];
  status: TeamAssignmentStatus;
  proposedBy: string;
  proposedAt: string;
  /** Why someone on leave in the project dates is still proposed. */
  note?: string;
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
  history: TeamAssignmentEvent[];
}

/** Read-only availability from HR data for the project dates: approved leave and current load. */
export interface MemberAvailability {
  employeeId: string;
  leave: { code: string; from: string; to: string }[];
  activeProjects: number;
  openTasks: number;
}

/* ---------- Delay records ---------- */

export type DelayCause =
  | 'materialShortage'
  | 'supplierDelay'
  | 'client'
  | 'siteAccess'
  | 'designChange'
  | 'manpower'
  | 'consultantApproval'
  | 'permits'
  | 'weather'
  | 'other';
export type DelayStatus = 'open' | 'inProgress' | 'resolved';
export const delayStatuses: DelayStatus[] = ['open', 'inProgress', 'resolved'];
export type EscalationLevel = 'projectManager' | 'technicalManager';

interface DelayRecordEvent {
  action: 'created' | 'updated' | 'escalated' | 'resolved';
  by: string;
  at: string;
  level?: EscalationLevel;
  note?: string;
}

export interface DelayRecord {
  id: string;
  taskId: string;
  projectId: string;
  cause: DelayCause;
  detail: L;
  ownerId: string;
  correctiveAction: L;
  targetDate: string;
  status: DelayStatus;
  escalation: EscalationLevel;
  materialRequestId?: string;
  purchaseOrderId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  history: DelayRecordEvent[];
}

/* ---------- Technical ---------- */

export type TeamRole =
  | 'technicalManager'
  | 'projectEngineer'
  | 'siteSupervisor'
  | 'installation'
  | 'programming'
  | 'testing'
  | 'qc'
  | 'documentation';
export const teamRoles: TeamRole[] = [
  'technicalManager',
  'projectEngineer',
  'siteSupervisor',
  'installation',
  'programming',
  'testing',
  'qc',
  'documentation'
];

export type TaskStatus = 'todo' | 'inProgress' | 'review' | 'done';
export const taskStatuses: TaskStatus[] = ['todo', 'inProgress', 'review', 'done'];

export interface TechTask {
  id: string;
  code: string;
  title: L;
  projectId: string;
  system: SystemId;
  /** T-15: the project phase it belongs to. */
  phaseId?: string;
  assigneeId: string;
  priority: TicketPriority;
  status: TaskStatus;
  due: string;
  /** Planned dates; the planned finish defaults to `due`. */
  plannedStart?: string;
  plannedFinish?: string;
  /** Set when the task moves to in progress and to done. */
  actualStart?: string;
  actualFinish?: string;
  /** The material and purchase records the task waits for. */
  materialRequestId?: string;
  purchaseRequestId?: string;
  purchaseOrderId?: string;
}

export interface SiteReport {
  id: string;
  code: string;
  projectId: string;
  authorId: string;
  date: string;
  summary: L;
  crew: number;
  hours: number;
  photos: string[];
  /** Missing on older reports: daily. */
  type?: SiteReportType;
  materials?: ReportMaterial[];
  signedBy?: string;
  signature?: string;
  /** Missing on older reports. */
  review?: ReportReview;
}

export const siteReportTypes = ['daily', 'installation', 'inspection', 'testing', 'handover', 'incident'] as const;
export type SiteReportType = (typeof siteReportTypes)[number];

export interface CheckItem {
  id: string;
  label: L;
  state: 'pending' | 'pass' | 'fail';
  /** A mandatory item must pass before the project can be completed or handed over. */
  mandatory: boolean;
  /** Every recorded result, oldest first; feeds the failed-tests report. Older records have none. */
  history?: CheckResult[];
}

/** One recorded test result: who set it and when. */
interface CheckResult {
  state: CheckItem['state'];
  at: string;
  by?: string;
}

export interface Checklist {
  id: string;
  code: string;
  kind: 'qc' | 'testing';
  projectId: string;
  system: SystemId;
  title: L;
  inspectorId: string;
  items: CheckItem[];
  date: string;
  reviewStatus?: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface Snag {
  id: string;
  code: string;
  projectId: string;
  title: L;
  location: L;
  severity: TicketPriority;
  status: IssueStatus;
  assigneeId: string;
  date: string;
}

export interface SiteVisit {
  employeeId: string;
  projectId: string;
  checkIn: string;
  checkOut?: string;
  /** Time corrections, newest first, each with the times it replaced. */
  corrections?: { at: string; by: string; reason: string; checkIn: string; checkOut?: string }[];
}

/* ---------- Procurement ---------- */

export interface Supplier {
  id: string;
  code: string;
  name: L;
  categories: SystemId[];
  rating: number;
  leadDays: number;
  paymentTerms: L;
  warrantyMonths: number;
  contact: L;
  phone: string;
  email: string;
  country: 'AE' | 'CN' | 'DE';
  /** NFR-02: the currency it invoices in. Missing means AED. */
  currency?: SupplierCurrency;
  /** INT-03: where it is paid, for the bank payment file. SWIFT is needed for a transfer in another currency. */
  bankName?: string;
  iban?: string;
  swift?: string;
  /** PRE-04: new bank details waiting for Accounts (or the GM / CEO) to verify; nothing is transferred meanwhile. */
  bankChange?: { bankName?: string; iban?: string; swift?: string; by: string; at: string };
  /** The last verification of the bank details. */
  bankVerified?: { by: string; at: string; note: string };
  /** PRE-01: what it sells; missing means both. */
  kind?: SupplierKind;
  /** Tax registration number, 15 digits. */
  trn?: string;
  addedBy?: string;
  /** PRE-04: the decision on a new supplier, which nothing is bought from while it is `pending`. */
  approval?: { by: string; at: string; approved: boolean; note?: string };
  /** What was changed on it, newest first: field → [before, after]. */
  history?: { by: string; at: string; changes: Record<string, [unknown, unknown]> }[];
  status: 'active' | 'inactive' | 'pending';
  /** PRE-04: Pre-sales' technical approval of a material or equipment supplier, before Purchasing approves it. */
  technicalApproval?: { by: string; at: string; approved: boolean; note?: string };
  /** PRE-04: its other bank accounts; one is paid only once verified (and made the account paid). */
  bankAccounts?: SupplierBankAccount[];
  /** PRE-04: trade licence, VAT certificate, bank letter… */
  documents?: SupplierDocument[];
  /** PRE-01: its price per item, each with the prices it replaced. */
  priceList?: SupplierPrice[];
  /** PRE-01: what its rating was worked out from (on the list only). */
  ratingBasis?: SupplierRatingBasis;
  /** PRC-04: marked high-risk by Purchasing: an order from it takes an extra approval step. */
  highRisk?: boolean;
}

export type SupplierKind = 'material' | 'service' | 'both';

export interface SupplierBankAccount {
  id: string;
  bankName: string;
  iban: string;
  swift: string;
  by: string;
  at: string;
  verified?: { by: string; at: string; note: string };
}

export type SupplierDocumentKind =
  'tradeLicense' | 'vatCertificate' | 'bankLetter' | 'agreement' | 'catalogue' | 'other';
export const supplierDocumentKinds: SupplierDocumentKind[] = [
  'tradeLicense',
  'vatCertificate',
  'bankLetter',
  'agreement',
  'catalogue',
  'other'
];

export interface SupplierDocument {
  id: string;
  kind: SupplierDocumentKind;
  name: string;
  number?: string;
  /** YYYY-MM-DD */
  expiresAt?: string;
  by: string;
  at: string;
}

export interface SupplierPriceEntry {
  model: string;
  price: number;
  currency: string;
  /** YYYY-MM-DD: valid from. */
  from: string;
  by: string;
  at: string;
}

export interface SupplierPrice extends SupplierPriceEntry {
  /** The prices it replaced, newest first. */
  history: SupplierPriceEntry[];
}

/** Percentages; null where there is nothing to judge by yet. */
export interface SupplierRatingBasis {
  rating: number;
  onTime: number | null;
  rejects: number | null;
  price: number | null;
  orders: number;
}

export interface MaterialLine {
  id: string;
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  qty: number;
  /** Estimated cost from the BOQ, in the project currency. */
  unitCost: number;
  /** Units covered from warehouse stock when the request was raised. Only the rest is purchased. */
  inStock?: number;
  /** Of those, how many the store has issued. */
  issued?: number;
  /** The BOQ line it is for. */
  boqItemId?: string;
  /** PRE-03: the item code of its item, carried from the request to the order. */
  sku?: string;
  /** PRJ-05: what the line asked for before an approved substitute; its BOQ use stays on this item. */
  original?: { model: string; name: L; brand: string; unitCost: number };
  /** PRJ-05: a substitute item proposed for the line, and its decision. */
  substitute?: MaterialSubstitute;
  /** PRJ-05: bought in a consolidated purchase request instead of the request's own. */
  consolidatedInto?: { prId: string; prCode: string; mrId: string };
  /** PRJ-05: on a consolidated line, the request lines it buys, per project. */
  sources?: ConsolidatedSource[];
  /** PRJ-05: on a consolidated line, each project's share (the order line's allocation). */
  allocations?: LineShare[];
  /** PRJ-05: what the store issued of the line (worked out when the requests are listed). */
  issuedQty?: number;
  lineStatus?: MaterialLineStatus;
}

/** PRJ-05: where one line of a material request stands. */
export type MaterialLineStatus = 'requested' | 'approved' | 'substituted' | 'partlyIssued' | 'issued' | 'cancelled';

export interface MaterialSubstitute {
  itemId: string;
  model: string;
  name: L;
  brand: string;
  unitCost: number;
  reason: string;
  by: string;
  at: string;
  status: 'proposed' | 'approved' | 'rejected';
  /** PRE-03: an alternative approved in the catalog for the line's item. */
  approvedAlternative?: boolean;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface ConsolidatedSource {
  mrId: string;
  mrCode: string;
  lineId: string;
  projectId: string;
  qty: number;
}

/** Units of a line that must be bought: the quantity not covered from stock. */
export const shortageOf = (l: Pick<MaterialLine, 'qty' | 'inStock'>) => Math.max(0, l.qty - (l.inStock ?? 0));

/** `pending` waits for approval; `reserved` is all set aside in the store; `allocated` is all issued. */
export type MaterialRequestStatus =
  'pending' | 'rejected' | 'cancelled' | 'sent' | 'reserved' | 'inProcurement' | 'received' | 'allocated';

export type RequestPriority = 'normal' | 'high' | 'urgent';

export interface MaterialRequest {
  id: string;
  code: string;
  /** Empty for stock and for service parts. */
  projectId: string;
  /** SRV-01: parts for a ticket or a preventive visit. */
  ticketId?: string;
  visitId?: string;
  requestedBy: string;
  neededBy: string;
  createdAt: string;
  status: MaterialRequestStatus;
  currency: Currency;
  lines: MaterialLine[];
  priority?: RequestPriority;
  note?: string;
  /** Asks for more than the BOQ still needs: the Project Manager may not approve it. */
  overBoq?: boolean;
  overReason?: OverBoqReason;
  /** STR-02: the store has put it together, ready to hand over. */
  picked?: { by: string; at: string };
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  /** SRF-03: each system's form as it was when the request was raised, with its answers. */
  /** PRJ-02: the early-procurement exception it was asked under, before the baseline was approved. */
  earlyExceptionId?: string;
  forms?: SrfFormAnswers[];
}

/** SRF-03: the kinds of question a request form asks. */
export const srfFieldTypes = ['text', 'number', 'select', 'yesNo', 'photo'] as const;
export type SrfFieldType = (typeof srfFieldTypes)[number];

/** SRF-03: one question of a system's request form. */
export interface SrfField {
  /** Unique in the form; letters and digits. */
  key: string;
  label: L;
  type: SrfFieldType;
  required: boolean;
  /** The choices of a select (two or more). */
  options?: { value: string; label: L }[];
  /** Shown only when an earlier field has this value (a yes/no answer as 'yes' / 'no'). */
  showIf?: { field: string; equals: string };
}

/** SRF-03: the request form of one system; a changed form gets the next version. */
export interface SrfForm {
  system: SystemId;
  version: number;
  fields: SrfField[];
}

export type SrfAnswer = string | number | boolean;

/** SRF-03: what a request keeps: the form as it was, and the answers to its shown fields. */
export interface SrfFormAnswers extends SrfForm {
  answers: Record<string, SrfAnswer>;
}

export const overBoqReasons = ['breakage', 'siteChange', 'measurement', 'other'] as const;
export type OverBoqReason = (typeof overBoqReasons)[number];

export const purchasePurposes = ['project', 'stock', 'office', 'operational', 'maintenance', 'asset'] as const;
export type PurchasePurpose = (typeof purchasePurposes)[number];

/** A share of a purchase charged to a cost centre (Settings › Fixed lists); the shares add up to 100. */
export interface CostShare {
  id: string;
  percent: number;
}

/** SRF-03: material that goes together, added to a request in one go. */
export interface MaterialKit {
  id: string;
  name: string;
  lines: Pick<MaterialLine, 'system' | 'name' | 'brand' | 'model' | 'qty'>[];
}

/** STR-01: stock set aside now, with the requests that still miss it and could take it. */
export interface ReservationRow {
  id: string;
  itemId: string;
  name: L;
  model: string;
  qty: number;
  warehouseId: WarehouseId;
  projectId: string;
  mrId: string;
  mrCode: string;
  targets: { mrId: string; code: string; projectId: string; qty: number }[];
}

/** STR-01: reserved stock asked to go to another project; what its owner loses is bought again for it. */
export interface ReservationMove {
  id: string;
  reservationId: string;
  itemId: string;
  name: L;
  model: string;
  qty: number;
  fromMrId: string;
  toMrId: string;
  fromProjectId: string;
  toProjectId: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
}

/** `merged`: its lines went into a consolidated purchase request (PRJ-05). */
export type PurchaseRequestStatus = 'draft' | 'pending' | 'approved' | 'rejected' | 'rfq' | 'ordered' | 'merged';

export interface PurchaseRequest {
  id: string;
  code: string;
  mrId: string;
  projectId: string;
  status: PurchaseRequestStatus;
  createdAt: string;
  currency: Currency;
  value: number;
  /** Who raised the request (the material requester, or whoever submitted a draft). Never its approver. */
  requestedBy?: string;
  decidedBy?: string;
  comment?: string;
  /** Why a manual request (not from a material request) is needed. */
  reason?: string;
  /** When a manual request needs the material. */
  neededBy?: string;
  /** PRC-01: what it is for, and who bears it. */
  purpose?: PurchasePurpose;
  costCentres?: CostShare[];
  /** PRJ-05: buys lines of one item consolidated from several material requests, split by project. */
  consolidated?: boolean;
}

/** What a supplier asks for one line, and how many of it they can supply. */
export interface QuoteLine {
  lineId: string;
  unitPrice: number;
  qty: number;
}

export interface SupplierQuote {
  supplierId: string;
  /** Missing on replies recorded as one total. */
  lines?: QuoteLine[];
  freight?: number;
  /** Off the whole offer only. */
  discount?: number;
  /** False: what they offer does not fit technically, so it cannot be awarded. */
  technicalFit?: boolean;
  /** The lines plus freight, less the discount. */
  price: number;
  leadDays: number;
  warrantyMonths: number;
  paymentTerms: L;
  /** PRC-03: the currency the supplier quoted in, when not the RFQ's, and its rate to the RFQ's (prices above are converted). */
  currency?: string;
  fxRate?: number;
}

/** A supplier's reply as Procurement records it; the warranty defaults to the supplier's usual one. */
export type QuoteInput = Pick<
  SupplierQuote,
  'supplierId' | 'leadDays' | 'freight' | 'discount' | 'technicalFit' | 'currency' | 'fxRate'
> & {
  warrantyMonths?: number;
  lines: { lineId: string; unitPrice: number; qty?: number }[];
};

export interface Rfq {
  id: string;
  code: string;
  prId: string;
  mrId: string;
  projectId: string;
  status: 'sent' | 'quoted' | 'awarded';
  createdAt: string;
  dueDate: string;
  currency: Currency;
  supplierIds: string[];
  quotes: SupplierQuote[];
  /** What suppliers are asked to price: the request's shortage. */
  lines?: MaterialLine[];
  /** Replies replaced by a revision, newest first. */
  quoteHistory?: { at: string; quotes: SupplierQuote[] }[];
  /** Missing when several suppliers share it. */
  awardedTo?: string;
}

interface PoLine extends MaterialLine {
  unitPrice: number;
  received: number;
  /** PRC-01: the line split across projects, cost centres and general stock; the rows add up to the line. */
  allocations?: LineShare[];
}

/**
 * PRC-01: one share of a purchase order line: for a project (set aside for it when it arrives), a cost centre
 * (charged to it when it arrives) or, naming neither, general stock (not expensed until issued).
 */
export interface LineShare {
  projectId?: string;
  costCentre?: string;
  qty: number;
  percent: number;
  /** What of this share has arrived. */
  received: number;
}

/** PRC-01: a share as entered: by quantity or by percent of the line. */
export type LineShareInput = { projectId?: string; costCentre?: string; qty?: number; percent?: number };

/** PRC-01: what of a receipt went to each share of a split line. */
export type ShareSplit = { projectId?: string; costCentre?: string; qty: number };

/** Without an RFQ: a small direct purchase, or an emergency the GM or CEO approves. */
export type PurchaseRoute = 'direct' | 'emergency';

type PoStatus = 'pendingApproval' | 'approved' | 'rejected' | 'cancelled';
type DeliveryStatus = 'ordered' | 'partial' | 'delivered';
type MaterialApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface PurchaseOrder {
  id: string;
  code: string;
  /** Missing on an order placed without an RFQ. */
  rfqId?: string;
  /** How it was placed without an RFQ, and why. */
  route?: PurchaseRoute;
  routeReason?: string;
  /** Part of the total. */
  freight?: number;
  discount?: number;
  prId: string;
  mrId: string;
  projectId: string;
  supplierId: string;
  status: PoStatus;
  delivery: DeliveryStatus;
  materialApproval: MaterialApprovalStatus;
  lines: PoLine[];
  currency: Currency;
  total: number;
  paymentTerms: L;
  createdAt: string;
  eta: string;
  /** Who awarded the order; they may not approve it. */
  requestedBy?: string;
  /** PRC-04: the share paid to the supplier in advance (above Settings › Approvals' percentage: an extra step). */
  advancePercent?: number;
  decidedBy?: string;
  materialDecidedBy?: string;
  materialDecidedAt?: string;
  directToSite?: boolean;
  /** Why the order was cancelled, and by whom. */
  cancelReason?: string;
  cancelledBy?: string;
  /** B12: the totals delivered to site so far (with serial numbers of tracked units), and each delivery. */
  siteReceipt?: {
    by: string;
    at: string;
    lines: SiteReceiptLine[];
    postingCode: string;
    deliveries?: { by: string; at: string; lines: SiteReceiptLine[]; postingCode: string }[];
  };
  /** Brought in from the old system by the table's import: outside the approval flow, skipped by supplier KPIs. */
  migrated?: boolean;
  /** Closed short: the quantity not received was cancelled with the supplier. */
  shortClose?: {
    reason: string;
    by: string;
    at: string;
    lines: { lineId: string; qty: number }[];
    previousTotal: number;
  };
}

/* ---------- Store ---------- */

/** Warehouses are records (Store › Warehouses), so their ids are not fixed. */
export type WarehouseId = string;

export interface Warehouse {
  id: WarehouseId;
  name: L;
  manager?: string;
  /** Closed warehouses take no more stock. */
  active?: boolean;
  /** B14: the cities whose clients it serves. */
  cities?: string[];
  /** B14: serves clients in a city no store lists. */
  isDefault?: boolean;
}

export interface InventoryItem {
  id: string;
  sku: string;
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  /** AED, for valuation. */
  unitCost: number;
  minStock: number;
  stock: Record<WarehouseId, number>;
  serialized: boolean;
  /** Serial numbers in stock now. */
  serials: string[];
  /** Received and waiting for Technical's approval, per warehouse: not in `stock`. */
  quarantine?: Record<WarehouseId, number>;
  /** Part of `stock` set aside for projects, per warehouse. */
  reserved?: Record<WarehouseId, number>;
  /** Ordered and not received yet. */
  incoming?: number;
  /** The unit stock is counted in (`pc`, `m`), and the one it is bought in with how many it holds (a roll of 305). */
  unit?: string;
  purchaseUnit?: string;
  purchaseFactor?: number;
  /** STR-03: the shelf in each warehouse. */
  bins?: Record<WarehouseId, string>;
  /** STR-05: rolls or lengths already cut (cable, pipe): what is left of each. */
  remnants?: StockRemnant[];
  /** STR-04: tracked by lot (batch), with expiry dates; never together with serial numbers. */
  lotTracked?: boolean;
  /** STR-04: the tracking rule (none, serial, batch, batch with expiry); sets `serialized` / `lotTracked`. */
  tracking?: TrackingMode;
  /** STR-04: its own barcode; missing, the SKU is the barcode. */
  barcode?: string;
  /** STR-04: what each lot holds in each warehouse, expiry first (as listed). */
  lots?: (LotQty & { warehouseId: WarehouseId })[];
  /** PRJ-06: the waste allowed on its BOQ quantity, in percent; missing takes Settings › Automation. */
  wastePercent?: number;
  lastMovement: string;
}

/** STR-04: how an item's units are told apart where stock moves. */
export type TrackingMode = 'none' | 'serial' | 'batch' | 'batchExpiry';

/** STR-04: one printable label: the barcode (CODE128) and a QR of "code|model"; a serial label carries the serial. */
export interface ItemLabel {
  itemId: string;
  sku: string;
  barcode: string;
  qr: string;
  name: L;
  brand: string;
  model: string;
  tracking: TrackingMode;
  serial?: string;
  copies: number;
}

/** STR-04: where a scanned serial number is. */
export interface SerialLookup {
  serial: string;
  status: StockSerial['status'];
  itemId: string;
  sku?: string;
  barcode?: string;
  name?: L;
  model?: string;
  warehouseId?: WarehouseId;
  projectId?: string;
  receiptId?: string;
  receiptCode?: string;
  poId?: string;
  allocationId?: string;
}

/** STR-04: a quantity of one lot (batch), with its expiry date (YYYY-MM-DD) when it has one. */
export interface LotQty {
  lot: string;
  qty: number;
  expiry?: string;
}

/** STR-04: the balance of one lot of an item in one warehouse. */
export interface StockLot extends LotQty {
  itemId: string;
  warehouseId: WarehouseId;
  /** When it first came in: first in, first out among lots without an expiry. */
  receivedAt: string;
}

export interface StockRemnant {
  id: string;
  warehouseId: WarehouseId;
  length: number;
  /** What cut it (an adjustment or transfer code). */
  ref: string;
  at: string;
}

/** STR-03: stock dispatched from one warehouse, in transit until the other receives it (with any difference). */
export interface StockTransfer {
  id: string;
  code: string;
  itemId: string;
  from: WarehouseId;
  to: WarehouseId;
  qty: number;
  serials?: string[];
  /** STR-04: the lots that travel. */
  lots?: LotQty[];
  status: 'inTransit' | 'received';
  note?: string;
  dispatchedBy: string;
  dispatchedAt: string;
  receivedQty?: number;
  receivedSerials?: string[];
  receivedBy?: string;
  receivedAt?: string;
  receiveNote?: string;
  /** The shortfall, written off once approved. */
  adjustmentId?: string;
}

export type StockCountKind = 'full' | 'cycle' | 'blind';
export const stockCountKinds: StockCountKind[] = ['full', 'cycle', 'blind'];

/** STR-03: a count of a warehouse; a blind one hides the books (`bookQty`) until it is submitted. */
export interface StockCount {
  id: string;
  code: string;
  warehouseId: WarehouseId;
  kind: StockCountKind;
  status: 'open' | 'submitted';
  lines: { itemId: string; model: string; name: L; bookQty?: number; countedQty?: number; serials?: string[] }[];
  startedBy: string;
  startedAt: string;
  submittedBy?: string;
  submittedAt?: string;
  /** The codes of the differences sent for approval. */
  adjustments?: string[];
}

export type MovementKind = 'in' | 'out' | 'allocation' | 'return' | 'transfer' | 'adjustment';

export interface StockMovement {
  id: string;
  code: string;
  kind: MovementKind;
  itemId: string;
  warehouseId: WarehouseId;
  qty: number;
  projectId?: string;
  ref: string;
  by: string;
  date: string;
  serials?: string[];
  lots?: LotQty[];
  /** B6: the item's cost when it moved, so a later price never revalues it. */
  unitCost?: number;
}

export interface GoodsReceipt {
  id: string;
  code: string;
  poId: string;
  mrId: string;
  projectId: string;
  warehouseId: WarehouseId;
  lines: {
    lineId: string;
    qty: number;
    itemId?: string;
    held?: number;
    unitCost?: number;
    lots?: LotQty[];
    /** PRC-01: a split line's share of what arrived. */
    split?: ShareSplit[];
  }[];
  by: string;
  date: string;
  /** In quarantine until Technical approves the material. */
  state?: 'quarantine' | 'accepted';
  /** What it is worth without VAT; missing on receipts from before they were booked. */
  value?: number;
}

/** Stock set aside for a project's request. */
export interface StockReservation {
  id: string;
  itemId: string;
  warehouseId: WarehouseId;
  projectId: string;
  mrId: string;
  /** Received on this order; missing when it came from stock on hand. */
  poId?: string;
  model: string;
  name: L;
  qty: number;
  status: 'open' | 'issued' | 'released';
}

/** One unit's manufacturer serial number, from its receipt to where it was installed. */
export interface SiteReceiptLine {
  lineId: string;
  qty: number;
  serials?: string[];
}

export interface StockSerial {
  itemId: string;
  serial: string;
  /** adjusted: left the store by an approved count or stock-out. */
  status: 'held' | 'inStock' | 'inTransit' | 'issued' | 'installed' | 'returned' | 'adjusted';
  receiptId?: string;
  /** Where it is while in stock; missing on units from before warehouses were tracked. */
  warehouseId?: WarehouseId;
  projectId?: string;
  allocationId?: string;
}

/** What the site confirmed of an issue. */
export interface IssueReceipt {
  by: string;
  at: string;
  lines: { model: string; qty: number }[];
  note?: string;
}

/** Material issued to a site, as the site team sees it: no prices. */
export interface SiteIssue {
  id: string;
  code: string;
  mrId: string;
  projectId: string;
  date: string;
  by: string;
  lines: { name: L; model: string; qty: number; serials?: string[] }[];
  siteReceipt?: IssueReceipt;
}

export interface Allocation {
  id: string;
  code: string;
  mrId: string;
  /** Empty when the material was issued from existing stock when the request was raised. */
  poId: string;
  projectId: string;
  warehouseId: WarehouseId;
  lines: { name: L; model: string; qty: number; unitPrice: number; serials?: string[]; lots?: LotQty[] }[];
  siteReceipt?: IssueReceipt;
  by: string;
  date: string;
  currency: Currency;
  cost: number;
}

type StockReturnStatus = 'pending' | 'approved' | 'rejected';

/** Material sent back from a project. Stock only moves once the Procurement Manager approves it. */
export interface StockReturn {
  id: string;
  code: string;
  allocationId: string;
  projectId: string;
  warehouseId: WarehouseId;
  model: string;
  name: L;
  qty: number;
  serials?: string[];
  /** STR-04: the lots going back, among those issued on the line. */
  lots?: LotQty[];
  status: StockReturnStatus;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
}

type StockAdjustmentStatus = 'pending' | 'approved' | 'rejected';

/** A stock count that differs from the books. The balance changes only once the Procurement Manager approves it. */
export interface StockAdjustment {
  id: string;
  code: string;
  itemId: string;
  warehouseId: WarehouseId;
  /** Balance on the books when the count was entered. */
  bookQty: number;
  countedQty: number;
  reason: string;
  /** B12: the serial numbers of tracked units leaving (or found). */
  serials?: string[];
  status: StockAdjustmentStatus;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  /** On approval: the unit cost used and the value posted (counted − books) × unit cost; + gain, − loss. */
  unitCost?: number;
  value?: number;
  /** The journal entry the gain or loss posted as. */
  entryCode?: string;
  /** STR-05: cut from a remnant (`id`) or full rolls (`cut`), or a remnant scrapped. */
  remnant?: { id?: string; cut?: boolean; scrap?: boolean };
}

type SupplierReturnStatus = 'pending' | 'approved' | 'rejected';

/** Goods sent back to the supplier of a purchase order. Stock leaves only when the Procurement Manager approves. */
export interface SupplierReturn {
  id: string;
  code: string;
  poId: string;
  poCode: string;
  supplierId: string;
  /** What the goods are worth without VAT, once they were booked. */
  netValue?: number;
  warehouseId: WarehouseId;
  lines: {
    lineId: string;
    itemId: string;
    name: L;
    model: string;
    qty: number;
    unitValue: number;
    serials?: string[];
  }[];
  /** VAT-inclusive value at the order price, AED. */
  value: number;
  reason: string;
  status: SupplierReturnStatus;
  requestedBy: string;
  requestedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
  /** The debit note raised against the supplier bill, when there was one. */
  debitNoteCode?: string;
  billCode?: string;
}

/** Ready for the Phase 3 general ledger: one entry per material movement into a project. */
export interface CostPosting {
  id: string;
  code: string;
  projectId: string;
  /** PRC-01: a cost centre's share of a split purchase, charged to it (no project) when the goods arrive. */
  costCentre?: string;
  account: 'materialCost';
  sourceType: 'allocation' | 'return' | 'directToSite' | 'variation' | 'costCentre';
  sourceCode: string;
  amount: number;
  currency: Currency;
  date: string;
  status: 'posted';
}
