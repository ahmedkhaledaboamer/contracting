import type { SystemId } from '../../types/domain';
import type {
  DailyReport,
  DailyReportContent,
  Equipment,
  EquipmentCosts,
  EquipmentDetails,
  EquipmentLog,
  EquipmentMovement,
  HseIncident,
  IncidentDetails,
  InspectionKind,
  InspectionRequest,
  InspectionStatus,
  Ncr,
  NcrDetails,
  PermitToWork,
  PermitType,
  SiteProject,
  ToolboxTalk
} from '../../types/site';
import {
  equipmentCategories,
  equipmentOwnerships,
  inspectionKinds,
  ncrSources,
  permitTypes,
  severities
} from '../../types/site';
import { systems } from '../../config/systems';
import {
  dailyReports,
  equipment,
  equipmentLogs,
  hseIncidents,
  inspections,
  ncrs,
  permits,
  toolboxTalks
} from '../../data/site';
import { projects } from '../../data/projects';
import { suppliers } from '../../data/suppliers';
import { employeeById } from '../../data/employees';
import { nextCode } from '../../data/settings';
import { NO_ROLE, roleOfUser, seesCost } from '../../lib/permissions';
import { round2 } from '../../utils/money';
import { businessDay } from '../../utils/periods';
import { must, nextSerial } from '../engineUtils';
import { contentProblem, isEditable, reviewProblem, submitProblem } from './dailyReportRules';
import {
  chargedDays,
  costByProject,
  isGone,
  logProblem,
  planMove,
  projectOn,
  usageCost,
  type LogInput,
  type MoveInput
} from './equipmentRules';
import {
  closeProblem,
  incidentProblem,
  MAX_HSE_TEXT,
  permitDecisionProblem,
  permitWindowProblem,
  statusAfterUpdate
} from './hseRules';
import {
  decisionProblem,
  MAX_QA_TEXT,
  ncrCloseProblem,
  ncrStatusAfterUpdate,
  reinspectionProblem
} from './inspectionRules';
import { isDay } from './siteDates';

/**
 * Site Operations, in memory: the equipment register and its movements and usage logs, daily site reports, HSE and
 * inspections. Rules are thrown as translation keys (the mock answers 409 and the screen shows the text). Who may
 * call each operation is src/lib/accessPolicy.ts (`site`); the rules about which record live here.
 */

const now = () => new Date().toISOString();
/** Today in Dubai: site days are calendar days of the business. */
const today = () => businessDay(Date.now());
/** Rates and costs are for the roles that see cost (lib/permissions.ts); the site team sees hours and fuel. */
const seesMoney = (actorId: string) => seesCost(roleOfUser(actorId) ?? NO_ROLE);
const trimmed = (value: string | undefined) => value?.trim() || undefined;

/* ---------- projects ---------- */

/** Every project with its code and name, for the site screens' pickers: no money, so every site reader may see it. */
export const listSiteProjects = (): SiteProject[] =>
  projects.map((p) => ({ id: p.id, code: p.code, title: p.title, status: p.status, open: p.status !== 'completed' }));

/** A project that still takes site records: it exists and is not completed. */
function openProject(id: string | undefined) {
  const project = projects.find((p) => p.id === id);
  if (!project) throw new Error('siteOps.err.project');
  if (project.status === 'completed') throw new Error('siteOps.err.projectClosed');
  return project;
}

function checkEmployee(id: string | undefined) {
  if (id && !employeeById[id]) throw new Error('siteOps.err.employee');
}

/* ---------- equipment and plant ---------- */

export interface EquipmentInput extends EquipmentDetails {
  /** New plant can go straight to a project (rented plant is usually delivered to site). */
  projectId?: string;
}

const piece = (id: string) =>
  must(
    equipment.find((e) => e.id === id),
    'Equipment'
  );

/** Plant still held: off-hired and retired plant is history, read-only. */
function held(id: string) {
  const e = piece(id);
  if (isGone(e.status)) throw new Error('siteOps.equipment.err.gone');
  return e;
}

