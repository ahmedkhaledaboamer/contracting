import type { BoqItem, Currency, DeptId, Health, L, ProjectType, SystemId, Campaign } from './domain';
import type { PublicLinkSummary } from './portal';

export type QuotationStatus =
  'draft' | 'pendingApproval' | 'submitted' | 'approved' | 'rejected' | 'expired' | 'cancelled';
type InvoiceStatus = 'paid' | 'partial' | 'overdue' | 'sent';
export type TicketPriority = 'low' | 'medium' | 'high' | 'critical';
type TicketStatus = 'open' | 'inProgress' | 'resolved';

export interface QuotationRow {
  code: string;
  version: number;
  title: L;
  value: number;
  discount: number;
  status: QuotationStatus;
  /** Only on quotations issued with one: new quotations have no validity period (SAL-09). */
  validUntil?: string;
}

export interface ProjectRow {
  code: string;
  title: L;
  progress: number;
  health: Health;
  pmId: string;
  value: number;
  startDate: string;
}

export interface InvoiceRow {
  code: string;
  milestone: L;
  amount: number;
  vat: number;
  /** Received so far, and what is still open. */
  paid: number;
  balance: number;
  status: InvoiceStatus;
  dueDate: string;
}

export interface TicketRow {
  code: string;
  subject: L;
  priority: TicketPriority;
  status: TicketStatus;
  slaHours: number;
  techId?: string;
  openedAt: string;
}

export interface AmcRow {
  code: string;
  status: 'active' | 'expiring' | 'expired' | 'renewed' | 'cancelled';
  coverage: SystemId[];
  visitsPerYear: number;
  visitsDone: number;
  nextVisit: string;
  endDate: string;
  value: number;
}

export interface DocumentRow {
  id: string;
  name: string;
  kind: L;
  version: number;
  size: string;
  uploadedBy: string;
  date: string;
  /** The stored file, when there is one (survey photos, submittal drawings). */
  url?: string;
}

export interface TimelineEvent {
  id: string;
  actorId: string;
  action: L;
  target?: string;
  time: string;
  dept: DeptId;
}

/* ---------- Phase 1 hand-off chain records ---------- */

type LeadStatus = 'new' | 'assigned' | 'converted' | 'disqualified';
export type SurveyStatus = 'requested' | 'scheduled' | 'completed';
/** A submitted BOQ waits for Technical approval; only an approved BOQ can be turned into a quotation. */
export type BoqDocStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'quoted';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
/**
 * draft → signaturePending (a signing link went out) → signed (every page of both documents signed and the
 * signing completed) → converted (the project exists). A closed link or unfinished signing stays signaturePending.
 */
type ContractStatus = 'draft' | 'signaturePending' | 'signed' | 'converted';

export type LeadGrade = 'hot' | 'warm' | 'cold' | 'unqualified' | 'invalid';

