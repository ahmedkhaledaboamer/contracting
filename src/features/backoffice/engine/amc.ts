import type { SystemId } from '../../../types/domain';
import type { Project } from '../../../types/operations';
import type {
  AmcContract,
  PreventiveVisit,
  DeviceRecord,
  WarrantyClaim,
  AmcTerm,
  Invoice
} from '../../../types/backoffice';
import { amcContracts, preventiveVisits, devices, invoices } from '../../../data/finance';
import { clientById } from '../../../data/clients';
import { systemById } from '../../../config/systems';
import { stockSerials } from '../../../data/procurement';
import { projects } from '../../../data/projects';
import { nextCode, financeSettings } from '../../../data/settings';
import { finishCase } from '../../operations/engine';
import { must, nextSerial } from '../../engineUtils';
import { maintenanceTeam } from '../../../data/team';
import { roleOfUser } from '../../../lib/permissions';
import { applyDeviceWarranty } from '../../service/warranty';
import { dayOf, remainingDays, addDaysTo, resolveTerm, currentTerm, renewalStart } from '../../service/amcTerms';
import { now, projectOf, vatRateFor, round2, notPast, plusDays, notify, amcLink } from './shared';
import { ticketOf, log, actorRole } from './tickets';

export interface VisitScheduleInput {
  /** Calendar day (YYYY-MM-DD); the visit is booked at 10:00 UAE time. */
  date: string;
  engineerId: string;
  note?: string;
}

/** A preventive visit falls inside one of the AMC's terms, today or later, with a maintenance engineer. */
function checkVisitSlot(amc: AmcContract, day: string, engineerId: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('validation.date');
  if (day < dayOf(now())) throw new Error('svc.rules.visitPast');
  if (amc.cancellation && day > amc.cancellation.effectiveDate) throw new Error('svc.rules.amcCancelled');
  if (!amc.terms.some((term) => day >= term.startDate && day <= term.endDate))
    throw new Error('svc.rules.visitOutsideAmc');
  if (!maintenanceTeam.some((e) => e.id === engineerId)) throw new Error('svc.rules.notTechnician');
}

/** Books an extra preventive visit on an AMC (the term's own visits are booked when the term opens). */
export function schedulePreventiveVisit(input: VisitScheduleInput & { amcId: string }): PreventiveVisit {
  const amc = must(
    amcContracts.find((a) => a.id === input.amcId),
    'AMC'
  );
  checkVisitSlot(amc, input.date, input.engineerId);
  const n = nextSerial();
  const visit: PreventiveVisit = {
    id: `pv-${n}`,
    code: nextCode('preventiveVisit'),
    amcId: amc.id,
    clientId: amc.clientId,
    engineerId: input.engineerId,
    date: `${input.date}T06:00:00.000Z`,
    status: 'scheduled',
    note: input.note?.trim() || undefined
  };
  preventiveVisits.push(visit);
  return visit;
}

/** Moves a scheduled visit to another day or engineer; a done visit stays as it was. */
export function reschedulePreventiveVisit(
  input: VisitScheduleInput & { id: string; reason?: string },
  actorId: string
): PreventiveVisit {
  const visit = must(
    preventiveVisits.find((v) => v.id === input.id),
    'Visit'
  );
  if (visit.status === 'done') throw new Error('svc.rules.visitDone');
  const amc = must(
    amcContracts.find((a) => a.id === visit.amcId),
    'AMC'
  );
  checkVisitSlot(amc, input.date, input.engineerId);
  const from = visit.date.slice(0, 10);
  if (from !== input.date) {
    // A moved visit keeps where it was and why.
    const reason = input.reason?.trim() ?? '';
    if (reason.length < 3) throw new Error('svc.rules.moveReason');
    visit.moves = [{ at: now(), by: actorId, from, to: input.date, reason }, ...(visit.moves ?? [])];
  }
  visit.date = `${input.date}T06:00:00.000Z`;
  visit.engineerId = input.engineerId;
  visit.note = input.note?.trim() || visit.note;
  return visit;
}