/** The register's details, checked and tidied. The hour meter never runs back; ownership is fixed once registered. */
function checkedDetails(input: EquipmentDetails, before?: Equipment): EquipmentDetails {
  const en = input.name?.en?.trim() ?? '';
  if (en.length < 2) throw new Error('siteOps.equipment.err.name');
  if (!equipmentCategories.includes(input.category) || !equipmentOwnerships.includes(input.ownership))
    throw new Error('validation.invalid');
  if (before && before.ownership !== input.ownership) throw new Error('siteOps.equipment.err.ownership');
  const plate = input.plateOrSerial?.trim() ?? '';
  if (!input.make?.trim() || plate.length < 2) throw new Error('siteOps.equipment.err.identity');
  const twin = equipment.find(
    (e) => e.id !== before?.id && !isGone(e.status) && e.plateOrSerial.toLowerCase() === plate.toLowerCase()
  );
  if (twin) throw new Error('siteOps.equipment.err.duplicatePlate');
  const rented = input.ownership === 'rented';
  if (rented && !suppliers.some((s) => s.id === input.supplierId)) throw new Error('siteOps.equipment.err.supplier');
  // Hire always costs something; owned plant may carry no internal charge.
  if (!(input.dailyRate >= 0 && input.dailyRate <= 1_000_000) || (rented && !(input.dailyRate > 0)))
    throw new Error('siteOps.equipment.err.rate');
  checkEmployee(input.operatorId);
  const dates = [input.nextServiceDate, input.insuranceExpiry, input.registrationExpiry];
  if (dates.some((d) => d && !isDay(d))) throw new Error('siteOps.err.date');
  if (!(input.hourMeter >= 0 && input.hourMeter < 10_000_000)) throw new Error('validation.invalid');
  if (before && input.hourMeter < before.hourMeter) throw new Error('siteOps.equipment.err.hourMeter');
  return {
    name: { en, ar: input.name.ar?.trim() || en },
    category: input.category,
    make: input.make.trim(),
    model: input.model?.trim() ?? '',
    plateOrSerial: plate,
    ownership: input.ownership,
    supplierId: rented ? input.supplierId : undefined,
    dailyRate: round2(input.dailyRate),
    operatorId: trimmed(input.operatorId),
    nextServiceDate: trimmed(input.nextServiceDate),
    insuranceExpiry: trimmed(input.insuranceExpiry),
    registrationExpiry: trimmed(input.registrationExpiry),
    hourMeter: round2(input.hourMeter)
  };
}

/** The register as a reader sees it: the hire company's name added, the rate left out for roles without cost. */
function equipmentView(e: Equipment, actorId: string): Equipment {
  const supplier = e.supplierId ? suppliers.find((s) => s.id === e.supplierId) : undefined;
  return {
    ...e,
    dailyRate: seesMoney(actorId) ? e.dailyRate : 0,
    movements: [...e.movements],
    ...(supplier ? { supplierName: supplier.name } : {})
  };
}

export const listEquipment = (actorId: string): Equipment[] => equipment.map((e) => equipmentView(e, actorId));

function applyMove(e: Equipment, input: MoveInput, actorId: string): void {
  if (input.kind === 'allocate') openProject(input.projectId);
  const next = planMove(e, input, today());
  const movement: EquipmentMovement = {
    id: `eqm-${nextSerial()}`,
    kind: input.kind,
    date: input.date,
    ...(input.kind === 'allocate' ? { projectId: input.projectId } : {}),
    ...(e.projectId ? { fromProjectId: e.projectId } : {}),
    ...(trimmed(input.note) ? { note: trimmed(input.note) } : {}),
    by: actorId,
    at: now()
  };
  e.movements.unshift(movement);
  e.status = next.status;
  e.projectId = next.projectId;
}

