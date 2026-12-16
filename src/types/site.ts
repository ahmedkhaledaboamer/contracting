import type { L, SystemId } from './domain';

/*
 * Site Operations (src/features/site): equipment and plant, daily site reports, HSE, inspection requests and NCRs.
 * Calendar days are written YYYY-MM-DD; instants (when something was recorded) are ISO timestamps in UTC.
 */

/** A project as the site screens pick and show it: code and name only, no money. */
export interface SiteProject {
  id: string;
  code: string;
  title: L;
  status: string;
  /** Completed projects take no new plant, reports, permits or inspections. */
  open: boolean;
}

/* ---------- Equipment and plant ---------- */

export const equipmentCategories = [
  'excavator',
  'loader',
  'crane',
  'concreteMixer',
  'concretePump',
  'generator',
  'compressor',
  'scaffolding',
  'waterPump',
  'truck',
  'other'
] as const;
export type EquipmentCategory = (typeof equipmentCategories)[number];

export const equipmentOwnerships = ['owned', 'rented'] as const;
export type EquipmentOwnership = (typeof equipmentOwnerships)[number];

/**
 * `available`: in the yard. `onSite`: on a project. `offHired`: rented plant given back to the hire company, and
 * `retired`: owned plant disposed of. Off-hired and retired plant stays in the register as history.
 */
export const equipmentStatuses = ['available', 'onSite', 'maintenance', 'offHired', 'retired'] as const;
export type EquipmentStatus = (typeof equipmentStatuses)[number];

/** Allocate to a project (or move to another one), return to the yard, send to maintenance, off-hire, retire. */
export const equipmentMoveKinds = ['allocate', 'return', 'maintenance', 'offHire', 'retire'] as const;
export type EquipmentMoveKind = (typeof equipmentMoveKinds)[number];

export interface EquipmentMovement {
  id: string;
  kind: EquipmentMoveKind;
  /** The day it moved. */
  date: string;
  /** Allocate: the project it went to. */
  projectId?: string;
  /** The project it left, when it was on one. */
  fromProjectId?: string;
  note?: string;
  by: string;
  at: string;
}

/** What the register edits; where the plant is changes only by a movement. */
export interface EquipmentDetails {
  name: L;
  category: EquipmentCategory;
  make: string;
  model: string;
  /** The plate number of a vehicle, or the serial number of a machine. */
  plateOrSerial: string;
  ownership: EquipmentOwnership;
  /** Rented plant: the hire company, a supplier. */
  supplierId?: string;
  /** AED per day: the hire rate of rented plant, the internal charge rate of owned plant. */
  dailyRate: number;
  /** The usual operator, an employee. */
  operatorId?: string;
  nextServiceDate?: string;
  insuranceExpiry?: string;
  registrationExpiry?: string;
  /** Engine hours; it never runs back. */
  hourMeter: number;
}

export interface Equipment extends EquipmentDetails {
  id: string;
  /** EQP-001 */
  code: string;
  status: EquipmentStatus;
  /** The project it is on; none while it is in the yard, in maintenance or gone. */
  projectId?: string;
  /** Newest first. */
  movements: EquipmentMovement[];
  createdBy: string;
  createdAt: string;
  /** The hire company's name, added when the register is read (not every reader may list suppliers). */
  supplierName?: L;
}

/** One day's use of a piece of plant on a project. */
export interface EquipmentLog {
  id: string;
  /** EQL-001 */
  code: string;
  equipmentId: string;
  projectId: string;
  date: string;
  hoursWorked: number;
  idleHours: number;
  fuelLitres: number;
  operatorId?: string;
  note?: string;
  /** The daily rate when it was logged, so a later change of rate leaves the history as it was. */
  rate: number;
  /** Days of hire charged: hours worked ÷ 8, at least half a day when it worked. */
  days: number;
  /** AED: rate × days. */
  cost: number;
  by: string;
  at: string;
}

/** Logged cost and hours of one piece of plant on a project. */
export interface EquipmentCostLine {
  equipmentId: string;
  logs: number;
  hours: number;
  idleHours: number;
  fuelLitres: number;
  days: number;
  cost: number;
}