export interface WarrantyClaimInput {
  serial: string;
  issue: string;
  ticketId?: string;
}

/** Raises a claim on a device still under the manufacturer warranty; one open claim per device at a time. */
export function createWarrantyClaim(input: WarrantyClaimInput, actorId: string): DeviceRecord {
  const device = must(
    devices.find((d) => d.serial === input.serial),
    'Device'
  );
  const project = projectOf(device.projectId);
  if (project) applyDeviceWarranty(device, project);
  const today = dayOf(now());
  if (!device.warrantyEnd || device.warrantyStart > today || device.warrantyEnd < today)
    throw new Error('svc.rules.notUnderWarranty');
  const issue = input.issue.trim();
  if (!issue) throw new Error('svc.rules.issueRequired');
  const ticket = input.ticketId ? ticketOf(input.ticketId) : undefined;
  if (ticket && ticket.serial !== device.serial) throw new Error('svc.rules.claimTicketDevice');
  if (device.claims?.some((c) => c.status === 'submitted')) throw new Error('svc.rules.claimOpen');
  const n = nextSerial();
  const claim: WarrantyClaim = {
    id: `wc-${n}`,
    code: nextCode('warrantyClaim'),
    issue,
    raisedAt: now(),
    raisedBy: actorId,
    status: 'submitted',
    ticketId: ticket?.id
  };
  device.claims = [claim, ...(device.claims ?? [])];
  if (ticket)
    log(ticket, { en: `Warranty claim ${claim.code} raised`, ar: `رُفعت مطالبة الضمان ${claim.code}` }, actorId);
  return device;
}

/** The Maintenance Manager records the supplier's answer on a submitted claim, with a note. */
export function decideWarrantyClaim(
  input: { serial: string; claimId: string; approve: boolean; note: string },
  actorId: string
): DeviceRecord {
  if (actorRole(actorId) !== 'maintenanceManager') throw new Error('svc.rules.managerOnly');
  const device = must(
    devices.find((d) => d.serial === input.serial),
    'Device'
  );
  const claim = must(
    device.claims?.find((c) => c.id === input.claimId),
    'Claim'
  );
  if (claim.status !== 'submitted') throw new Error('svc.rules.claimDecided');
  if (!input.note.trim()) throw new Error('svc.rules.textRequired');
  claim.status = input.approve ? 'approved' : 'rejected';
  claim.decidedAt = now();
  claim.decidedBy = actorId;
  claim.decisionNote = input.note.trim();
  return device;
}

/* ---------- AMC ---------- */

/** What an AMC term covers and costs. The term is chosen as calendar months or as a custom end date. */
interface AmcCoverageInput {
  visitsPerYear: number;
  /** Response SLA in hours. */
  responseHours: number;
  partsIncluded: boolean;
  /** AED, before VAT. */
  value: number;
  /** Calendar months; ignored when `endDate` is set. */
  termMonths?: number;
  /** Custom last covered day. */
  endDate?: string;
}

/**
 * A new AMC: on one of our handed-over projects (`projectId`), or on a system another company installed — then the
 * client, the site address, the systems covered and, optionally, who installed it.
 */
export interface AmcInput extends AmcCoverageInput {
  projectId?: string;
  clientId?: string;
  coverage?: SystemId[];
  siteAddress?: string;
  installedBy?: string;
  startDate: string;
}

/** A renewal keeps the current coverage unless the form changes it; the value is agreed again for every term. */
export type AmcRenewInput = Partial<Omit<AmcCoverageInput, 'value'>> & { id: string; value: number };

/** Demo devices of the seeded history. */
export function raiseDevices(p: Project) {
  if (devices.some((d) => d.projectId === p.id)) return;
  p.boqItems.slice(0, 8).forEach((i, k) => {
    devices.push(
      applyDeviceWarranty(
        {
          serial: `${i.model
            .replace(/[^A-Z0-9]/gi, '')
            .slice(0, 8)
            .toUpperCase()}-${p.code.replace(/\D/g, '')}${k}`,
          model: `${i.brand} ${i.model}`,
          name: i.name,
          projectId: p.id,
          system: i.system,
          warrantyStart: '',
          warrantyMonths: 0,
          warrantyEnd: '',
          warrantySource: 'completion'
        },
        p
      )
    );
  });
}

