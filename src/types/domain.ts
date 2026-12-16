import type { SequenceId } from './sequences';

export type Lang = 'en' | 'ar';

export interface L {
  en: string;
  ar: string;
}

export type Currency = 'AED';
export type Country = 'AE';
export type BranchId = 'dubai' | 'abuDhabi';

export type DeptId =
  | 'management'
  | 'marketing'
  | 'sales'
  | 'presales'
  | 'technical'
  | 'projects'
  | 'procurement'
  | 'finance'
  | 'hr'
  | 'maintenance';

export type RoleId =
  | 'ceo'
  | 'gm'
  | 'salesManager'
  | 'salesEngineer'
  | 'marketingManager'
  | 'presalesEngineer'
  | 'technicalManager'
  | 'projectManager'
  | 'accountant'
  | 'procurementOfficer'
  | 'hrManager'
  | 'maintenanceEngineer'
  | 'technician'
  | 'technicalEngineer'
  | 'procurementManager'
  | 'storekeeper'
  | 'maintenanceManager'
  | 'customerServiceAgent'
  | 'systemAdmin'
  /** ROL-02: an external accountant or auditor; reads the books of the period of their grant, nothing else. */
  | 'externalAuditor';

export type Action = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

/**
 * The trades (work sections) a contracting job is broken into: on leads, BOQs, progress areas, purchasing and tickets.
 * The id stays `SystemId` in code; on screen it is a "trade" (بند أعمال). Labels and colours: src/config/systems.ts.
 */
export type SystemId =
  | 'earthworks'
  | 'concrete'
  | 'masonry'
  | 'waterproofing'
  | 'finishes'
  | 'joinery'
  | 'electrical'
  | 'plumbing'
  | 'hvac'
  | 'fireSafety'
  | 'external'
  | 'roads';

/** The kind of contracting job; it decides which trades a lead may carry (src/config/projectTypes.ts). */
export type ProjectType = 'construction' | 'fitout' | 'infrastructure';

export type DealStage =
  'new' | 'contacted' | 'meeting' | 'survey' | 'quotePrep' | 'quoteSent' | 'negotiation' | 'won' | 'lost' | 'handover';

export type ClientType = 'individual' | 'company' | 'developer' | 'hotel';
export type ClientStatus = 'vip' | 'active' | 'prospect' | 'inactive';
export type Health = 'onTrack' | 'atRisk' | 'delayed';

export interface City {
  id: string;
  name: L;
  country: Country;
  /** INT-04: the city centre, where a site without its own location is assumed to be. */
  center?: { lat: number; lng: number };
}

export interface Employee {
  id: string;
  /** Employee number shown to people (EMP-014); the id stays internal. */
  code: string;
  name: L;
  title: L;
  /** The base department whose permissions apply (ROL-02: the department `unit` belongs to). */
  dept: DeptId;
  /** ROL-02: the department or sub-department picked from HR › Organisation, when it is not `dept` itself. */
  unit?: string;
  /** ROL-02: the job title picked from HR › Organisation. */
  titleCode?: string;
  email: string;
  phone: string;
  branch: BranchId;
  monthlyTarget?: number;
  achieved?: number;
}

export interface Contact {
  name: L;
  role: L;
  phone: string;
  email: string;
}

export interface Client {
  id: string;
  code: string;
  name: L;
  type: ClientType;
  status: ClientStatus;
  cityId: string;
  country: Country;
  currency: Currency;
  ownerId: string;
  contacts: Contact[];
  systems: SystemId[];
  lifetimeValue: number;
  outstanding: number;
  since: string;
  lastActivity: string;
  campaignId: string;
  vat: number;
  /** Company address (B2B clients). */
  address?: string;
  /** UAE-03: the company's Tax Registration Number (15 digits), the buyer's TRN on its tax and e-invoices. */
  trn?: string;
  /** INT-04: the site on the map (where its projects are installed and its service visits go). */
  location?: { lat: number; lng: number };
  /** ACC-07: what the customer may owe at most (none: no limit). */
  creditLimit?: number;
  /** ACC-07: its invoices fall due this many days after issue (none: Settings › Finance). */
  paymentTermsDays?: number;
  /** ACC-07: put on credit hold by hand. */
  creditHold?: { reason: string; by: string; at: string };
  /** ACC-07: the GM's one-time override of the hold, used up by the next new contract. */
  creditOverride?: { reason: string; by: string; at: string };
}