/** Registers plant in the yard, or straight on a project from today. */
export function createEquipment(input: EquipmentInput, actorId: string): Equipment {
  const e: Equipment = {
    ...checkedDetails(input),
    id: `eqp-${nextSerial()}`,
    code: '',
    status: 'available',
    movements: [],
    createdBy: actorId,
    createdAt: now()
  };
  if (input.projectId) applyMove(e, { kind: 'allocate', projectId: input.projectId, date: today() }, actorId);
  // The code is issued once every check passed, so a refused registration leaves no gap in the numbering.
  e.code = nextCode('equipment');
  equipment.unshift(e);
  return equipmentView(e, actorId);
}

export function updateEquipment(id: string, input: EquipmentDetails, actorId: string): Equipment {
  const e = held(id);
  Object.assign(e, checkedDetails(input, e));
  return equipmentView(e, actorId);
}

/** Allocates plant to a project (or moves it to another one), returns it to the yard, sends it to maintenance, off-hires or retires it; every move stays in its history. */
export function moveEquipment(id: string, input: MoveInput, actorId: string): Equipment {
  const e = held(id);
  applyMove(e, input, actorId);
  return equipmentView(e, actorId);
}

/* ---------- usage logs ---------- */

/** The usage logs, newest first; the rate and cost only for the roles that see cost. */
export const listEquipmentLogs = (actorId: string): EquipmentLog[] =>
  seesMoney(actorId) ? [...equipmentLogs] : equipmentLogs.map((l) => ({ ...l, rate: 0, cost: 0 }));

/**
 * Records a day's use of plant on the project it is on now. The cost is fixed from today's rate (hours worked ÷ 8,
 * at least half a day once it worked) and the hours worked are added to the hour meter.
 */
export function addEquipmentLog(input: LogInput, actorId: string): EquipmentLog {
  const e = piece(input.equipmentId);
  const hoursWorked = round2(Number(input.hoursWorked));
  const idleHours = round2(Number(input.idleHours) || 0);
  const fuelLitres = round2(Number(input.fuelLitres) || 0);
  const checked = { ...input, hoursWorked, idleHours, fuelLitres };
  const problem = logProblem(e, checked, equipmentLogs, today());
  if (problem) throw new Error(problem);
  const operatorId = trimmed(input.operatorId) ?? e.operatorId;
  checkEmployee(operatorId);
  const log: EquipmentLog = {
    id: `eql-${nextSerial()}`,
    code: nextCode('equipmentLog'),
    equipmentId: e.id,
    projectId: input.projectId,
    date: input.date,
    hoursWorked,
    idleHours,
    fuelLitres,
    ...(operatorId ? { operatorId } : {}),
    ...(trimmed(input.note) ? { note: trimmed(input.note) } : {}),
    rate: e.dailyRate,
    days: chargedDays(hoursWorked),
    cost: usageCost(e.dailyRate, hoursWorked),
    by: actorId,
    at: now()
  };
  equipmentLogs.unshift(log);
  e.hourMeter = round2(e.hourMeter + hoursWorked);
  return seesMoney(actorId) ? log : { ...log, rate: 0, cost: 0 };
}

/** Logged plant cost and hours per project and per piece of plant (the cost roles only: accessPolicy.ts). */
export const equipmentCosts = (): EquipmentCosts => costByProject(equipmentLogs);

/* ---------- daily site reports ---------- */

/** The trades a report's lines may name (src/config/systems.ts). */
const TRADES = systems.map((s) => s.id);
/** A number from the form; blank counts as `blank` (a required figure stays NaN and is refused). */
const num = (value: unknown, blank = 0) =>
  value === undefined || value === null || value === '' ? blank : Number(value);

export interface DailyReportInput extends DailyReportContent {
  projectId: string;
  date: string;
  /** Submit for approval as soon as it is saved. */
  submit?: boolean;
}

export interface DailyReportUpdate extends DailyReportContent {
  submit?: boolean;
}

export interface ReviewInput {
  approve: boolean;
  /** Why it goes back: required to return a report. */
  reason?: string;
}

const dailyReport = (id: string) =>
  must(
    dailyReports.find((r) => r.id === id),
    'Daily report'
  );