export interface DeviceInput {
  projectId: string;
  serial: string;
  model: string;
  system: SystemId;
}

/** A confirmed installation: the device's real serial number, as it left our store when it came from there. */
export function registerDevice(input: DeviceInput, actorId: string): DeviceRecord {
  const p = must(projectOf(input.projectId), 'Project');
  const role = roleOfUser(actorId);
  const site = [p.pmId, p.engineerId, p.supervisorId, ...p.technicianIds].includes(actorId);
  if ((role === 'technicalEngineer' || role === 'technician' || role === 'projectManager') && !site)
    throw new Error('proc.directSite.siteTeamOnly');
  const serial = input.serial.trim().toUpperCase();
  const model = input.model.trim();
  if (!serial || !model) throw new Error('validation.required');
  if (devices.some((d) => d.serial === serial)) throw new Error('svc.rules.serialUsed');
  const unit = stockSerials.find((s) => s.serial === serial);
  if (unit && (unit.status !== 'issued' || unit.projectId !== p.id)) throw new Error('svc.rules.serialElsewhere');
  const boq = p.boqItems.find((i) => i.model === model || `${i.brand} ${i.model}` === model);
  if (unit) unit.status = 'installed';
  const device: DeviceRecord = {
    serial,
    model,
    name: boq?.name ?? { en: model, ar: model },
    projectId: p.id,
    system: input.system,
    warrantyStart: '',
    warrantyMonths: 0,
    warrantyEnd: '',
    warrantySource: 'completion'
  };
  devices.push(applyDeviceWarranty(device, p));
  return device;
}

export interface ReplaceDeviceInput {
  serial: string;
  newSerial: string;
  /** Missing: the same model. */
  model?: string;
  reason: string;
}

/** STR-04: another unit takes a device's place; the old one stays on record with its claims. */
export function replaceDevice({ serial, newSerial, model, reason }: ReplaceDeviceInput, actorId: string): DeviceRecord {
  const old = must(
    devices.find((d) => d.serial === serial),
    'Device'
  );
  if (old.replacedBy) throw new Error('svc.rules.deviceReplaced');
  if (reason.trim().length < 3) throw new Error('validation.required');
  const next = registerDevice(
    { projectId: old.projectId, serial: newSerial, model: model?.trim() || old.model, system: old.system },
    actorId
  );
  next.name = model?.trim() ? next.name : old.name;
  next.replaces = old.serial;
  old.replacedBy = next.serial;
  old.replacement = { at: now(), by: actorId, reason: reason.trim() };
  return next;
}

/** Recomputes every installed device's warranty from its project, e.g. after the handover certificate is signed. */
export function syncDeviceWarranties() {
  devices.forEach((d) => {
    const p = projectOf(d.projectId);
    if (p) applyDeviceWarranty(d, p);
  });
  return devices;
}

export const amcReady = () =>
  projects.filter((p) => p.status === 'completed' && !amcContracts.some((a) => a.projectId === p.id));

function checkCoverage({
  visitsPerYear,
  responseHours,
  value
}: Pick<AmcCoverageInput, 'visitsPerYear' | 'responseHours' | 'value'>) {
  if (!Number.isInteger(visitsPerYear) || visitsPerYear < 1 || visitsPerYear > 52)
    throw new Error('svc.rules.amcVisits');
  if (!(responseHours > 0)) throw new Error('svc.rules.amcResponse');
  if (!(value >= 0)) throw new Error('svc.rules.amcValue');
}

/** The contract's headline fields follow its latest term. */
function mirrorTerm(amc: AmcContract, term: AmcTerm) {
  amc.visitsPerYear = term.visitsPerYear;
  amc.responseHours = term.responseHours;
  amc.partsIncluded = term.partsIncluded;
  amc.value = term.value;
  amc.startDate = term.startDate;
  amc.endDate = term.endDate;
  amc.termMonths = term.months;
}