export interface Lead {
  id: string;
  code: string;
  name: L;
  clientId: string;
  dealId: string;
  campaignId: string;
  contact: L;
  phone: string;
  email: string;
  cityId: string;
  systems: SystemId[];
  projectType?: ProjectType;
  value: number;
  currency: Currency;
  ownerId: string;
  /** 0–100, from Settings › Automation › Lead scoring. Computed on read (features/sales/leadScore.ts). */
  score: number;
  /** MKT-01: hot, warm or cold by the score or by hand; unqualified or invalid once disqualified. */
  grade?: LeadGrade;
  /** Set when a person graded it: why, who and when. */
  gradeSet?: { reason: string; by: string; at: string };
  /** When Sales first spoke to the customer (the first follow-up closed on its deal). */
  contactedAt?: string;
  status: LeadStatus;
  createdAt: string;
  /** B2C (individual) or B2B (company). Decides how portal links reach the customer: SMS or email. */
  clientType?: 'individual' | 'company';
  /** Next planned contact with the lead. Past due escalates to the Sales Manager. */
  nextFollowUp?: string;
  /** Every (re)assignment, newest first. */
  assignmentHistory?: LeadAssignment[];
  /** Who entered the lead (employee id). Marketing sees the leads its staff entered. */
  createdBy?: string;
  /** B2B: the contact person's job title. */
  jobTitle?: string;
  /** B2B: the company's address. */
  address?: string;
  /** Free notes taken when the lead was entered. */
  notes?: string;
  /** MKT-02: how it heard of us beyond the campaign, who referred it and their share, and the link it came by. */
  source?: string;
  referredBy?: string;
  referralPercent?: number;
  utm?: { source?: string; medium?: string; campaign?: string };
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

interface LeadAssignment {
  at: string;
  by: string;
  from?: string;
  to: string;
}

/** A photo or document captured on a site survey. The mock keeps a data URL for preview; a backend stores the file. */
export interface SurveyAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface SiteSurvey {
  id: string;
  code: string;
  title: L;
  clientId: string;
  dealId: string;
  ownerId: string;
  engineerId: string;
  cityId: string;
  systems: SystemId[];
  projectType?: ProjectType;
  status: SurveyStatus;
  requestedAt: string;
  scheduledAt?: string;
  completedAt?: string;
  floors: number;
  areaSqm: number;
  /** Device / outlet points measured on site, pre-filled into the BOQ quantities. */
  points: Partial<Record<SystemId, number>>;
  notes?: string;
  attachments?: SurveyAttachment[];
  /** Street, building / villa and area of the site, entered when the visit is scheduled. */
  siteAddress?: string;
  /** Visits cancelled before they took place, newest first. */
  cancellations?: { at: string; by: string; date: string; reason: string }[];
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

interface QuotationLine {
  system: SystemId;
  amount: number;
}

/** SAL-08: one priced line as the customer sees it: never a cost or a margin. They add up to the subtotal. */
export interface QuotationItem {
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  /** PRE-03: the item code the BOQ line carries. */
  sku?: string;
  spec?: string;
  image?: string;
  qty: number;
  unitPrice: number;
  amount: number;
}

/** SAL-07: a version a later one replaced, as it stood. */
export interface QuotationRevision {
  version: number;
  replacedAt: string;
  replacedBy?: string;
  reason?: string;
  status: QuotationStatus;
  boqVersion: number;
  lines: QuotationLine[];
  items?: QuotationItem[];
  subtotal: number;
  discount: number;
  net: number;
  vat: number;
  total: number;
  paymentSchedule: PaymentMilestone[];
  /** Pages the customer had signed; they are cleared with the version. */
  signedPages?: number;
}

export interface Quotation {
  id: string;
  code: string;
  version: number;
  title: L;
  clientId: string;
  dealId: string;
  ownerId: string;
  boqCode: string;
  /** Version of the BOQ the prices were taken from. */
  boqVersion: number;
  surveyCode: string;
  currency: Currency;
  projectType?: ProjectType;
  paymentSchedule: PaymentMilestone[];
  /** Proposed payment-schedule changes, newest first. One applies only after Accounts, GM and the customer. */
  scheduleChanges?: ScheduleChange[];
  paymentReview: 'draft' | 'accountsPending' | 'accountsReturned' | 'gmPending' | 'approved';
  paymentReviewComment?: string;
  lines: QuotationLine[];
  /** Missing on quotations made before items were kept. */
  items?: QuotationItem[];
  /** The versions this one replaced, newest first. */
  revisions?: QuotationRevision[];
  subtotal: number;
  discount: number;
  net: number;
  vat: number;
  total: number;
  cost: number;
  status: QuotationStatus;
  createdAt: string;
  /** Only on quotations issued with one: new quotations have no validity period (SAL-09). */
  validUntil?: string;
  rejection?: L;
  /** Set when Sales cancelled the quotation before the customer signed: when, by whom and why. */
  cancellation?: { at: string; by: string; reason: string };
  /** Everyone who generated, repriced, submitted or revised it: none of them can approve it. */
  makers?: string[];
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

export interface ApprovalRequest {
  id: string;
  code: string;
  quotationId: string;
  stage: 'accounts' | 'gm';
  requestedBy: string;
  requestedAt: string;
  status: ApprovalStatus;
  decidedBy?: string;
  decidedAt?: string;
  comment?: string;
}

/**
 * Sales proposes a new payment schedule; Accounts reviews, the GM approves, then Sales records the customer's
 * documented approval. Only then does the schedule change on the quotation (and its unsigned contract).
 */
export interface ScheduleChange {
  id: string;
  code: string;
  quotationId: string;
  previous: PaymentMilestone[];
  proposed: PaymentMilestone[];
  reason: string;
  proposedBy: string;
  proposedAt: string;
  status: 'accountsPending' | 'gmPending' | 'customerPending' | 'applied' | 'rejected';
  steps: {
    stage: 'accounts' | 'gm' | 'customer';
    status: ApprovalStatus;
    by?: string;
    at?: string;
    comment?: string;
  }[];
}

export interface PaymentMilestone {
  /** Which installment it is, for the invoices raised for it ("term-1"… by position when missing). */
  id?: string;
  label: L;
  percent: number;
  /** A project's approved increase (variation): billed for this amount instead of a share of the contract. */
  amount?: number;
}

export interface Contract {
  id: string;
  code: string;
  title: L;
  clientId: string;
  dealId: string;
  ownerId: string;
  quotationId: string;
  quotationCode: string;
  currency: Currency;
  value: number;
  total: number;
  milestones: PaymentMilestone[];
  /** Contract document version; the quotation keeps its own version. */
  version: number;
  /** Pages of both documents (quotation, then contract). Every page must be signed before the contract counts as signed. */
  pages: ContractPage[];
  /** What happened on the way to a signature, oldest first. Staff-only: never sent to the customer. */
  events: ContractEvent[];
  /** The customer said yes before signing. Progress only: it is not a signature and unlocks nothing. */
  verbalAcceptance?: { at: string; by: string; note?: string };
  status: ContractStatus;
  createdAt: string;
  signedAt?: string;
  projectCode?: string;
  /** SAL-03: asked to start before the first payment is in; only the GM or CEO allow it. */
  startException?: StartException;
  /** Its quotation is being revised or was cancelled: nobody signs it until the next approval. Computed on read. */
  onHold?: boolean;
  /** Computed by the server on read: what still stands between this contract and a project. */
  gate?: ProjectGate;
  /** Links sent to the customer for this contract, newest first. Computed on read. */
  links?: PublicLinkSummary[];
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

export type ContractDocument = 'quotation' | 'contract';
/** Customers sign only through the signing link: there is no staff or in-person signature. */
type SignatureMethod = 'drawn' | 'typed';

export interface ContractPage {
  id: string;
  document: ContractDocument;
  label: L;
  signedAt?: string;
  signedBy?: string;
  method?: SignatureMethod;
  /** Drawn signature as a PNG data URL; absent for typed signatures. */
  signatureData?: string;
  /** Version of the document the signature applies to. */
  version?: number;
  /** Where the signature came from. The mock records the browser; a backend fills `ip` from the request. */
  origin?: { ip?: string; userAgent?: string };
}

export type ContractEventType =
  | 'verbalAcceptance'
  | 'linkSent'
  | 'linkRevoked'
  | 'opened'
  | 'otpSent'
  | 'otpVerified'
  | 'otpFailed'
  | 'pageSigned'
  | 'completed'
  | 'paymentLinkSent'
  | 'paymentReceived'
  | 'paymentFailed'
  /** SAL-07: its quotation is being revised or was cancelled; then, approved again as a new version. */
  | 'withdrawn'
  | 'revised';

interface ContractEvent {
  id: string;
  at: string;
  type: ContractEventType;
  /** Employee id, 'client' or 'system:gateway'. */
  by: string;
  detail?: string;
}

/** The two conditions for opening a project from a contract. */
export interface ProjectGate {
  pagesSigned: number;
  pagesTotal: number;
  /** The first installment has a payment with status 'verified'. */
  firstPaymentVerified: boolean;
  /** Advance invoice for the first installment, once the contract is fully signed. */
  advanceInvoiceId?: string;
  /** An exception asked for: once approved the project may start before the first payment. */
  exception?: StartException;
  ready: boolean;
}

export interface StartException {
  status: 'pending' | 'approved' | 'rejected';
  by: string;
  at: string;
  reason: string;
  /** When the client is to pay, yyyy-mm-dd. */
  payBy?: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** Payload Phase 2 (Technical / Projects / Procurement) consumes — nothing is re-entered. */
export interface ProjectHandoff {
  id: string;
  code: string;
  title: L;
  clientId: string;
  ownerId: string;
  dealId: string;
  consultantId: string;
  contractorId: string;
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
  milestones: PaymentMilestone[];
  createdAt: string;
  status: 'readyForTechnical';
}

/* ---------- Phase 1 department records ---------- */

type CampaignStatus = 'active' | 'paused' | 'completed' | 'planned';

export interface CampaignRecord {
  id: string;
  status: CampaignStatus;
  budget: number;
  spent: number;
  impressions: number;
  clicks: number;
  startDate: string;
  endDate: string;
  /** Where spend, impressions and clicks came from: typed in by Marketing, or synced from an ads account. */
  metricsSource?: 'manual' | 'meta' | 'google';
  /** When the metrics were last synced from an ads account. */
  metricsSyncedAt?: string;
  /** Brought in from the old system by the table's import. */
  migrated?: boolean;
}

export type ContentStatus = 'idea' | 'inDesign' | 'scheduled' | 'published';

export interface ContentPost {
  id: string;
  code: string;
  title: L;
  platform: string;
  campaignId: string;
  ownerId: string;
  status: ContentStatus;
  publishAt: string;
}

export type DesignStatus = 'open' | 'inProgress' | 'review' | 'delivered';

export interface DesignRequest {
  id: string;
  code: string;
  title: L;
  kind: L;
  requesterId: string;
  designerId: string;
  campaignId: string;
  priority: TicketPriority;
  status: DesignStatus;
  dueDate: string;
}

export interface SeoKeyword {
  id: string;
  keyword: L;
  page: string;
  position: number;
  previous: number;
  volume: number;
  clicks: number;
}

type PartnerType = 'contractor' | 'consultant';

export interface Partner {
  id: string;
  code: string;
  name: L;
  type: PartnerType;
  contact: L;
  phone: string;
  cityId: string;
  specialty: SystemId[];
  rating: number;
  activeProjects: number;
  status: 'active' | 'inactive';
  ownerId: string;
  /** Brought in from the old system by the table's import. */
  migrated?: boolean;
}

export type FollowUpChannel = 'call' | 'visit' | 'email';
type FollowUpStatus = 'pending' | 'done' | 'overdue';

export interface FollowUp {
  id: string;
  code: string;
  clientId: string;
  dealId: string;
  ownerId: string;
  channel: FollowUpChannel;
  subject: L;
  dueDate: string;
  status: FollowUpStatus;
  /** A Sales follow-up (default) or a Pre-Sales task raised by a site survey. */
  kind?: 'followUp' | 'surveyVisit' | 'boqPrep';
  /** For survey tasks: the survey, its location and the photos / files captured on site. */
  surveyId?: string;
  surveyCode?: string;
  cityId?: string;
  attachmentIds?: string[];
  /** What came of the contact, entered when the follow-up is closed. */
  outcome?: string;
  /** Optional note added when closing, such as the next step. */
  outcomeNote?: string;
  /** When it was marked done and by whom: kept even after the client moves to another engineer. */
  closedAt?: string;
  closedBy?: string;
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

export type SubmittalKind = 'systemDesign' | 'shopDrawing' | 'submittal' | 'materialSpec';

export interface Submittal {
  id: string;
  code: string;
  title: L;
  kind: SubmittalKind;
  clientId: string;
  ownerId: string;
  engineerId: string;
  system: SystemId;
  revision: number;
  status: QuotationStatus;
  consultantId: string;
  date: string;
  /** Drawings and documents uploaded for the submittal (PDF, images, DWG / DXF), newest last. */
  files?: SurveyAttachment[];
  /** Every step taken on it, oldest first: who, when, on which revision, with which files, and why. */
  decisions?: SubmittalDecision[];
}

export interface SubmittalDecision {
  revision: number;
  action: 'submitted' | 'approved' | 'rejected' | 'revised';
  by: string;
  at: string;
  reason?: string;
  /** The files of the revision the step was taken on (ids in `files`). */
  fileIds: string[];
}

export interface CalendarEntry {
  id: string;
  date: string;
  /** Optional end for timed entries. The time grid defaults to one hour when omitted. */
  end?: string;
  /** Date-only entries are all-day automatically; this can override that inference. */
  allDay?: boolean;
  title: L;
  code?: string;
  kind: 'survey' | 'followUp' | 'contract' | 'content' | 'visit' | 'event';
  dept: DeptId;
  clientId?: string;
  ownerId?: string;
  to: string;
  /** Search of `to` that opens the record itself, such as `{ visit: id }` on the preventive visits page. */
  search?: Record<string, string>;
}

export const calendarEventTypes = ['meeting', 'clientMeeting', 'siteMeeting', 'training', 'reminder', 'other'] as const;
export type CalendarEventType = (typeof calendarEventTypes)[number];

/**
 * A staff event entered on the calendar (meetings, site meetings, reminders). Seen by its creator, its attendees,
 * CEO and GM; changed or deleted only by its creator, CEO or GM.
 */
export interface CalendarEvent {
  id: string;
  code: string;
  title: string;
  type: CalendarEventType;
  /** yyyy-mm-dd */
  date: string;
  /** HH:mm; both empty for an all-day event. */
  start?: string;
  end?: string;
  location?: string;
  attendeeIds: string[];
  notes?: string;
  createdBy: string;
  createdAt: string;
}

/** A campaign with the leads, clients, quotations and revenue it brought in. */
export interface CampaignRow extends Campaign, CampaignRecord {
  leads: number;
  clients: number;
  quotes: number;
  won: number;
  revenue: number;
  /** MKT-03: verified receipts on its deals, and why the lost ones were lost (reason → count). */
  collected: number;
  lost: Record<string, number>;
  currency: Currency;
}