export interface Deal {
  id: string;
  code: string;
  title: L;
  clientId: string;
  ownerId: string;
  stage: DealStage;
  value: number;
  currency: Currency;
  systems: SystemId[];
  projectType?: ProjectType;
  campaignId: string;
  score: number;
  createdAt: string;
  expectedClose: string;
  daysInStage: number;
  lostReason?: string;
  /** Set when a lost deal was reopened: when, by whom and why. */
  reopened?: { at: string; by: string; reason: string };
  /** Requests to close the deal as Lost, oldest first; the last one may still wait for the Sales Manager. */
  lostRequests?: LostRequest[];
  /** Brought in from an old system by the table's import: history only, left out of the sales figures. */
  migrated?: boolean;
}

/** A request to close a deal as Lost: the engineer asks with the reason, the Sales Manager decides. */
export interface LostRequest {
  reason: string;
  details?: string;
  /** The stage the deal stays in while the request waits. */
  fromStage: DealStage;
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy?: string;
  decidedAt?: string;
  /** The Sales Manager's comment; required when rejecting. */
  comment?: string;
}

export interface Campaign {
  id: string;
  name: L;
  channel: L;
}

export type StepStatus = 'done' | 'active' | 'blocked' | 'pending';

export interface WorkflowStepDef {
  key: string;
  label: L;
  dept: DeptId;
  record: L;
  /** The numbering sequence of the record this step produces. */
  sequence: SequenceId;
  handoff: L;
}

export interface WorkflowStep {
  index: number;
  status: StepStatus;
  ownerId: string;
  date?: string;
  recordCode?: string;
  note?: L;
}

export interface WorkflowCase {
  id: string;
  code: string;
  title: L;
  clientId: string;
  dealId?: string;
  value: number;
  currency: Currency;
  startedAt: string;
  steps: WorkflowStep[];
  health: Health;
}

export type NotificationType = 'approval' | 'overdue' | 'stock' | 'payment' | 'lead' | 'sla' | 'report';

export interface AppNotification {
  id: string;
  type: NotificationType;
  /** Department that should see this notification. */
  dept: DeptId;
  /** Optional person target for computed mock alerts. */
  recipientId?: string;
  title: L;
  body: L;
  time: string;
  read: boolean;
  /** In-app page the notification opens, for example an employee's documents. */
  link?: string;
}

export interface CatalogProduct {
  id: string;
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  unitCost: number;
  /** Technical specification shown to Pre-Sales when choosing the product. */
  spec?: string;
  /** SAL-08: a picture for quotations, as a data URL. */
  image?: string;
  /*
   * PRE-02: the item's other prices, kept apart from the cost (features/presales/catalogPricing.ts). Only roles that
   * see costs receive them; every change is kept in the item's price history.
   */
  referencePrice?: number | null;
  sellingPrice?: number | null;
  /** fixed: sold at the selling price; costPlus: cost plus a margin; custom: priced on each quotation. */
  pricingMode?: CatalogPricingMode | null;
  /** costPlus: the item's margin (%); else the Settings default, else the standard line margin. */
  marginPercent?: number | null;
  /** Per unit: replaces the standard labour / programming share of the material cost on a new BOQ. */
  installCost?: number | null;
  programmingCost?: number | null;
  /** PRE-03: the item code shared with the linked store item (features/items), and that item. */
  sku?: string;
  itemId?: string;
  /** PRE-03: other catalog items approved to replace it. */
  alternatives?: CatalogAlternative[];
}

/** PRE-03: an approved alternative of a catalog item, with who approved it and when. */
export interface CatalogAlternative {
  materialId: string;
  note?: string;
  approvedBy: string;
  approvedAt: string;
}

export type CatalogPricingMode = 'fixed' | 'costPlus' | 'custom';

/** PRE-02: one price change of a catalog item. */
export interface CatalogPriceChange {
  id: string;
  materialId: string;
  field:
    | 'unitCost'
    | 'referencePrice'
    | 'sellingPrice'
    | 'pricingMode'
    | 'marginPercent'
    | 'installCost'
    | 'programmingCost';
  oldValue?: number | string;
  newValue?: number | string;
  /** Dubai date the new price applies from. */
  effectiveDate: string;
  source: 'manual' | 'import';
  note?: string;
  by?: string;
  at: string;
  /** PRE-02: a change dated after today waits as scheduled until that date; it can be cancelled until then. */
  status?: 'applied' | 'scheduled' | 'cancelled';
  appliedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
}

export interface BoqItem {
  id: string;
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  qty: number;
  unitCost: number;
  margin: number;
  /** The catalog material the line was taken from, and its specification at that time. */
  materialId?: string;
  spec?: string;
  /** PRE-03: the item code of its item (worked out when the BOQ is saved). */
  sku?: string;
}