/** Schedules the term's preventive visits and raises its invoice. */
function openTerm(amc: AmcContract, term: AmcTerm) {
  const days = remainingDays(term.endDate, term.startDate) + 1;
  const count = Math.max(1, Math.round((term.visitsPerYear * days) / 365));
  const step = days / count;
  const today = new Date().toISOString();
  for (let k = 0; k < count; k++) {
    // 10:00 in the UAE.
    const date = `${addDaysTo(term.startDate, Math.floor(step * (k + 0.5)))}T06:00:00.000Z`;
    const n = nextSerial();
    preventiveVisits.push({
      id: `pv-${n}`,
      code: nextCode('preventiveVisit'),
      amcId: amc.id,
      clientId: amc.clientId,
      engineerId: maintenanceTeam[(k + n) % maintenanceTeam.length].id,
      date,
      status: date < today ? 'done' : 'scheduled'
    });
  }
  const client = clientById[amc.clientId];
  const vatRate = vatRateFor(client.country);
  const vat = round2((term.value * vatRate) / 100);
  const issueDate = notPast(`${term.startDate}T06:00:00.000Z`);
  const invoice: Invoice = {
    id: `inv-${nextSerial()}`,
    code: nextCode('invoiceDraft'),
    projectId: amc.projectId,
    amcId: amc.id,
    clientId: amc.clientId,
    kind: 'amc',
    label:
      term.no === 1
        ? { en: 'Annual maintenance contract', ar: 'عقد الصيانة السنوي' }
        : { en: `Maintenance contract renewal, term ${term.no}`, ar: `تجديد عقد الصيانة، الفترة ${term.no}` },
    currency: amc.currency,
    net: term.value,
    vatRate,
    vat,
    total: round2(term.value + vat),
    paid: 0,
    status: 'pendingApproval',
    issueDate,
    dueDate: plusDays(issueDate, financeSettings.invoiceDueDays)
  };
  invoices.unshift(invoice);
  term.invoiceId = invoice.id;
}

/** Creates an AMC with its first term: start, end (calendar months or custom), coverage and value in AED. */
export function createAmc(input: AmcInput, by?: string): AmcContract {
  const p = input.projectId ? must(projectOf(input.projectId), 'Project') : undefined;
  if (p && amcContracts.some((a) => a.projectId === p.id)) throw new Error('svc.rules.amcExists');
  // A system another company installed: the client, where it is and what is covered.
  const client = p ? clientById[p.clientId] : clientById[input.clientId ?? ''];
  if (!client) throw new Error('svc.rules.amcClient');
  const coverage = p ? p.systems : (input.coverage ?? []).filter((s) => systemById[s]);
  if (!p && coverage.length === 0) throw new Error('svc.rules.amcCoverage');
  const address = input.siteAddress?.trim() ?? '';
  if (!p && address.length < 3) throw new Error('svc.rules.amcSite');
  checkCoverage(input);
  const span = resolveTerm(input.startDate, input);
  const term: AmcTerm = {
    no: 1,
    startDate: span.startDate,
    endDate: span.endDate,
    months: span.months,
    value: input.value,
    visitsPerYear: input.visitsPerYear,
    responseHours: input.responseHours,
    partsIncluded: input.partsIncluded,
    createdAt: now(),
    createdBy: by
  };
  const amc: AmcContract = {
    id: `amc-${nextSerial()}`,
    code: nextCode('amc'),
    projectId: p?.id,
    clientId: client.id,
    salesOwnerId: p?.ownerId ?? client.ownerId,
    coverage,
    currency: p?.currency ?? client.currency ?? 'AED',
    ...(p ? {} : { site: { address }, installedBy: input.installedBy?.trim() || undefined }),
    visitsPerYear: 0,
    responseHours: 0,
    partsIncluded: false,
    value: 0,
    startDate: '',
    endDate: '',
    terms: [term]
  };
  mirrorTerm(amc, term);
  amcContracts.unshift(amc);
  openTerm(amc, term);
  // The workflow case exists only for our own projects; devices are registered with their real serial numbers.
  if (p) {
    finishCase(p, amc.code);
  }
  notify(
    'sla',
    'maintenance',
    { en: `AMC ${amc.code} active`, ar: `عقد الصيانة ${amc.code} ساري` },
    { en: `${input.visitsPerYear} preventive visits a year`, ar: `${input.visitsPerYear} زيارات وقائية في السنة` },
    amcLink(amc.id)
  );
  return amc;
}