const reportView = (r: DailyReport): DailyReport => ({ ...r, history: [...r.history] });

/** Every report, the newest day first. */
export const listDailyReports = (): DailyReport[] =>
  [...dailyReports].sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code)).map(reportView);

/**
 * A report's content checked and tidied (dailyReportRules.contentProblem). Plant from the register must have been on
 * the report's project that day: plant in the yard, the workshop or on another site did not work there.
 */
function checkedContent(input: DailyReportContent, projectId: string, date: string): DailyReportContent {
  const stoppageHours = round2(num(input.stoppageHours));
  const content: DailyReportContent = {
    weather: input.weather,
    temperature: num(input.temperature, NaN),
    workingHours: round2(num(input.workingHours, NaN)),
    stoppageHours,
    stoppageReason: stoppageHours > 0 ? trimmed(input.stoppageReason) : undefined,
    manpower: (input.manpower ?? []).map((l) => ({
      trade: l.trade,
      own: num(l.own),
      subcontractor: num(l.subcontractor),
      subcontractorName: num(l.subcontractor) > 0 ? trimmed(l.subcontractorName) : undefined
    })),
    equipment: (input.equipment ?? []).map((l) =>
      l.equipmentId
        ? { equipmentId: l.equipmentId, hours: round2(num(l.hours, NaN)) }
        : { name: trimmed(l.name), hours: round2(num(l.hours, NaN)) }
    ),
    activities: (input.activities ?? []).map((a) => ({
      trade: a.trade,
      location: a.location?.trim() ?? '',
      description: a.description?.trim() ?? ''
    })),
    materialsReceived: trimmed(input.materialsReceived),
    visitors: trimmed(input.visitors),
    issues: trimmed(input.issues),
    hseNotes: trimmed(input.hseNotes),
    photos: [...(input.photos ?? [])]
  };
  const problem = contentProblem(content, TRADES);
  if (problem) throw new Error(problem);
  const elsewhere = content.equipment.some((l) => {
    if (!l.equipmentId) return false;
    const e = equipment.find((x) => x.id === l.equipmentId);
    return !e || projectOn(e, date) !== projectId;
  });
  if (elsewhere) throw new Error('siteOps.daily.err.equipmentNotOnProject');
  return content;
}

function checkSubmittable(content: DailyReportContent) {
  const problem = submitProblem(content);
  if (problem) throw new Error(problem);
}

/** A report its author may still write: a draft, or one returned to them. */
function writable(id: string, actorId: string) {
  const r = dailyReport(id);
  if (!isEditable(r.status)) throw new Error('siteOps.daily.err.notEditable');
  if (r.authorId !== actorId) throw new Error('siteOps.daily.err.authorOnly');
  return r;
}

/** Sent for approval; the reason it was last returned stays in its history. */
function markSubmitted(r: DailyReport, actorId: string) {
  const at = now();
  r.status = 'submitted';
  r.submittedAt = at;
  r.returnReason = undefined;
  r.history.push({ status: 'submitted', by: actorId, at });
}

/** Starts the report of a project for a day (one per project and day), kept as a draft or submitted at once. */
export function createDailyReport(input: DailyReportInput, actorId: string): DailyReport {
  openProject(input.projectId);
  if (!isDay(input.date)) throw new Error('siteOps.err.date');
  if (input.date > today()) throw new Error('siteOps.err.futureDate');
  if (dailyReports.some((r) => r.projectId === input.projectId && r.date === input.date))
    throw new Error('siteOps.daily.err.duplicate');
  const content = checkedContent(input, input.projectId, input.date);
  if (input.submit) checkSubmittable(content);
  const at = now();
  const report: DailyReport = {
    ...content,
    id: `dsr-${nextSerial()}`,
    code: nextCode('dailyReport'),
    projectId: input.projectId,
    date: input.date,
    status: 'draft',
    authorId: actorId,
    createdAt: at,
    history: [{ status: 'draft', by: actorId, at }]
  };
  if (input.submit) markSubmitted(report, actorId);
  dailyReports.unshift(report);
  return reportView(report);
}

