import type { L, SystemId } from '../../../types/domain';
import type { TicketPriority } from '../../../types/records';
import type {
  Ticket,
  TicketKind,
  VisitReport,
  PreventiveVisit,
  TicketNoteKind,
  TicketNote
} from '../../../types/backoffice';
import { tickets, devices, amcContracts, preventiveVisits } from '../../../data/finance';
import { employees } from '../../../data/employees';
import { nextCode, appSettings, holidayDates } from '../../../data/settings';
import { addBusinessHours } from '../../../utils/businessTime';
import { nextSerial, must } from '../../engineUtils';
import { maintenanceTeam, skills } from '../../../data/team';
import { roleOfUser } from '../../../lib/permissions';
import { applyDeviceWarranty, warrantyStatusOf } from '../../service/warranty';
import { localToday } from '../../service/amcTerms';
import { quoteBlocker, hasVisitReport, reviewed } from '../../service/visitRules';
import { now, projectOf, notify, ticketLink, seeding } from './shared';

/* ---------- service ---------- */

export const log = (t: Ticket, action: L, actorId?: string) =>
  t.history.unshift({ id: `th-${nextSerial()}`, time: now(), actorId, action });

export interface TicketInput {
  kind: TicketKind;
  clientId: string;
  projectId?: string;
  system: SystemId;
  subject: L;
  /** Only the Maintenance Manager sets priority; a ticket opened by anyone else starts at the default. */
  priority?: TicketPriority;
  maintenance?: Ticket['maintenance'];
  /** Serial of an installed device on the client's project. */
  serial?: string;
  /** What the customer reported, in more detail than the subject. */
  description?: L;
}

const DEFAULT_PRIORITY: TicketPriority = 'medium';
export const actorRole = (actorId?: string) => roleOfUser(actorId);
export const ticketOf = (id: string) =>
  must(
    tickets.find((x) => x.id === id),
    'Ticket'
  );

/** Installed devices of a project: the serials a ticket can be raised against. */
export const projectDevices = (projectId: string) => devices.filter((d) => d.projectId === projectId);

/**
 * Opens a ticket. With a device serial the ticket is linked to that device's project and its warranty / AMC cover
 * is recorded. `actorId` is the person opening it: unless it is the Maintenance Manager, priority is the default.
 */
export function createTicket(input: TicketInput, actorId?: string): Ticket {
  const openedAt = now();
  const device = input.serial ? devices.find((d) => d.serial === input.serial) : undefined;
  if (input.serial && !device) throw new Error('svc.rules.unknownDevice');
  const projectId = device?.projectId ?? input.projectId;
  const project = projectOf(projectId);
  if (projectId && project && project.clientId !== input.clientId) throw new Error('svc.rules.deviceClient');
  if (device && project) applyDeviceWarranty(device, project);
  const priority =
    actorId === undefined || actorRole(actorId) === 'maintenanceManager'
      ? (input.priority ?? DEFAULT_PRIORITY)
      : DEFAULT_PRIORITY;
  const ticket: Ticket = {
    ...input,
    projectId,
    priority,
    maintenance: input.maintenance ?? 'corrective',
    id: `tkt-${nextSerial()}`,
    code: nextCode('ticket'),
    status: 'open',
    openedAt,
    slaDue: addBusinessHours(openedAt, appSettings.slaHours[priority], appSettings.businessHours, holidayDates()),
    photos: [],
    history: [],
    warranty: warrantyStatusOf({
      projectId,
      clientId: input.clientId,
      system: input.system,
      device,
      project,
      amcs: amcContracts,
      at: openedAt
    })
  };
  log(ticket, { en: 'Ticket opened', ar: 'تم فتح التذكرة' }, actorId);
  tickets.unshift(ticket);
  // The Maintenance Manager sets the priority and assigns a technician.
  notify(
    'sla',
    'maintenance',
    { en: `New ticket ${ticket.code} to assign`, ar: `بلاغ جديد ${ticket.code} بانتظار التعيين` },
    ticket.subject,
    ticketLink(ticket.id)
  );
  return ticket;
}