/** Logged cost and hours on one project, with the plant behind them. */
export interface EquipmentCostRow extends Omit<EquipmentCostLine, 'equipmentId'> {
  projectId: string;
  equipment: EquipmentCostLine[];
}

export interface EquipmentCosts {
  rows: EquipmentCostRow[];
  totalCost: number;
  totalHours: number;
}

/* ---------- Daily site reports ---------- */

export const weatherKinds = ['sunny', 'hot', 'windy', 'dusty', 'rain', 'fog'] as const;
export type Weather = (typeof weatherKinds)[number];

/** `returned`: sent back to the author with the reason, editable again. */
export const dailyReportStatuses = ['draft', 'submitted', 'approved', 'returned'] as const;
export type DailyReportStatus = (typeof dailyReportStatuses)[number];

/** Workers of one trade on site that day: our own and a subcontractor's. */
export interface ManpowerLine {
  trade: SystemId;
  own: number;
  subcontractor: number;
  subcontractorName?: string;
}

/** Plant on site that day: from the register (on that project), or described in words (a supplier's pump, say). */
export interface ReportEquipmentLine {
  equipmentId?: string;
  name?: string;
  hours: number;
}

export interface ReportActivity {
  trade: SystemId;
  /** Block, floor or zone. */
  location: string;
  description: string;
}

/** What the author writes; the project and the day are fixed once the report exists. */
export interface DailyReportContent {
  weather: Weather;
  /** °C */
  temperature: number;
  workingHours: number;
  stoppageHours: number;
  stoppageReason?: string;
  manpower: ManpowerLine[];
  equipment: ReportEquipmentLine[];
  activities: ReportActivity[];
  materialsReceived?: string;
  /** Visitors and inspections. */
  visitors?: string;
  /** Issues and delays. */
  issues?: string;
  hseNotes?: string;
  /** Images as data URLs. */
  photos: string[];
}

export interface DailyReportEvent {
  status: DailyReportStatus;
  by: string;
  at: string;
  /** The reason a report was returned. */
  note?: string;
}

/** The formal daily report of a site: one per project and day. */
export interface DailyReport extends DailyReportContent {
  id: string;
  /** DSR-001 */
  code: string;
  projectId: string;
  date: string;
  status: DailyReportStatus;
  authorId: string;
  createdAt: string;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Why it was returned, until it is submitted again. */
  returnReason?: string;
  /** Oldest first. */
  history: DailyReportEvent[];
}

/** Man-days on a project in a month, from its reports. */
export interface ManDaysRow {
  projectId: string;
  reports: number;
  manDays: number;
  own: number;
  subcontractor: number;
}

/* ---------- HSE: incidents, toolbox talks, permits to work ---------- */

export const incidentKinds = [
  'nearMiss',
  'firstAid',
  'medicalTreatment',
  'lostTime',
  'propertyDamage',
  'environmental',
  'fire'
] as const;
export type IncidentKind = (typeof incidentKinds)[number];

/** How serious a finding is: HSE incidents and NCRs. */
export const severities = ['low', 'medium', 'high', 'critical'] as const;
export type Severity = (typeof severities)[number];

/** Open → investigating (root cause and corrective action being worked out) → closed. */
export const incidentStatuses = ['open', 'investigating', 'closed'] as const;
export type IncidentStatus = (typeof incidentStatuses)[number];

/** What is reported about an incident; the project stays once reported. */
export interface IncidentDetails {
  /** When it happened: an instant. */
  occurredAt: string;
  kind: IncidentKind;
  severity: Severity;
  /** Block, floor or zone. */
  location: string;
  description: string;
  personsInjured: number;
  /** Working days lost: lost-time injuries only. */
  lostDays: number;
  immediateAction?: string;
  rootCause?: string;
  correctiveAction?: string;
}

export interface IncidentEvent {
  status: IncidentStatus;
  by: string;
  at: string;
}

export interface HseIncident extends IncidentDetails {
  id: string;
  /** INC-001 */
  code: string;
  projectId: string;
  status: IncidentStatus;
  reportedBy: string;
  reportedAt: string;
  closedBy?: string;
  closedAt?: string;
  /** Oldest first. */
  history: IncidentEvent[];
}