/** The author rewrites a draft or a returned report (the project and the day stay), and may submit it with the change. */
export function updateDailyReport(id: string, input: DailyReportUpdate, actorId: string): DailyReport {
  const r = writable(id, actorId);
  const content = checkedContent(input, r.projectId, r.date);
  if (input.submit) checkSubmittable(content);
  Object.assign(r, content);
  if (input.submit) markSubmitted(r, actorId);
  return reportView(r);
}

export function submitDailyReport(id: string, actorId: string): DailyReport {
  const r = writable(id, actorId);
  checkSubmittable(r);
  markSubmitted(r, actorId);
  return reportView(r);
}

/** Approves a submitted report, or returns it to its author with the reason; never the reviewer's own report. */
export function reviewDailyReport(id: string, input: ReviewInput, actorId: string): DailyReport {
  const r = dailyReport(id);
  const approve = input.approve === true;
  const reason = trimmed(input.reason);
  const problem = reviewProblem(r, actorId, approve, reason);
  if (problem) throw new Error(problem);
  const at = now();
  r.status = approve ? 'approved' : 'returned';
  r.reviewedBy = actorId;
  r.reviewedAt = at;
  if (!approve) r.returnReason = reason;
  r.history.push({ status: r.status, by: actorId, at, ...(approve ? {} : { note: reason }) });
  return reportView(r);
}

/* ---------- HSE: incidents, toolbox talks, permits to work ---------- */

export interface IncidentInput extends IncidentDetails {
  projectId: string;
}

export interface PermitInput {
  projectId: string;
  type: PermitType;
  description: string;
  validFrom: string;
  validTo: string;
}

export interface ToolboxTalkInput {
  projectId: string;
  date: string;
  topic: string;
  conductedBy: string;
  attendees: number;
  durationMinutes: number;
  notes?: string;
}

const incident = (id: string) =>
  must(
    hseIncidents.find((i) => i.id === id),
    'Incident'
  );
const permit = (id: string) =>
  must(
    permits.find((p) => p.id === id),
    'Permit'
  );
const tooLong = (text: string | undefined) => (text?.length ?? 0) > MAX_HSE_TEXT;

/** The incident report checked and tidied (hseRules.incidentProblem): whole numbers, trimmed text. */
function checkedIncident(input: IncidentDetails): IncidentDetails {
  const details: IncidentDetails = {
    occurredAt: input.occurredAt,
    kind: input.kind,
    severity: input.severity,
    location: input.location?.trim() ?? '',
    description: input.description?.trim() ?? '',
    personsInjured: num(input.personsInjured),
    lostDays: num(input.lostDays),
    immediateAction: trimmed(input.immediateAction),
    rootCause: trimmed(input.rootCause),
    correctiveAction: trimmed(input.correctiveAction)
  };
  const problem = incidentProblem(details, Date.now());
  if (problem) throw new Error(problem);
  return details;
}

const incidentView = (i: HseIncident): HseIncident => ({ ...i, history: [...i.history] });

/** Every incident, the latest first. */
export const listIncidents = (): HseIncident[] =>
  [...hseIncidents].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).map(incidentView);

/** Reports an incident on a site (near misses too: they are the cheapest lesson). */
export function reportIncident(input: IncidentInput, actorId: string): HseIncident {
  openProject(input.projectId);
  const details = checkedIncident(input);
  const at = now();
  const status = statusAfterUpdate('open', details);
  const record: HseIncident = {
    ...details,
    id: `inc-${nextSerial()}`,
    code: nextCode('hseIncident'),
    projectId: input.projectId,
    status,
    reportedBy: actorId,
    reportedAt: at,
    history: [{ status: 'open', by: actorId, at }, ...(status === 'investigating' ? [{ status, by: actorId, at }] : [])]
  };
  hseIncidents.unshift(record);
  return incidentView(record);
}