export interface CallTicketInput {
  callId: string;
  clientId: string;
  projectId?: string;
  system: SystemId;
  subject: L;
  serial?: string;
  /** The AI suggestion; applied only when the Maintenance Manager approves the call. */
  priority?: TicketPriority;
}

/** An approved AI call review becomes a real ticket, once per call. */
export function createTicketFromCall(input: CallTicketInput, actorId: string): Ticket {
  const existing = tickets.find((x) => x.callId === input.callId);
  if (existing) return existing;
  const { callId, ...rest } = input;
  const ticket = createTicket({ ...rest, kind: 'ticket', maintenance: 'corrective' }, actorId);
  ticket.callId = callId;
  log(ticket, { en: `Opened from call review ${callId}`, ar: `فُتحت من مراجعة المكالمة ${callId}` }, actorId);
  return ticket;
}

/** The Maintenance Manager assigns the technician and sets the priority (the SLA follows the priority). */
export function assignTicket(id: string, techId: string, actorId: string, priority?: TicketPriority): Ticket {
  if (actorRole(actorId) !== 'maintenanceManager') throw new Error('svc.rules.managerOnly');
  const t = ticketOf(id);
  if (t.status === 'resolved' || t.status === 'closed') throw new Error('svc.rules.alreadyResolved');
  if (!maintenanceTeam.some((e) => e.id === techId)) throw new Error('svc.rules.notTechnician');
  if (priority && priority !== t.priority) {
    t.priority = priority;
    t.slaDue = addBusinessHours(t.openedAt, appSettings.slaHours[priority], appSettings.businessHours, holidayDates());
  }
  t.techId = techId;
  t.status = 'assigned';
  t.firstResponseAt = t.firstResponseAt ?? now();
  const name = employees.find((e) => e.id === techId)?.name;
  log(t, { en: `Assigned to ${name?.en}`, ar: `تم التعيين إلى ${name?.ar}` }, actorId);
  return t;
}

/** Best match: certified on the system, then the lightest open workload. */
export function suggestTechnician(system: SystemId): string {
  const load = (id: string) =>
    tickets.filter((t) => t.techId === id && t.status !== 'resolved' && t.status !== 'closed').length;
  const ranked = [...maintenanceTeam].sort(
    (a, b) => Number(skills[b.id]?.includes(system)) - Number(skills[a.id]?.includes(system)) || load(a.id) - load(b.id)
  );
  return ranked[0].id;
}

export function startVisit(id: string, actorId: string): Ticket {
  const t = must(
    tickets.find((x) => x.id === id),
    'Ticket'
  );
  t.status = 'inProgress';
  log(t, { en: 'Visit started on site', ar: 'بدأت الزيارة في الموقع' }, actorId);
  return t;
}

/**
 * The technician finishes the visit. The ticket is only resolved: it stays open for Customer Service, who confirm
 * with the customer before closing it (`confirmTicketClosure`).
 */
export interface CloseTicketInput {
  photos?: string[];
  signature?: string;
  /** The visit report; needed unless one was already added. */
  workDone?: string;
  partsUsed?: string;
  signedBy?: string;
}

export function closeTicket(id: string, actorId: string, input: CloseTicketInput = {}): Ticket {
  const t = ticketOf(id);
  if (t.status === 'resolved' || t.status === 'closed') throw new Error('svc.rules.alreadyResolved');
  if (!t.techId) throw new Error('svc.rules.notAssigned');
  // SRV-01: work nothing covers is done once the customer accepted its price, or the charge was waived.
  const unpaid = seeding ? undefined : quoteBlocker(t);
  if (unpaid) throw new Error(unpaid);
  // SRV-02: no visit ends without its report.
  const workDone = input.workDone?.trim();
  if (!seeding && !workDone && !hasVisitReport(t)) throw new Error('svc.rules.reportRequired');
  if (workDone)
    t.notes = [
      {
        id: `tn-${nextSerial()}`,
        kind: 'visit',
        time: now(),
        authorId: actorId,
        text: workDone,
        workDone,
        partsUsed: input.partsUsed?.trim() || undefined,
        signedBy: input.signedBy?.trim() || undefined
      },
      ...(t.notes ?? [])
    ];
  t.status = 'resolved';
  t.resolvedAt = now();
  t.photos = [...t.photos, ...(input.photos ?? [])];
  t.signature = input.signature;
  log(t, { en: 'Visit finished: awaiting customer confirmation', ar: 'انتهت الزيارة: بانتظار تأكيد العميل' }, actorId);
  notify(
    'sla',
    'maintenance',
    { en: `${t.code} resolved: confirm with the customer`, ar: `تم حل ${t.code}: أكّد مع العميل` },
    t.subject,
    ticketLink(t.id)
  );
  return t;
}