/**
 * Adds a new term. It starts the day after the current end, or on the renewal day when the contract has lapsed.
 * Earlier terms stay in the history. A contract whose next term is already booked cannot be renewed again.
 */
export function renewAmc(input: AmcRenewInput, by?: string): AmcContract {
  const a = must(
    amcContracts.find((x) => x.id === input.id),
    'AMC'
  );
  if (a.cancellation) throw new Error('svc.rules.amcCancelled');
  const last = currentTerm(a);
  const today = dayOf(now());
  if (last.startDate > today) throw new Error('svc.rules.amcRenewed');
  const coverage = {
    visitsPerYear: input.visitsPerYear ?? last.visitsPerYear,
    responseHours: input.responseHours ?? last.responseHours,
    partsIncluded: input.partsIncluded ?? last.partsIncluded,
    value: input.value
  };
  checkCoverage(coverage);
  const span = resolveTerm(renewalStart(last.endDate, today), {
    termMonths: input.termMonths ?? (input.endDate ? undefined : (last.months ?? 12)),
    endDate: input.endDate
  });
  const term: AmcTerm = {
    no: last.no + 1,
    startDate: span.startDate,
    endDate: span.endDate,
    months: span.months,
    ...coverage,
    createdAt: now(),
    createdBy: by
  };
  a.terms.push(term);
  mirrorTerm(a, term);
  openTerm(a, term);
  notify(
    'sla',
    'maintenance',
    { en: `AMC ${a.code} renewed`, ar: `تم تجديد عقد الصيانة ${a.code}` },
    { en: `Covered until ${term.endDate}`, ar: `مغطى حتى ${term.endDate}` },
    amcLink(a.id)
  );
  return a;
}

export interface AmcEditInput {
  id: string;
  visitsPerYear: number;
  responseHours: number;
  partsIncluded: boolean;
  /** AED, before VAT. */
  value: number;
  /** Last covered day of the current term. */
  endDate: string;
}

/**
 * Corrects the current term of an AMC before it is renewed: coverage, end date and value. The value can change only
 * while the term's invoice still awaits approval (the invoice follows it). A lapsed contract is renewed instead.
 */
export function updateAmc(input: AmcEditInput): AmcContract {
  const a = must(
    amcContracts.find((x) => x.id === input.id),
    'AMC'
  );
  if (a.cancellation) throw new Error('svc.rules.amcCancelled');
  const term = currentTerm(a);
  if (term.endDate < dayOf(now())) throw new Error('svc.rules.amcLapsedEdit');
  checkCoverage(input);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) throw new Error('validation.date');
  if (input.endDate < term.startDate) throw new Error('svc.rules.amcEndBeforeStart');
  const invoice = invoices.find((i) => i.id === term.invoiceId);
  if (input.value !== term.value) {
    if (invoice && invoice.status !== 'pendingApproval') throw new Error('svc.rules.amcInvoiced');
    if (invoice) {
      invoice.net = input.value;
      invoice.vat = round2((input.value * invoice.vatRate) / 100);
      invoice.total = round2(invoice.net + invoice.vat);
    }
  }
  if (input.endDate !== term.endDate) term.months = undefined;
  term.endDate = input.endDate;
  term.visitsPerYear = input.visitsPerYear;
  term.responseHours = input.responseHours;
  term.partsIncluded = input.partsIncluded;
  term.value = input.value;
  mirrorTerm(a, term);
  notify(
    'sla',
    'maintenance',
    { en: `AMC ${a.code} updated`, ar: `تم تعديل عقد الصيانة ${a.code}` },
    { en: `Covered until ${term.endDate}`, ar: `مغطى حتى ${term.endDate}` },
    amcLink(a.id)
  );
  return a;
}