/** Corrects the report and records the investigation (root cause, corrective action) until the incident is closed. */
export function updateIncident(id: string, input: IncidentDetails, actorId: string): HseIncident {
  const record = incident(id);
  if (record.status === 'closed') throw new Error('siteOps.hse.err.closed');
  const details = checkedIncident(input);
  const status = statusAfterUpdate(record.status, details);
  Object.assign(record, details);
  if (status !== record.status) {
    record.status = status;
    record.history.push({ status, by: actorId, at: now() });
  }
  return incidentView(record);
}

/** The project or technical manager closes an incident once its corrective action is written down. */
export function closeIncident(id: string, actorId: string): HseIncident {
  const record = incident(id);
  const problem = closeProblem(record);
  if (problem) throw new Error(problem);
  const at = now();
  record.status = 'closed';
  record.closedBy = actorId;
  record.closedAt = at;
  record.history.push({ status: 'closed', by: actorId, at });
  return incidentView(record);
}

/** Every toolbox talk, the latest first. */
export const listToolboxTalks = (): ToolboxTalk[] =>
  [...toolboxTalks].sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code));

/** Records a toolbox talk given on a site: when, on what, by whom, to how many and for how long. */
export function recordToolboxTalk(input: ToolboxTalkInput, actorId: string): ToolboxTalk {
  openProject(input.projectId);
  if (!isDay(input.date)) throw new Error('siteOps.err.date');
  if (input.date > today()) throw new Error('siteOps.err.futureDate');
  const topic = input.topic?.trim() ?? '';
  if (topic.length < 3 || topic.length > 200) throw new Error('siteOps.hse.err.topic');
  if (!employeeById[input.conductedBy]) throw new Error('siteOps.err.employee');
  const attendees = num(input.attendees);
  const durationMinutes = num(input.durationMinutes);
  if (!Number.isInteger(attendees) || attendees < 1 || attendees > 1000) throw new Error('siteOps.hse.err.attendees');
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 240)
    throw new Error('siteOps.hse.err.duration');
  if (tooLong(input.notes)) throw new Error('siteOps.hse.err.tooLong');
  const talk: ToolboxTalk = {
    id: `tbt-${nextSerial()}`,
    code: nextCode('toolboxTalk'),
    projectId: input.projectId,
    date: input.date,
    topic,
    conductedBy: input.conductedBy,
    attendees,
    durationMinutes,
    notes: trimmed(input.notes),
    createdBy: actorId,
    createdAt: now()
  };
  toolboxTalks.unshift(talk);
  return { ...talk };
}

/** Every permit to work, the latest window first; what each shows now is worked out on screen (hseRules.permitState). */
export const listPermits = (): PermitToWork[] =>
  [...permits].sort((a, b) => b.validFrom.localeCompare(a.validFrom) || b.code.localeCompare(a.code));

/** Asks for a permit to work: the type of work, what and where, and a window of at most seven days still ahead. */
export function requestPermit(input: PermitInput, actorId: string): PermitToWork {
  openProject(input.projectId);
  if (!permitTypes.includes(input.type)) throw new Error('validation.invalid');
  const description = input.description?.trim() ?? '';
  if (description.length < 5) throw new Error('siteOps.hse.err.description');
  if (tooLong(description)) throw new Error('siteOps.hse.err.tooLong');
  const problem = permitWindowProblem(input.validFrom, input.validTo, Date.now());
  if (problem) throw new Error(problem);
  const record: PermitToWork = {
    id: `ptw-${nextSerial()}`,
    code: nextCode('permitToWork'),
    projectId: input.projectId,
    type: input.type,
    description,
    validFrom: new Date(input.validFrom).toISOString(),
    validTo: new Date(input.validTo).toISOString(),
    status: 'requested',
    requestedBy: actorId,
    requestedAt: now()
  };
  permits.unshift(record);
  return { ...record };
}