/** Customer Service confirms the fix with the customer and closes the ticket. */
export function confirmTicketClosure(id: string, actorId: string, customerNote: string): Ticket {
  const role = actorRole(actorId);
  if (role !== 'customerServiceAgent' && role !== 'maintenanceManager')
    throw new Error('svc.rules.customerServiceOnly');
  const t = ticketOf(id);
  if (t.status !== 'resolved') throw new Error('svc.rules.notResolved');
  if (!customerNote.trim()) throw new Error('svc.rules.noteRequired');
  t.status = 'closed';
  t.closure = { confirmedBy: actorId, confirmedAt: now(), customerNote: customerNote.trim() };
  log(t, { en: 'Closed after the customer confirmed', ar: 'أُغلقت بعد تأكيد العميل' }, actorId);
  return t;
}

/** Satisfaction is asked once the ticket is closed. */
export function rateTicket(id: string, csat: number): Ticket {
  const t = ticketOf(id);
  if (t.status !== 'closed' || t.cancellation) throw new Error('svc.rules.rateAfterClosure');
  t.csat = csat;
  log(t, { en: `Client rated ${csat}/5`, ar: `قيّم العميل ${csat}/5` });
  return t;
}

const visitOf = (id: string) =>
  must(
    preventiveVisits.find((v) => v.id === id),
    'Visit'
  );

export type VisitReportInput = Omit<VisitReport, 'review'>;

/**
 * Recorded once the visit took place, with its report: the work, the materials used (they move no stock), the times,
 * photos and the customer's signature. A returned report is sent again the same way.
 */
export function completeVisit(id: string, input: VisitReportInput, actorId: string): PreventiveVisit {
  const visit = visitOf(id);
  if (visit.status === 'done' && visit.report?.review.status !== 'returned') throw new Error('svc.rules.visitDone');
  if (visit.date.slice(0, 10) > localToday()) throw new Error('svc.rules.visitFuture');
  if (!input.workDone?.trim()) throw new Error('svc.rules.workDoneRequired');
  if (!(input.leftAt > input.arrivedAt)) throw new Error('svc.rules.visitTimes');
  if (!input.signedBy?.trim() || !input.signature) throw new Error('svc.rules.signatureRequired');
  // SRV-02: the visit was done, but was the fault? An open fault says what is left, and the manager follows it up.
  const outcome = input.outcome === 'unresolved' ? 'unresolved' : 'resolved';
  if (outcome === 'unresolved' && !input.findings?.trim()) throw new Error('svc.rules.findingsRequired');
  if (outcome === 'unresolved')
    notify(
      'sla',
      'maintenance',
      { en: `Visit ${visit.code}: fault not resolved`, ar: `الزيارة ${visit.code}: العطل لم يُحل` },
      { en: 'Plan a follow-up or open a ticket.', ar: 'خطّط لمتابعة أو افتح بلاغًا.' },
      `/service/preventive?open=${visit.id}`
    );
  Object.assign(visit, {
    status: 'done',
    doneBy: actorId,
    doneAt: now(),
    report: {
      ...input,
      workDone: input.workDone.trim(),
      outcome,
      findings: input.findings?.trim() || undefined,
      signedBy: input.signedBy.trim(),
      review: { status: 'pending' }
    }
  });
  return visit;
}