/** A short safety briefing on site before work. */
export interface ToolboxTalk {
  id: string;
  /** TBT-001 */
  code: string;
  projectId: string;
  date: string;
  topic: string;
  /** The employee who gave the talk. */
  conductedBy: string;
  attendees: number;
  durationMinutes: number;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export const permitTypes = ['hotWork', 'workAtHeight', 'excavation', 'confinedSpace', 'electrical', 'lifting'] as const;
export type PermitType = (typeof permitTypes)[number];

/** Requested → approved (by someone other than the requester) → closed once the work is done; or rejected. */
export const permitStatuses = ['requested', 'approved', 'rejected', 'closed'] as const;
export type PermitStatus = (typeof permitStatuses)[number];

/** What a permit shows now: an approved permit is `active` in its window and `expired` after it (hseRules.ts). */
export type PermitState = PermitStatus | 'active' | 'expired';

export interface PermitToWork {
  id: string;
  /** PTW-001 */
  code: string;
  projectId: string;
  type: PermitType;
  description: string;
  /** The window the work is allowed in: instants, at most seven days apart. */
  validFrom: string;
  validTo: string;
  status: PermitStatus;
  requestedBy: string;
  requestedAt: string;
  /** Who approved or rejected it, when, and why it was rejected. */
  decidedBy?: string;
  decidedAt?: string;
  rejectionReason?: string;
  closedBy?: string;
  closedAt?: string;
  closingNote?: string;
}

/* ---------- Inspection requests (IR) and non-conformance reports (NCR) ---------- */

/** The consultant inspects work in place, or material delivered to site. */
export const inspectionKinds = ['work', 'material'] as const;
export type InspectionKind = (typeof inspectionKinds)[number];

/** Pending → the consultant's decision (approved, approved with comments, rejected), or cancelled before it. */
export const inspectionStatuses = ['pending', 'approved', 'approvedWithComments', 'rejected', 'cancelled'] as const;
export type InspectionStatus = (typeof inspectionStatuses)[number];

export interface InspectionRequest {
  id: string;
  /** IR-001 */
  code: string;
  projectId: string;
  kind: InspectionKind;
  trade: SystemId;
  /** Block, floor or zone. */
  location: string;
  description: string;
  /** The day the consultant is asked to inspect. */
  requestedFor: string;
  /** The consultant's own reference for the request. */
  consultantRef?: string;
  status: InspectionStatus;
  /** The consultant's comments (required with a rejection or approval with comments), or why it was cancelled. */
  comments?: string;
  /** The rejected request this one asks to inspect again. */
  reinspectionOf?: string;
  requestedBy: string;
  requestedAt: string;
  /** Who recorded the decision or the cancellation, and when. */
  decidedBy?: string;
  decidedAt?: string;
}

/** Who raised the non-conformance. */
export const ncrSources = ['consultant', 'client', 'internal'] as const;
export type NcrSource = (typeof ncrSources)[number];

/** Open → action proposed (a corrective action is written down) → closed. */
export const ncrStatuses = ['open', 'actionProposed', 'closed'] as const;
export type NcrStatus = (typeof ncrStatuses)[number];

/** What is written about an NCR; the project stays once raised. */
export interface NcrDetails {
  raisedBy: NcrSource;
  trade: SystemId;
  location: string;
  description: string;
  severity: Severity;
  /** The day it must be put right by. */
  dueDate: string;
  rootCause?: string;
  correctiveAction?: string;
  /** The inspection request it came from, on the same project. */
  inspectionId?: string;
}

export interface Ncr extends NcrDetails {
  id: string;
  /** NCR-001 */
  code: string;
  projectId: string;
  status: NcrStatus;
  createdBy: string;
  createdAt: string;
  closedBy?: string;
  closedAt?: string;
  /** Oldest first. */
  history: { status: NcrStatus; by: string; at: string }[];
}

/** First-time inspection results of a project (inspectionRules.passRates). */
export interface PassRateRow {
  projectId: string;
  decided: number;
  firstTimeApprovals: number;
  /** Percent, or null before any decision. */
  rate: number | null;
}