/** Approves a permit, or rejects it with the reason: never the requester's own, never once its window has ended. */
export function decidePermit(id: string, input: ReviewInput, actorId: string): PermitToWork {
  const record = permit(id);
  const approve = input.approve === true;
  const reason = trimmed(input.reason);
  const problem = permitDecisionProblem(record, actorId, approve, Date.now(), reason);
  if (problem) throw new Error(problem);
  record.status = approve ? 'approved' : 'rejected';
  record.decidedBy = actorId;
  record.decidedAt = now();
  if (!approve) record.rejectionReason = reason;
  return { ...record };
}

/** Closes an approved permit once the work is done and the area is safe, in its window or after it expired. */
export function closePermit(id: string, input: { note?: string }, actorId: string): PermitToWork {
  const record = permit(id);
  if (record.status !== 'approved') throw new Error('siteOps.hse.err.notApproved');
  if (tooLong(input.note)) throw new Error('siteOps.hse.err.tooLong');
  record.status = 'closed';
  record.closedBy = actorId;
  record.closedAt = now();
  record.closingNote = trimmed(input.note);
  return { ...record };
}

/* ---------- inspection requests and NCRs ---------- */

export interface InspectionInput {
  projectId: string;
  kind: InspectionKind;
  trade: SystemId;
  location: string;
  description: string;
  requestedFor: string;
  consultantRef?: string;
  /** The rejected request this one asks to inspect again. */
  reinspectionOf?: string;
}

export interface InspectionDecision {
  status: InspectionStatus;
  comments?: string;
}

export interface NcrInput extends NcrDetails {
  projectId: string;
}

const inspectionRequest = (id: string) =>
  must(
    inspections.find((r) => r.id === id),
    'Inspection request'
  );
const ncr = (id: string) =>
  must(
    ncrs.find((n) => n.id === id),
    'NCR'
  );
const qaTooLong = (...texts: (string | undefined)[]) => texts.some((text) => (text?.length ?? 0) > MAX_QA_TEXT);

/** Every inspection request, the latest inspection day first. */
export const listInspections = (): InspectionRequest[] =>
  [...inspections].sort((a, b) => b.requestedFor.localeCompare(a.requestedFor) || b.code.localeCompare(a.code));

/**
 * Asks the consultant to inspect work or material on a site, on a given day. A re-inspection follows a rejected
 * request of the same project, once.
 */
export function createInspection(input: InspectionInput, actorId: string): InspectionRequest {
  openProject(input.projectId);
  if (!inspectionKinds.includes(input.kind) || !TRADES.includes(input.trade)) throw new Error('validation.invalid');
  const location = input.location?.trim() ?? '';
  const description = input.description?.trim() ?? '';
  if (location.length < 2) throw new Error('siteOps.inspections.err.location');
  if (description.length < 5) throw new Error('siteOps.inspections.err.description');
  if (qaTooLong(location, description, input.consultantRef)) throw new Error('siteOps.inspections.err.tooLong');
  if (!isDay(input.requestedFor)) throw new Error('siteOps.err.date');
  if (input.reinspectionOf) {
    const original = inspections.find((r) => r.id === input.reinspectionOf);
    const problem = reinspectionProblem(original, input.projectId, inspections);
    if (problem) throw new Error(problem);
  }
  const record: InspectionRequest = {
    id: `ir-${nextSerial()}`,
    code: nextCode('inspectionRequest'),
    projectId: input.projectId,
    kind: input.kind,
    trade: input.trade,
    location,
    description,
    requestedFor: input.requestedFor,
    consultantRef: trimmed(input.consultantRef),
    status: 'pending',
    reinspectionOf: input.reinspectionOf || undefined,
    requestedBy: actorId,
    requestedAt: now()
  };
  inspections.unshift(record);
  return { ...record };
}

/** Records the consultant's decision on a pending request: approved, approved with comments, or rejected. */
export function decideInspection(id: string, input: InspectionDecision, actorId: string): InspectionRequest {
  const record = inspectionRequest(id);
  const comments = trimmed(input.comments);
  const problem = decisionProblem(record, input.status, comments);
  if (problem) throw new Error(problem);
  record.status = input.status;
  record.comments = comments;
  record.decidedBy = actorId;
  record.decidedAt = now();
  return { ...record };
}