/** The Maintenance Manager approves a visit's report or returns it with the reason; never one's own. */
export function reviewVisitReport(id: string, approve: boolean, actorId: string, reason?: string): PreventiveVisit {
  const visit = visitOf(id);
  const review = reviewed(visit.report?.review, visit.doneBy, approve, actorId, reason);
  if (visit.report) visit.report = { ...visit.report, review };
  return visit;
}

export interface TicketUpdateInput {
  id: string;
  subject: L;
  description?: L;
  system: SystemId;
  /** Installed device; empty clears it. */
  serial?: string;
  /** Only the Maintenance Manager may change it. */
  priority?: TicketPriority;
}

/**
 * Corrects a ticket while it is still being worked on: subject, description, system and device. The warranty / AMC
 * cover follows the device. Priority stays the Maintenance Manager's call (its SLA follows it).
 */
export function updateTicket(input: TicketUpdateInput, actorId: string): Ticket {
  const t = ticketOf(input.id);
  if (t.status === 'resolved' || t.status === 'closed') throw new Error('svc.rules.alreadyResolved');
  if (!input.subject.en.trim()) throw new Error('validation.required');
  const device = input.serial ? devices.find((d) => d.serial === input.serial) : undefined;
  if (input.serial && !device) throw new Error('svc.rules.unknownDevice');
  const projectId = device?.projectId ?? t.projectId;
  const project = projectOf(projectId);
  if (device && project && project.clientId !== t.clientId) throw new Error('svc.rules.deviceClient');
  if (device && project) applyDeviceWarranty(device, project);
  if (input.priority && input.priority !== t.priority) {
    if (actorRole(actorId) !== 'maintenanceManager') throw new Error('svc.rules.managerOnly');
    t.priority = input.priority;
    t.slaDue = addBusinessHours(
      t.openedAt,
      appSettings.slaHours[input.priority],
      appSettings.businessHours,
      holidayDates()
    );
  }
  t.subject = input.subject;
  t.description = input.description?.en.trim() ? input.description : undefined;
  t.system = input.system;
  t.serial = device?.serial;
  t.projectId = projectId;
  t.warranty = warrantyStatusOf({
    projectId,
    clientId: t.clientId,
    system: t.system,
    device,
    project,
    amcs: amcContracts,
    at: now()
  });
  log(t, { en: 'Ticket details updated', ar: 'تم تحديث بيانات التذكرة' }, actorId);
  return t;
}

export interface TicketNoteInput {
  id: string;
  kind: TicketNoteKind;
  text: string;
  workDone?: string;
  partsUsed?: string;
}

/**
 * Adds a comment, or the technician's visit report. A visit report needs the work done; it is written by the assigned
 * technician (or the Maintenance Manager) once the ticket is assigned and before it is closed.
 */
export function addTicketNote(input: TicketNoteInput, actorId: string): Ticket {
  const t = ticketOf(input.id);
  const text = input.text.trim();
  if (!text) throw new Error('svc.rules.textRequired');
  if (input.kind === 'visit') {
    if (!t.techId) throw new Error('svc.rules.notAssigned');
    if (t.status === 'closed') throw new Error('svc.rules.alreadyClosed');
    if (actorId !== t.techId && actorRole(actorId) !== 'maintenanceManager')
      throw new Error('svc.rules.visitReportTech');
    if (!input.workDone?.trim()) throw new Error('svc.rules.workDoneRequired');
  }
  const note: TicketNote = {
    id: `tn-${nextSerial()}`,
    kind: input.kind,
    time: now(),
    authorId: actorId,
    text,
    workDone: input.kind === 'visit' ? input.workDone?.trim() : undefined,
    partsUsed: input.kind === 'visit' ? input.partsUsed?.trim() || undefined : undefined
  };
  t.notes = [note, ...(t.notes ?? [])];
  log(
    t,
    input.kind === 'visit'
      ? { en: 'Visit report added', ar: 'أُضيف تقرير الزيارة' }
      : { en: 'Comment added', ar: 'أُضيف تعليق' },
    actorId
  );
  return t;
}