/** Withdraws a pending request (the work or the delivery is not ready), with the reason. */
export function cancelInspection(id: string, input: { reason?: string }, actorId: string): InspectionRequest {
  const record = inspectionRequest(id);
  if (record.status !== 'pending') throw new Error('siteOps.inspections.err.notPending');
  const reason = trimmed(input.reason);
  if ((reason?.length ?? 0) < 3) throw new Error('siteOps.err.reason');
  if (qaTooLong(reason)) throw new Error('siteOps.inspections.err.tooLong');
  record.status = 'cancelled';
  record.comments = reason;
  record.decidedBy = actorId;
  record.decidedAt = now();
  return { ...record };
}

/** The NCR's details checked and tidied. */
function checkedNcr(input: NcrDetails, projectId: string): NcrDetails {
  if (!ncrSources.includes(input.raisedBy) || !TRADES.includes(input.trade) || !severities.includes(input.severity))
    throw new Error('validation.invalid');
  const location = input.location?.trim() ?? '';
  const description = input.description?.trim() ?? '';
  if (location.length < 2) throw new Error('siteOps.inspections.err.location');
  if (description.length < 5) throw new Error('siteOps.inspections.err.description');
  if (!isDay(input.dueDate)) throw new Error('siteOps.err.date');
  if (qaTooLong(location, description, input.rootCause, input.correctiveAction))
    throw new Error('siteOps.inspections.err.tooLong');
  const inspectionId = input.inspectionId || undefined;
  if (inspectionId && inspections.find((r) => r.id === inspectionId)?.projectId !== projectId)
    throw new Error('siteOps.inspections.err.linkedInspection');
  return {
    raisedBy: input.raisedBy,
    trade: input.trade,
    location,
    description,
    severity: input.severity,
    dueDate: input.dueDate,
    rootCause: trimmed(input.rootCause),
    correctiveAction: trimmed(input.correctiveAction),
    inspectionId
  };
}

const ncrView = (n: Ncr): Ncr => ({ ...n, history: [...n.history] });

/** Every NCR, the latest first. */
export const listNcrs = (): Ncr[] =>
  [...ncrs].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.code.localeCompare(a.code)).map(ncrView);

/** Raises a non-conformance on a site, due today or later. */
export function createNcr(input: NcrInput, actorId: string): Ncr {
  openProject(input.projectId);
  const details = checkedNcr(input, input.projectId);
  if (details.dueDate < today()) throw new Error('siteOps.inspections.err.dueDate');
  const at = now();
  const status = ncrStatusAfterUpdate('open', details);
  const record: Ncr = {
    ...details,
    id: `ncr-${nextSerial()}`,
    code: nextCode('ncr'),
    projectId: input.projectId,
    status,
    createdBy: actorId,
    createdAt: at,
    history: [{ status: 'open', by: actorId, at }, ...(status !== 'open' ? [{ status, by: actorId, at }] : [])]
  };
  ncrs.unshift(record);
  return ncrView(record);
}

/** Corrects an NCR and records its root cause and corrective action, until it is closed. */
export function updateNcr(id: string, input: NcrDetails, actorId: string): Ncr {
  const record = ncr(id);
  if (record.status === 'closed') throw new Error('siteOps.inspections.err.ncrClosed');
  const details = checkedNcr(input, record.projectId);
  const status = ncrStatusAfterUpdate(record.status, details);
  Object.assign(record, details);
  if (status !== record.status) {
    record.status = status;
    record.history.push({ status, by: actorId, at: now() });
  }
  return ncrView(record);
}

/** Closes an NCR once its corrective action is written down (and done). */
export function closeNcr(id: string, actorId: string): Ncr {
  const record = ncr(id);
  const problem = ncrCloseProblem(record);
  if (problem) throw new Error(problem);
  const at = now();
  record.status = 'closed';
  record.closedBy = actorId;
  record.closedAt = at;
  record.history.push({ status: 'closed', by: actorId, at });
  return ncrView(record);
}
