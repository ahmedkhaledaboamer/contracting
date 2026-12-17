import type { Project } from '../../types/operations';
import type {
  IpcCertifyInput,
  IpcCreateInput,
  IpcDeduction,
  IpcStatus,
  IpcUpdateInput,
  IpcView,
  PaymentCertificate,
  SubcontractAgreement,
  SubcontractCertificate,
  SubcontractCertificateInput,
  SubcontractCertificateStatus,
  SubcontractCertificateView,
  SubcontractEvent,
  SubcontractInput,
  Subcontractor,
  SubcontractorInput,
  SubcontractStatus,
  SubcontractStatusInput,
  SubcontractView,
  Guarantee,
  GuaranteeCancelInput,
  GuaranteeClaimInput,
  GuaranteeExtendInput,
  GuaranteeInput,
  GuaranteeReleaseInput,
  GuaranteeView,
  TenderOption
} from '../../types/contracting';
import type { DealStage } from '../../types/domain';
import {
  guarantees,
  paymentCertificates,
  subcontractCertificates,
  subcontractors,
  subcontracts
} from '../../data/contracting';
import { clientById } from '../../data/clients';
import { deals } from '../../data/deals';
import { bills, invoices } from '../../data/finance';
import { projects } from '../../data/projects';
import { nextCode } from '../../data/settings';
import { suppliers } from '../../data/suppliers';
import { roleOfUser } from '../../lib/permissions';
import { round2 } from '../../utils/money';
import { createBill, createInvoice, decideInvoice } from '../backoffice/engine';
import { notify, now, setClock, setSeeding, vatRateFor } from '../backoffice/engine/shared';
import { must, nextSerial } from '../engineUtils';
import { boqBillingStatus } from '../finance/boqBilling';
import { openInstallments, originalNet, termKind } from '../finance/installments';
import { addDays, businessToday, dayOf, daysBetween, isDay, monthEnd } from './calendar';
import {
  carryFrom,
  DEFAULT_RETENTION_PERCENT,
  defaultCumulativeQty,
  defaultRecoveryPercent,
  ipcFigures,
  ipcLineFigures,
  ipcProblem,
  nextPeriodFrom,
  progressQty,
  projectAdvance
} from './ipc';
import { claimProblem, extensionProblem, guaranteeProblem, guaranteeState, releaseProblem } from './guarantee';
import {
  agreementProblem,
  cumulativeOf,
  previousOf,
  subcontractFigures,
  subcontractorAlert,
  subcontractorProblem,
  subcontractProblem
} from './subcontract';

/*
 * The Contracting engine: the rules that need the other records (projects, invoices, bills…), in one module like
 * the other features' engines (only src/mocks and the tests call it). The calculations are pure and live beside it
 * (./ipc.ts, ./subcontract.ts); the demo records are made at the end, through the same steps.
 */

/* ---------- Shared ---------- */

const projectOf = (id: string) =>
  must(
    projects.find((p) => p.id === id),
    'Project'
  );

const vatRateOf = (project: Project) => vatRateFor(clientById[project.clientId]?.country ?? 'AE');

const isProjectManager = (actorId: string) => roleOfUser(actorId) === 'projectManager';

/** A Project Manager works on the projects he manages (as in Projects); the other roles on all. */
function assertScope(project: Project, actorId: string) {
  if (isProjectManager(actorId) && project.pmId !== actorId) throw new Error('contracting.err.notYourProject');
}

/** The rows a reader sees: a Project Manager those of the projects he manages. */
const inScope = (projectId: string, actorId: string) =>
  !isProjectManager(actorId) || projects.find((p) => p.id === projectId)?.pmId === actorId;

/* ---------- Payment certificates (IPC) ---------- */

/**
 * Client payment certificates (IPCs): prepared by the project team, submitted to the consultant, certified (or
 * rejected) as the consultant decides, then invoiced by Accounts through the finance engine. The calculation is
 * ./ipc.ts; this section keeps the rules that need the other records:
 *
 * - one open (draft or submitted) certificate per project, numbered 1, 2, 3… within it;
 * - each period starts after the last certified one ended;
 * - while a draft, the lines follow the project's BOQ (rates, approved quantities, variations) and what the earlier
 *   certificates hand on; from submission on, the document is frozen;
 * - maker-checker: whoever prepared or changed a certificate does not record the consultant's decision on it;
 * - a Project Manager works on the projects he manages (as in Projects); the Technical Manager, Accounts and the
 *   executives on all.
 */

export const certificateLink = (id: string) => `/contracting/certificates?open=${encodeURIComponent(id)}`;

const OPEN: IpcStatus[] = ['draft', 'submitted'];
const CERTIFIED: IpcStatus[] = ['certified', 'invoiced'];

const certificateOf = (id: string) =>
  must(
    paymentCertificates.find((c) => c.id === id),
    'Payment certificate'
  );

function assertStatus(ipc: PaymentCertificate, ...allowed: IpcStatus[]) {
  if (!allowed.includes(ipc.status)) throw new Error('contracting.ipc.err.status');
}

/** The certified certificates of a project before a running number, oldest first. */
const certifiedBefore = (projectId: string, number: number) =>
  paymentCertificates
    .filter((c) => c.projectId === projectId && c.number < number && CERTIFIED.includes(c.status))
    .sort((a, b) => a.number - b.number);

/**
 * Takes the lines, rates and what the earlier certificates hand on from the project as it is now. A quantity already
 * entered is kept (`entered` overrides it); a new line starts from the approved site progress.
 */
function refresh(ipc: PaymentCertificate, project: Project, entered?: Map<string, number>) {
  const earlier = certifiedBefore(project.id, ipc.number);
  const last = earlier[earlier.length - 1];
  const rows = new Map(boqBillingStatus(project, []).map((r) => [r.id, r]));
  ipc.lines = project.boqItems.map((item) => {
    const row = must(rows.get(item.id), 'BOQ line');
    const before = last?.lines.find((l) => l.boqItemId === item.id);
    const previousQty = before?.cumulativeQty ?? 0;
    const kept = entered?.get(item.id) ?? ipc.lines.find((l) => l.boqItemId === item.id)?.cumulativeQty;
    return {
      boqItemId: item.id,
      name: item.name,
      system: item.system,
      approvedQty: row.approvedQty,
      unitRate: row.unitRate,
      previousQty,
      previousAmount: before ? ipcLineFigures(before).cumulativeAmount : 0,
      cumulativeQty:
        kept ??
        defaultCumulativeQty(
          progressQty(item, project.progressSubmissions, project.areas),
          previousQty,
          row.approvedQty
        )
    };
  });
  ipc.advanceAmount = projectAdvance(project.value, project.paymentTerms);
  ipc.vatRate = vatRateOf(project);
  ipc.carry = carryFrom(earlier);
}

/** The rules of the document itself (./ipc.ts) and its period against the last certified one. */
function assertValid(ipc: PaymentCertificate) {
  const problem = ipcProblem(ipc);
  if (problem) throw new Error(problem);
  const earlier = certifiedBefore(ipc.projectId, ipc.number);
  const last = earlier[earlier.length - 1];
  if (last && ipc.periodFrom <= last.periodTo) throw new Error('contracting.ipc.err.periodOverlap');
}

/** A certificate's customer invoices, oldest first. */
const invoicesOf = (ipc: PaymentCertificate) =>
  (ipc.invoiceIds ?? []).flatMap((id) => invoices.find((i) => i.id === id) ?? []);

/**
 * What is certified and not on a live invoice yet, before VAT. A rejected or voided invoice gives its amount back; a
 * credit note on a live one does not (what it billed stays billed, as in finance `openInstallments`).
 */
const uninvoicedOf = (ipc: PaymentCertificate) =>
  CERTIFIED.includes(ipc.status)
    ? round2(
        Math.max(
          0,
          (ipc.certifiedNet ?? 0) -
            invoicesOf(ipc)
              .filter((i) => i.status !== 'rejected' && i.status !== 'void')
              .reduce((s, i) => s + originalNet(i), 0)
        )
      )
    : 0;

function view(ipc: PaymentCertificate): IpcView {
  return {
    ...ipc,
    figures: ipcFigures(ipc),
    invoices: invoicesOf(ipc).map((i) => ({
      id: i.id,
      code: i.code,
      status: i.status,
      net: i.net,
      total: i.total,
      paid: i.paid
    })),
    uninvoiced: uninvoicedOf(ipc)
  };
}

/** The installments of the project's payment schedule that still have something to bill, net and VAT by position. */
export const openTerms = (project: Project) =>
  openInstallments(
    project.value,
    project.paymentTerms,
    invoices.filter((i) => i.projectId === project.id),
    vatRateOf(project)
  );

/**
 * The open installments a certificate is invoiced against, in order: all but the advance, which is invoiced on its
 * own and recovered by the certificates.
 */
export const certificateTerms = (project: Project) =>
  [...openTerms(project)].filter(
    ([index, term]) => termKind(project.paymentTerms, index) !== 'advance' && term.net >= 0.01
  );

const log = (
  ipc: PaymentCertificate,
  action: PaymentCertificate['history'][number]['action'],
  by: string,
  note?: string
) => ipc.history.push({ action, by, at: now(), ...(note ? { note } : {}) });

/** Newest first; a Project Manager sees the certificates of the projects he manages. */
export function listIpcs(actorId: string): IpcView[] {
  return paymentCertificates
    .filter((c) => inScope(c.projectId, actorId))
    .map(view)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number);
}

/**
 * A new draft for a project and period. Without a start, the period continues from the last certified one (from
 * the project's start on the first certificate). The percents follow the project's last certificate, else 10%
 * retention and the percent that recovers the advance by completion; each line starts from the approved site
 * progress.
 */
export function createIpc(input: IpcCreateInput, actorId: string): IpcView {
  const project = projectOf(input.projectId);
  assertScope(project, actorId);
  if (project.boqItems.length === 0) throw new Error('contracting.ipc.err.noBoq');
  const own = paymentCertificates.filter((c) => c.projectId === project.id);
  if (own.some((c) => OPEN.includes(c.status))) throw new Error('contracting.ipc.err.openExists');
  const number = own.reduce((n, c) => Math.max(n, c.number), 0) + 1;
  const earlier = certifiedBefore(project.id, number);
  const last = earlier[earlier.length - 1];
  const advance = projectAdvance(project.value, project.paymentTerms);
  const at = now();
  const ipc: PaymentCertificate = {
    id: `ipc-${nextSerial()}`,
    code: '',
    projectId: project.id,
    number,
    periodFrom: input.periodFrom || (last ? nextPeriodFrom(last.periodTo) : dayOf(project.startDate)),
    periodTo: input.periodTo,
    lines: [],
    retentionPercent: last?.retentionPercent ?? DEFAULT_RETENTION_PERCENT,
    advanceRecoveryPercent: last?.advanceRecoveryPercent ?? defaultRecoveryPercent(advance, project.value),
    advanceAmount: advance,
    vatRate: 0,
    deductions: [],
    carry: { retention: 0, advanceRecovery: 0, uncertified: 0 },
    status: 'draft',
    createdBy: actorId,
    createdAt: at,
    makers: [actorId],
    history: []
  };
  refresh(ipc, project);
  assertValid(ipc);
  ipc.code = nextCode('paymentCertificate');
  log(ipc, 'created', actorId);
  paymentCertificates.push(ipc);
  return view(ipc);
}

/** Saves a draft: its period, percents, measured quantities and deductions. */
export function updateIpc(input: IpcUpdateInput, actorId: string): IpcView {
  const ipc = certificateOf(input.id);
  const project = projectOf(ipc.projectId);
  assertScope(project, actorId);
  assertStatus(ipc, 'draft');
  const entered = new Map(input.lines.map((l) => [l.boqItemId, round2(Number(l.cumulativeQty))]));
  if ([...entered.keys()].some((id) => !project.boqItems.some((b) => b.id === id)))
    throw new Error('validation.invalid');
  const next: PaymentCertificate = {
    ...ipc,
    periodFrom: input.periodFrom,
    periodTo: input.periodTo,
    retentionPercent: Number(input.retentionPercent),
    advanceRecoveryPercent: Number(input.advanceRecoveryPercent),
    deductions: (input.deductions ?? []).map((d) => ({
      label: String(d.label ?? '').trim(),
      amount: round2(Number(d.amount))
    }))
  };
  refresh(next, project, entered);
  assertValid(next);
  Object.assign(ipc, next, { makers: [...new Set([...ipc.makers, actorId])] });
  log(ipc, 'edited', actorId);
  return view(ipc);
}

/** Sends the draft to the consultant. The figures go as they stand now and no longer change. */
export function submitIpc(id: string, actorId: string): IpcView {
  const ipc = certificateOf(id);
  const project = projectOf(ipc.projectId);
  assertScope(project, actorId);
  assertStatus(ipc, 'draft');
  refresh(ipc, project);
  assertValid(ipc);
  if (ipcFigures(ipc).due <= 0) throw new Error('contracting.ipc.err.nothingDue');
  Object.assign(ipc, { status: 'submitted', submittedAt: now() });
  log(ipc, 'submitted', actorId);
  return view(ipc);
}

/**
 * Records the consultant's certificate: its reference, date and the net amount certified for payment (before VAT),
 * which may be lower than the claim; the difference is claimed again on the next certificate.
 */
export function certifyIpc(input: IpcCertifyInput, actorId: string): IpcView {
  const ipc = certificateOf(input.id);
  const project = projectOf(ipc.projectId);
  assertScope(project, actorId);
  assertStatus(ipc, 'submitted');
  if (ipc.makers.includes(actorId)) throw new Error('contracting.ipc.err.own');
  const reference = String(input.consultantReference ?? '').trim();
  if (!reference) throw new Error('contracting.ipc.err.reference');
  const submitted = dayOf(ipc.submittedAt ?? ipc.createdAt);
  if (!isDay(input.certifiedOn) || input.certifiedOn < submitted || input.certifiedOn > businessToday())
    throw new Error('contracting.ipc.err.certifiedOn');
  const amount = round2(Number(input.certifiedNet));
  if (!(amount >= 0.01) || amount - ipcFigures(ipc).due > 0.004) throw new Error('contracting.ipc.err.certifiedAmount');
  Object.assign(ipc, {
    status: 'certified',
    consultantReference: reference,
    certifiedNet: amount,
    certifiedOn: input.certifiedOn,
    certifiedBy: actorId
  });
  log(ipc, 'certified', actorId, reference);
  notify(
    'approval',
    'finance',
    { en: `${ipc.code} certified: raise the invoice`, ar: `اعتُمد المستخلص ${ipc.code}: يلزم إصدار الفاتورة` },
    project.title,
    certificateLink(ipc.id)
  );
  return view(ipc);
}

/** The consultant returned it with comments. The project team may reopen it as a draft. */
export function rejectIpc(id: string, reason: string, actorId: string): IpcView {
  const ipc = certificateOf(id);
  const project = projectOf(ipc.projectId);
  assertScope(project, actorId);
  assertStatus(ipc, 'submitted');
  if (ipc.makers.includes(actorId)) throw new Error('contracting.ipc.err.own');
  const note = String(reason ?? '').trim();
  if (note.length < 3) throw new Error('contracting.ipc.err.reason');
  Object.assign(ipc, { status: 'rejected', rejectionReason: note });
  log(ipc, 'rejected', actorId, note);
  notify(
    'approval',
    'projects',
    { en: `${ipc.code} returned by the consultant`, ar: `أعاد الاستشاري المستخلص ${ipc.code}` },
    { en: note, ar: note },
    certificateLink(ipc.id)
  );
  return view(ipc);
}

/** A rejected certificate back to draft, unless another one of the project is open or came after it. */
export function reopenIpc(id: string, actorId: string): IpcView {
  const ipc = certificateOf(id);
  const project = projectOf(ipc.projectId);
  assertScope(project, actorId);
  assertStatus(ipc, 'rejected');
  const others = paymentCertificates.filter((c) => c.projectId === ipc.projectId && c.id !== ipc.id);
  if (others.some((c) => OPEN.includes(c.status))) throw new Error('contracting.ipc.err.openExists');
  if (others.some((c) => c.number > ipc.number && c.status !== 'rejected'))
    throw new Error('contracting.ipc.err.superseded');
  refresh(ipc, project);
  Object.assign(ipc, { status: 'draft', rejectionReason: undefined, makers: [...new Set([...ipc.makers, actorId])] });
  log(ipc, 'reopened', actorId);
  return view(ipc);
}

/**
 * Accounts raises the customer invoice for what is certified and not invoiced yet (net, before VAT) against the
 * project's payment schedule: the first open installment, the advance aside (`certificateTerms`). When that
 * installment has less left than the amount, the rest goes on the next one, one invoice for each. The finance
 * engine applies its own rules (a credit hold…) and its refusal reaches the screen as it is; an invoice raised before
 * the refusal stays with the certificate, and the rest can be invoiced once the hold is cleared. The invoices then
 * wait for approval like any other; what a rejected or voided one billed may be invoiced again.
 */
export function invoiceIpc(id: string, actorId: string): IpcView {
  const ipc = certificateOf(id);
  const project = projectOf(ipc.projectId);
  assertStatus(ipc, 'certified', 'invoiced');
  let rest = uninvoicedOf(ipc);
  if (rest < 0.01) throw new Error('contracting.ipc.err.status');
  const terms = certificateTerms(project);
  const room = round2(terms.reduce((s, [, term]) => s + term.net, 0));
  if (room < 0.01) throw new Error('contracting.ipc.err.noOpenTerm');
  if (rest - room > 0.004) throw new Error('contracting.ipc.err.overSchedule');
  const raised: string[] = [];
  try {
    for (const [termIndex, term] of terms) {
      if (rest < 0.01) break;
      const amount = round2(Math.min(rest, term.net));
      const invoice = createInvoice({ projectId: project.id, termIndex, basis: 'amount', amount }, actorId);
      // The invoice names the certificate it bills; the installment it counts against stays on it as its term.
      invoice.label = {
        en: `Payment certificate ${ipc.code} (No. ${ipc.number})`,
        ar: `المستخلص ${ipc.code} (رقم ${ipc.number})`
      };
      ipc.invoiceIds = [...(ipc.invoiceIds ?? []), invoice.id];
      raised.push(invoice.code);
      rest = round2(rest - amount);
    }
  } finally {
    if (raised.length > 0) {
      ipc.status = 'invoiced';
      log(ipc, 'invoiced', actorId, raised.join(', '));
    }
  }
  return view(ipc);
}

/* ---------- Subcontractors ---------- */

/**
 * Subcontractors, their agreements on the projects and their certificates. The calculation is ./subcontract.ts;
 * this section keeps the rules that need the other records:
 *
 * - a subcontractor's trade licence number is unique; its supplier account (for bills and payments) is an active
 *   supplier invoicing in AED;
 * - an agreement is made with an active subcontractor on a project the Project Manager manages (the Technical
 *   Manager, Procurement and the executives on all); its terms change only while it is a draft; it is signed
 *   (active) only while the subcontractor's licence and insurance are valid, then completed or terminated;
 * - one draft certificate per active agreement at a time, numbered 1, 2, 3… within it; each period ends after the
 *   last approved one; the certificate is approved by someone who did not prepare or change it;
 * - Accounts turns an approved certificate into a bill on the subcontractor's supplier account (payables).
 */

export const subcontractLink = (param: 'sub' | 'agreement' | 'certificate', id: string) =>
  `/contracting/subcontractors?${param}=${encodeURIComponent(id)}`;

const SPC_DONE: SubcontractCertificateStatus[] = ['approved', 'billed'];

/** Signing, then completion or termination; completed and terminated agreements are closed. */
const NEXT_STATUS: Record<SubcontractStatus, SubcontractStatus[]> = {
  draft: ['active'],
  active: ['completed', 'terminated'],
  completed: [],
  terminated: []
};

const subcontractorOf = (id: string) =>
  must(
    subcontractors.find((s) => s.id === id),
    'Subcontractor'
  );
const agreementOf = (id: string) =>
  must(
    subcontracts.find((a) => a.id === id),
    'Subcontract agreement'
  );
const spcOf = (id: string) =>
  must(
    subcontractCertificates.find((c) => c.id === id),
    'Subcontractor certificate'
  );

/** The approved (or billed) certificates of an agreement before a running number, oldest first. */
const approvedBefore = (agreementId: string, number = Infinity) =>
  subcontractCertificates
    .filter((c) => c.agreementId === agreementId && c.number < number && SPC_DONE.includes(c.status))
    .sort((a, b) => a.number - b.number);

const text = (value: unknown) => String(value ?? '').trim();

function cleanSubcontractor(input: SubcontractorInput): SubcontractorInput {
  return {
    name: { en: text(input.name?.en), ar: text(input.name?.ar) },
    trades: [...new Set(input.trades ?? [])],
    contactPerson: text(input.contactPerson),
    phone: text(input.phone),
    email: text(input.email),
    licenceNo: text(input.licenceNo),
    licenceExpiry: text(input.licenceExpiry),
    insuranceExpiry: text(input.insuranceExpiry),
    rating: Number(input.rating),
    status: input.status === 'inactive' ? 'inactive' : 'active',
    ...(input.supplierId ? { supplierId: input.supplierId } : {})
  };
}

function assertSubcontractor(s: SubcontractorInput, id?: string) {
  const problem = subcontractorProblem(s);
  if (problem) throw new Error(problem);
  const licence = s.licenceNo.toLowerCase();
  if (subcontractors.some((x) => x.id !== id && x.licenceNo.toLowerCase() === licence))
    throw new Error('contracting.sub.err.duplicateLicence');
  if (s.supplierId) {
    const supplier = suppliers.find((x) => x.id === s.supplierId);
    if (!supplier || supplier.status !== 'active' || (supplier.currency ?? 'AED') !== 'AED')
      throw new Error('contracting.sub.err.supplier');
  }
}

/** The register, by code. */
export const listSubcontractors = (): Subcontractor[] =>
  [...subcontractors].sort((a, b) => a.code.localeCompare(b.code));

export function createSubcontractor(input: SubcontractorInput, actorId: string): Subcontractor {
  const details = cleanSubcontractor(input);
  assertSubcontractor(details);
  const record: Subcontractor = {
    ...details,
    id: `sbc-${nextSerial()}`,
    code: nextCode('subcontractor'),
    createdBy: actorId,
    createdAt: now()
  };
  subcontractors.push(record);
  return record;
}

export function updateSubcontractor({ id, ...input }: SubcontractorInput & { id: string }, actorId: string) {
  const record = subcontractorOf(id);
  const details = cleanSubcontractor(input);
  assertSubcontractor(details, id);
  if (!details.supplierId) delete record.supplierId;
  return Object.assign(record, details, { updatedBy: actorId, updatedAt: now() });
}

function agreementView(a: SubcontractAgreement): SubcontractView {
  const done = approvedBefore(a.id);
  const last = done.length ? subcontractFigures(done[done.length - 1]) : undefined;
  return { ...a, certified: last?.cumulativeAmount ?? 0, retentionHeld: last?.retentionCumulative ?? 0 };
}

const logAgreement = (a: SubcontractAgreement, action: SubcontractEvent['action'], by: string, note?: string) =>
  a.history.push({ action, by, at: now(), ...(note ? { note } : {}) });

function cleanAgreement(input: SubcontractInput): SubcontractInput {
  return {
    subcontractorId: text(input.subcontractorId),
    projectId: text(input.projectId),
    scope: text(input.scope),
    trades: [...new Set(input.trades ?? [])],
    value: round2(Number(input.value)),
    retentionPercent: Number(input.retentionPercent),
    advancePercent: Number(input.advancePercent),
    startDate: text(input.startDate),
    endDate: text(input.endDate)
  };
}

function assertAgreement(a: SubcontractInput, actorId: string) {
  const problem = agreementProblem(a);
  if (problem) throw new Error(problem);
  if (subcontractorOf(a.subcontractorId).status !== 'active') throw new Error('contracting.sct.err.inactive');
  const project = projectOf(a.projectId);
  assertScope(project, actorId);
  if (project.status === 'completed') throw new Error('contracting.sct.err.projectClosed');
}

/** Newest first; a Project Manager sees the agreements on the projects he manages. */
export function listSubcontracts(actorId: string): SubcontractView[] {
  return subcontracts
    .filter((a) => inScope(a.projectId, actorId))
    .map(agreementView)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A draft agreement; it binds nobody until it is signed (`setSubcontractStatus` to active). */
export function createSubcontract(input: SubcontractInput, actorId: string): SubcontractView {
  const terms = cleanAgreement(input);
  assertAgreement(terms, actorId);
  const record: SubcontractAgreement = {
    ...terms,
    id: `sct-${nextSerial()}`,
    code: nextCode('subcontract'),
    status: 'draft',
    createdBy: actorId,
    createdAt: now(),
    history: []
  };
  logAgreement(record, 'created', actorId);
  subcontracts.push(record);
  return agreementView(record);
}

export function updateSubcontract({ id, ...input }: SubcontractInput & { id: string }, actorId: string) {
  const record = agreementOf(id);
  assertScope(projectOf(record.projectId), actorId);
  if (record.status !== 'draft') throw new Error('contracting.sct.err.notDraft');
  const terms = cleanAgreement(input);
  assertAgreement(terms, actorId);
  Object.assign(record, terms);
  logAgreement(record, 'edited', actorId);
  return agreementView(record);
}

/**
 * Signs a draft agreement (the subcontractor active, its licence and insurance not expired), or closes an active one:
 * completed, or terminated with the reason. Not while a certificate on it waits for approval.
 */
export function setSubcontractStatus({ id, status, note }: SubcontractStatusInput, actorId: string): SubcontractView {
  const record = agreementOf(id);
  assertScope(projectOf(record.projectId), actorId);
  if (!NEXT_STATUS[record.status].includes(status)) throw new Error('contracting.sct.err.status');
  const reason = text(note);
  if (status === 'active') {
    const subcontractor = subcontractorOf(record.subcontractorId);
    if (subcontractor.status !== 'active') throw new Error('contracting.sct.err.inactive');
    if (subcontractorAlert(subcontractor, businessToday()) === 'expired')
      throw new Error('contracting.sct.err.documents');
  } else if (subcontractCertificates.some((c) => c.agreementId === id && c.status === 'draft')) {
    throw new Error('contracting.sct.err.openCertificate');
  }
  if (status === 'terminated' && reason.length < 3) throw new Error('contracting.sct.err.reason');
  record.status = status;
  logAgreement(record, status, actorId, reason || undefined);
  return agreementView(record);
}

function spcView(c: SubcontractCertificate): SubcontractCertificateView {
  const bill = c.billId ? bills.find((b) => b.id === c.billId) : undefined;
  return {
    ...c,
    figures: subcontractFigures(c),
    ...(bill ? { bill: { code: bill.code, status: bill.voided ? 'void' : bill.status, paid: bill.paid } } : {})
  };
}

const logSpc = (
  c: SubcontractCertificate,
  action: SubcontractCertificate['history'][number]['action'],
  by: string,
  note?: string
) => c.history.push({ action, by, at: now(), ...(note ? { note } : {}) });

/** Takes the agreement's terms and what its approved certificates hand on, as they are now. */
function snapshot(c: SubcontractCertificate, a: SubcontractAgreement) {
  Object.assign(c, {
    agreementValue: a.value,
    retentionPercent: a.retentionPercent,
    advancePercent: a.advancePercent,
    vatRate: vatRateFor('AE'),
    previous: previousOf(approvedBefore(a.id, c.number))
  });
}

function entered(input: Omit<SubcontractCertificateInput, 'agreementId'>, a: SubcontractAgreement) {
  const note = text(input.backChargeNote);
  return {
    periodEnd: text(input.periodEnd),
    cumulativeAmount: cumulativeOf(input.basis === 'percent' ? 'percent' : 'amount', Number(input.cumulative), a.value),
    backCharges: round2(Number(input.backCharges ?? 0)),
    backChargeNote: note || undefined
  };
}

function assertSpc(c: SubcontractCertificate) {
  const problem = subcontractProblem(c);
  if (problem) throw new Error(problem);
  const done = approvedBefore(c.agreementId, c.number);
  const last = done[done.length - 1];
  if (last && c.periodEnd <= last.periodEnd) throw new Error('contracting.spc.err.periodOverlap');
}

/** Newest first; a Project Manager sees the certificates on the projects he manages. */
export function listSubcontractCertificates(actorId: string): SubcontractCertificateView[] {
  return subcontractCertificates
    .filter((c) => inScope(agreementOf(c.agreementId).projectId, actorId))
    .map(spcView)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.number - a.number);
}

/** A draft certificate on an active agreement: the work done to date and this period's back-charges. */
export function createSubcontractCertificate(
  input: SubcontractCertificateInput,
  actorId: string
): SubcontractCertificateView {
  const a = agreementOf(input.agreementId);
  assertScope(projectOf(a.projectId), actorId);
  if (a.status !== 'active') throw new Error('contracting.spc.err.agreementNotActive');
  const own = subcontractCertificates.filter((c) => c.agreementId === a.id);
  if (own.some((c) => c.status === 'draft')) throw new Error('contracting.spc.err.openExists');
  const c: SubcontractCertificate = {
    id: `spc-${nextSerial()}`,
    code: '',
    agreementId: a.id,
    // A rejected certificate leaves its number to the one that replaces it.
    number: own.filter((x) => x.status !== 'rejected').reduce((n, x) => Math.max(n, x.number), 0) + 1,
    ...entered(input, a),
    agreementValue: 0,
    retentionPercent: 0,
    advancePercent: 0,
    vatRate: 0,
    previous: { amount: 0, retention: 0, advanceRecovery: 0 },
    status: 'draft',
    createdBy: actorId,
    createdAt: now(),
    makers: [actorId],
    history: []
  };
  if (!c.backChargeNote) delete c.backChargeNote;
  snapshot(c, a);
  assertSpc(c);
  c.code = nextCode('subcontractCertificate');
  logSpc(c, 'created', actorId);
  subcontractCertificates.push(c);
  return spcView(c);
}

export function updateSubcontractCertificate(
  { id, ...input }: Omit<SubcontractCertificateInput, 'agreementId'> & { id: string },
  actorId: string
): SubcontractCertificateView {
  const c = spcOf(id);
  const a = agreementOf(c.agreementId);
  assertScope(projectOf(a.projectId), actorId);
  if (c.status !== 'draft') throw new Error('contracting.spc.err.status');
  const next: SubcontractCertificate = { ...c, ...entered(input, a) };
  snapshot(next, a);
  assertSpc(next);
  Object.assign(c, next, { makers: [...new Set([...c.makers, actorId])] });
  if (!next.backChargeNote) delete c.backChargeNote;
  logSpc(c, 'edited', actorId);
  return spcView(c);
}

/** Maker-checker: approved by someone who did not prepare or change it, with something to pay. */
export function approveSubcontractCertificate(id: string, actorId: string): SubcontractCertificateView {
  const c = spcOf(id);
  const a = agreementOf(c.agreementId);
  assertScope(projectOf(a.projectId), actorId);
  if (c.status !== 'draft') throw new Error('contracting.spc.err.status');
  if (c.makers.includes(actorId)) throw new Error('contracting.spc.err.own');
  if (a.status !== 'active') throw new Error('contracting.spc.err.agreementNotActive');
  snapshot(c, a);
  assertSpc(c);
  if (subcontractFigures(c).net <= 0) throw new Error('contracting.spc.err.nothingDue');
  Object.assign(c, { status: 'approved', approvedBy: actorId, approvedAt: now() });
  logSpc(c, 'approved', actorId);
  notify(
    'approval',
    'finance',
    {
      en: `${c.code} approved: enter the subcontractor's bill`,
      ar: `اعتُمد ${c.code}: يلزم تسجيل فاتورة مقاول الباطن`
    },
    subcontractorOf(a.subcontractorId).name,
    subcontractLink('certificate', c.id)
  );
  return spcView(c);
}

/** Returned to the project team with the reason; a new certificate replaces it. */
export function rejectSubcontractCertificate(id: string, reason: string, actorId: string): SubcontractCertificateView {
  const c = spcOf(id);
  assertScope(projectOf(agreementOf(c.agreementId).projectId), actorId);
  if (c.status !== 'draft') throw new Error('contracting.spc.err.status');
  if (c.makers.includes(actorId)) throw new Error('contracting.spc.err.own');
  const note = text(reason);
  if (note.length < 3) throw new Error('contracting.spc.err.reason');
  Object.assign(c, { status: 'rejected', rejectionReason: note });
  logSpc(c, 'rejected', actorId, note);
  notify(
    'approval',
    'projects',
    { en: `${c.code} rejected`, ar: `رُفض ${c.code}` },
    { en: note, ar: note },
    subcontractLink('certificate', c.id)
  );
  return spcView(c);
}

/**
 * Accounts enters the subcontractor's bill for an approved certificate: on its supplier account, for the total with
 * VAT, referenced by the certificate's code, due in 30 days. If that bill is voided, the certificate may be billed
 * again.
 */
export function billSubcontractCertificate(id: string, actorId: string): SubcontractCertificateView {
  const c = spcOf(id);
  const a = agreementOf(c.agreementId);
  const linked = c.billId ? bills.find((b) => b.id === c.billId) : undefined;
  const dead = !linked || Boolean(linked.voided) || linked.status === 'void';
  if (!(c.status === 'approved' || (c.status === 'billed' && dead))) throw new Error('contracting.spc.err.status');
  const supplierId = subcontractorOf(a.subcontractorId).supplierId;
  if (!supplierId) throw new Error('contracting.spc.err.noSupplier');
  const bill = createBill(
    {
      supplierId,
      projectId: a.projectId,
      reference: c.code,
      amount: subcontractFigures(c).total,
      issueDate: now(),
      dueDays: 30,
      vatTreatment: 'standard'
    },
    actorId
  );
  Object.assign(c, { status: 'billed', billId: bill.id });
  logSpc(c, 'billed', actorId, bill.code);
  return spcView(c);
}

/* ---------- Letters of guarantee ---------- */

/*
 * Letters of guarantee (خطابات الضمان), registered by Accounts as the bank issues them. The rules on status, expiry
 * and margin are in ./guarantee.ts; here, what needs the other records: the project or the tender a guarantee is for,
 * and one register entry per bank reference.
 */

const guaranteeLink = (id: string) => `/contracting/guarantees?open=${encodeURIComponent(id)}`;

/** The opportunities a bid bond is issued for: tenders being priced, submitted or negotiated. */
const TENDER_STAGES: DealStage[] = ['quotePrep', 'quoteSent', 'negotiation'];

const guaranteeOf = (id: string) =>
  must(
    guarantees.find((g) => g.id === id),
    'Guarantee'
  );

/** The engine's today: the business day of its clock, a moment of the past while the demo records are made. */
const engineToday = () => dayOf(now());

function guaranteeView(g: Guarantee): GuaranteeView {
  const project = g.projectId ? projects.find((p) => p.id === g.projectId) : undefined;
  const deal = g.dealId ? deals.find((d) => d.id === g.dealId) : undefined;
  return {
    ...g,
    ...guaranteeState(g, engineToday()),
    ...(project ? { project: { code: project.code, title: project.title } } : {}),
    ...(deal ? { deal: { code: deal.code, title: deal.title } } : {})
  };
}

/** Latest issued first. A Project Manager sees the guarantees of the projects he manages (no bid bonds). */
export function listGuarantees(actorId: string): GuaranteeView[] {
  return guarantees
    .filter((g) => (g.projectId ? inScope(g.projectId, actorId) : !isProjectManager(actorId)))
    .map(guaranteeView)
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.code.localeCompare(a.code));
}

/** The open tenders a bid bond may be registered for. */
export const listTenders = (): TenderOption[] =>
  deals
    .filter((d) => TENDER_STAGES.includes(d.stage) && !d.migrated)
    .map((d) => ({ id: d.id, code: d.code, title: d.title, clientId: d.clientId }));

function cleanGuarantee(input: GuaranteeInput): GuaranteeInput {
  const projectId = text(input.projectId);
  const dealId = text(input.dealId);
  const notes = text(input.notes);
  return {
    kind: input.kind,
    bankName: text(input.bankName),
    bankReference: text(input.bankReference),
    beneficiary: text(input.beneficiary),
    ...(projectId ? { projectId } : {}),
    ...(dealId ? { dealId } : {}),
    amount: round2(Number(input.amount)),
    issueDate: text(input.issueDate),
    expiryDate: text(input.expiryDate),
    marginPercent: Number(input.marginPercent),
    ...(notes ? { notes } : {})
  };
}

const bankKey = (g: Pick<Guarantee, 'bankName' | 'bankReference'>) =>
  `${g.bankName.trim()}|${g.bankReference.trim()}`.toLowerCase();

/** Accounts registers a guarantee the bank has issued; each bank reference once. */
export function registerGuarantee(input: GuaranteeInput, actorId: string): GuaranteeView {
  const details = cleanGuarantee(input);
  const problem = guaranteeProblem(details, engineToday());
  if (problem) throw new Error(problem);
  if (details.projectId) projectOf(details.projectId);
  if (details.dealId)
    must(
      deals.find((d) => d.id === details.dealId),
      'Opportunity'
    );
  if (guarantees.some((g) => bankKey(g) === bankKey(details))) throw new Error('contracting.lg.err.duplicate');
  const record: Guarantee = {
    ...details,
    id: `lg-${nextSerial()}`,
    code: nextCode('guarantee'),
    status: 'active',
    extensions: [],
    createdBy: actorId,
    createdAt: now()
  };
  guarantees.push(record);
  return guaranteeView(record);
}

/** The bank's amendment to a later expiry, kept in the guarantee's extensions. */
export function extendGuarantee({ id, expiryDate, note }: GuaranteeExtendInput, actorId: string): GuaranteeView {
  const g = guaranteeOf(id);
  const to = text(expiryDate);
  const problem = extensionProblem(g, to);
  if (problem) throw new Error(problem);
  const why = text(note);
  g.extensions.push({ from: g.expiryDate, to, by: actorId, at: now(), ...(why ? { note: why } : {}) });
  g.expiryDate = to;
  return guaranteeView(g);
}

/** Handed back by the beneficiary (or released by the bank): the margin comes back. */
export function releaseGuarantee({ id, date, note }: GuaranteeReleaseInput, actorId: string): GuaranteeView {
  const g = guaranteeOf(id);
  const day = text(date);
  const problem = releaseProblem(g, day, engineToday());
  if (problem) throw new Error(problem);
  const why = text(note);
  g.status = 'released';
  g.release = { date: day, by: actorId, at: now(), ...(why ? { note: why } : {}) };
  return guaranteeView(g);
}

/** Called by the beneficiary and paid out by the bank: management hears of it at once. */
export function claimGuarantee({ id, amount, date, note }: GuaranteeClaimInput, actorId: string): GuaranteeView {
  const g = guaranteeOf(id);
  const paid = round2(Number(amount));
  const day = text(date);
  const problem = claimProblem(g, paid, day, engineToday());
  if (problem) throw new Error(problem);
  const why = text(note);
  g.status = 'claimed';
  g.claim = { amount: paid, date: day, by: actorId, at: now(), ...(why ? { note: why } : {}) };
  const figure = paid.toLocaleString('en-US', { maximumFractionDigits: 2 });
  notify(
    'payment',
    'management',
    { en: `${g.code} claimed by ${g.beneficiary}`, ar: `تسييل ${g.code} لصالح ${g.beneficiary}` },
    { en: `AED ${figure} paid out by ${g.bankName}`, ar: `صرف ${g.bankName} مبلغ ${figure} درهم` },
    guaranteeLink(g.id)
  );
  return guaranteeView(g);
}

/** Withdrawn before it was used (issued in error, or the tender was not submitted), with the reason. */
export function cancelGuarantee({ id, reason }: GuaranteeCancelInput, actorId: string): GuaranteeView {
  const g = guaranteeOf(id);
  if (g.status !== 'active') throw new Error('contracting.lg.err.notActive');
  const why = text(reason);
  if (why.length < 3) throw new Error('contracting.lg.err.reason');
  g.status = 'cancelled';
  g.cancellation = { by: actorId, at: now(), reason: why };
  return guaranteeView(g);
}

/* ---------- Demo records ---------- */

/*
 * The demo records of the Contracting module, made through the engine's own steps (as the Accounts seed does), so
 * they obey every rule and carry a believable history. Projects and suppliers are picked by what they are, not by
 * name or id: the seed data around them is free to change. Dates are relative to today, in the business time zone.
 */

const TECHNICAL_MANAGER = 'emp-11';
const ACCOUNTANT = 'emp-13';
const GM = 'emp-2';
const PROCUREMENT_MANAGER = 'emp-46';

/** An instant on a business day at an hour of Dubai time (UTC+4, no daylight saving). */
const at = (day: string, hour: number) => `${day}T${String(hour - 4).padStart(2, '0')}:00:00.000Z`;

/** Runs one step at a moment of the past, so the records carry the dates they would have had. */
function step<T>(when: string, run: () => T): T {
  setClock(when);
  return run();
}

/** The demo's calendar and the two running projects its stories are told on. */
interface Demo {
  today: string;
  /** The end of the month certified most recently. */
  last: string;
  /** The end of the month before it. */
  before: string;
  first?: Project;
  second?: Project;
}

function demo(): Demo {
  const today = businessToday();
  // Last month once the consultant has had ten days on it, else the month before.
  const last = monthEnd(today, Number(today.slice(8, 10)) >= 10 ? -1 : -2);
  const before = monthEnd(last, -1);
  const running = projects
    .filter(
      (p) => ['execution', 'testing'].includes(p.status) && p.boqItems.length > 0 && certificateTerms(p).length > 0
    )
    .sort(
      (x, y) =>
        Number(x.status !== 'execution') - Number(y.status !== 'execution') || x.startDate.localeCompare(y.startDate)
    );
  const first = running.find((p) => dayOf(p.startDate) < addDays(before, -14));
  const second = running.find((p) => p !== first && dayOf(p.startDate) < addDays(last, -14));
  return { today, last, before, first, second };
}

/**
 * The quantities a project's certificates claim: a share of the approved site progress (a third of each line when
 * none is recorded), scaled down so what is certified fits in what is left to bill on the payment schedule.
 */
function claims(project: Project) {
  const rows = new Map(boqBillingStatus(project, []).map((r) => [r.id, r]));
  const lines = project.boqItems.map((item) => {
    const row = rows.get(item.id);
    const approved = row?.approvedQty ?? item.qty;
    const progress = progressQty(item, project.progressSubmissions, project.areas);
    return { id: item.id, qty: Math.min(approved, progress > 0 ? progress : approved / 3), rate: row?.unitRate ?? 0 };
  });
  const advance = projectAdvance(project.value, project.paymentTerms);
  const kept = 1 - (DEFAULT_RETENTION_PERCENT + defaultRecoveryPercent(advance, project.value)) / 100;
  const net = lines.reduce((s, l) => s + l.qty * l.rate, 0) * kept;
  const room = certificateTerms(project).reduce((s, [, term]) => s + term.net, 0);
  if (!(net > 0) || !(room > 0)) return undefined;
  const scale = Math.min(1, (0.8 * room) / net);
  return (share: number): IpcUpdateInput['lines'] =>
    lines.map((l) => ({ boqItemId: l.id, cumulativeQty: round2(l.qty * share * scale) }));
}

/** A draft for the period with its measured quantities. */
function prepare(
  project: Project,
  period: [string, string],
  lines: IpcUpdateInput['lines'],
  deductions: IpcDeduction[] = []
) {
  const [periodFrom, periodTo] = period;
  const ipc = createIpc({ projectId: project.id, periodFrom, periodTo }, project.pmId);
  const { retentionPercent, advanceRecoveryPercent } = ipc;
  return updateIpc(
    { id: ipc.id, periodFrom, periodTo, retentionPercent, advanceRecoveryPercent, lines, deductions },
    project.pmId
  );
}

const reference = (project: Project, number: number) => `PC-${String(number).padStart(2, '0')}/${project.code}`;

/**
 * Payment certificates: the first project has its No. 1 certified slightly below the claim (so No. 2 claims the
 * rest again) and invoiced, No. 2 certified and waiting for Accounts, and No. 3 being prepared; the second project
 * has its No. 1 with the consultant.
 */
function seedCertificates({ today, last, before, first, second }: Demo) {
  const firstClaims = first && claims(first);
  if (first && firstClaims) {
    const one = step(at(addDays(before, 1), 9), () =>
      prepare(first, [dayOf(first.startDate), before], firstClaims(0.5))
    );
    const sent = step(at(addDays(before, 2), 11), () => submitIpc(one.id, first.pmId));
    step(at(addDays(before, 18), 12), () =>
      certifyIpc(
        {
          id: one.id,
          consultantReference: reference(first, 1),
          certifiedNet: round2(sent.figures.due * 0.97),
          certifiedOn: addDays(before, 18)
        },
        TECHNICAL_MANAGER
      )
    );
    try {
      const invoiced = step(at(addDays(before, 20), 10), () => invoiceIpc(one.id, ACCOUNTANT));
      invoiced.invoices.forEach((invoice) =>
        step(at(addDays(before, 21), 9), () => decideInvoice(invoice.id, true, GM))
      );
    } catch {
      // A credit hold on the client, say: the certificate stays certified, waiting for Accounts.
    }

    const two = step(at(addDays(last, 1), 9), () =>
      prepare(first, [addDays(before, 1), last], firstClaims(0.85), [
        { label: 'Temporary water and power supplied by the client', amount: 750 }
      ])
    );
    const due = step(at(addDays(last, 2), 11), () => submitIpc(two.id, first.pmId)).figures.due;
    step(at(addDays(last, 8), 12), () =>
      certifyIpc(
        { id: two.id, consultantReference: reference(first, 2), certifiedNet: due, certifiedOn: addDays(last, 8) },
        TECHNICAL_MANAGER
      )
    );
  }

  const secondClaims = second && claims(second);
  if (second && secondClaims) {
    const one = step(at(addDays(last, 2), 10), () =>
      prepare(second, [dayOf(second.startDate), last], secondClaims(0.6))
    );
    step(at(addDays(last, 3), 10), () => submitIpc(one.id, second.pmId));
  }

  if (first && firstClaims) {
    const next = addDays(last, 1);
    step(at(addDays(today, -1), 15), () => prepare(first, [next, monthEnd(next)], firstClaims(1)));
  }
}

/** Fictional firms, one per trade package; the gypsum firm's licence and the waterproofer's insurance run out soon. */
const demoSubcontractors = (today: string, mepSupplierId?: string): SubcontractorInput[] => [
  {
    name: { en: 'Bayt Al Qalib Formwork & Steel Fixing LLC', ar: 'بيت القالب للشدات وتركيب الحديد ذ.م.م' },
    trades: ['concrete'],
    contactPerson: 'Rajesh Nair',
    phone: '+971 50 418 2270',
    email: 'projects@baytalqalib.ae',
    licenceNo: 'CN-2041187',
    licenceExpiry: addDays(today, 410),
    insuranceExpiry: addDays(today, 190),
    rating: 4,
    status: 'active'
  },
  {
    name: { en: 'Sahil Seal Waterproofing Contracting', ar: 'ساحل سيل لمقاولات العزل' },
    trades: ['waterproofing'],
    contactPerson: 'Omar Haddad',
    phone: '+971 55 302 7714',
    email: 'ops@sahilseal.ae',
    licenceNo: 'CN-1873320',
    licenceExpiry: addDays(today, 300),
    insuranceExpiry: addDays(today, 24),
    rating: 4,
    status: 'active'
  },
  {
    name: { en: 'Lumina Aluminium & Glazing LLC', ar: 'لومينا للألمنيوم والزجاج ذ.م.م' },
    trades: ['joinery'],
    contactPerson: 'Bilal Qureshi',
    phone: '+971 52 611 4098',
    email: 'tenders@luminaglazing.ae',
    licenceNo: 'CN-2290415',
    licenceExpiry: addDays(today, 520),
    insuranceExpiry: addDays(today, 175),
    rating: 5,
    status: 'active'
  },
  {
    name: { en: 'Saqf Gypsum & False Ceilings', ar: 'سقف للجبس والأسقف المعلقة' },
    trades: ['finishes'],
    contactPerson: 'Sameer Khoury',
    phone: '+971 56 980 3316',
    email: 'info@saqfgypsum.ae',
    licenceNo: 'CN-1655902',
    licenceExpiry: addDays(today, 12),
    insuranceExpiry: addDays(today, 150),
    rating: 3,
    status: 'active'
  },
  {
    name: { en: 'Tayar MEP Contracting LLC', ar: 'تيار لمقاولات الأعمال الكهروميكانيكية ذ.م.م' },
    trades: ['electrical', 'plumbing', 'hvac', 'fireSafety'],
    contactPerson: 'Anil Menon',
    phone: '+971 50 774 6021',
    email: 'commercial@tayarmep.ae',
    licenceNo: 'CN-2118764',
    licenceExpiry: addDays(today, 430),
    insuranceExpiry: addDays(today, 260),
    rating: 4,
    status: 'active',
    ...(mepSupplierId ? { supplierId: mepSupplierId } : {})
  }
];

/** A share of the project's value, in whole thousands. */
const shareOf = (project: Project, share: number) => Math.round((project.value * share) / 1000) * 1000;

/**
 * Subcontractors: five firms; on the first project an MEP agreement with its No. 1 billed and No. 2 approved,
 * waiting for Accounts, and a formwork agreement with its No. 1 being prepared; on the second project a
 * waterproofing agreement whose No. 1 was rejected, and a glazing agreement not signed yet.
 */
function seedSubcontracting({ today, last, before, first, second }: Demo) {
  const aed = suppliers.filter((s) => s.status === 'active' && (s.currency ?? 'AED') === 'AED');
  const mepTrades: string[] = ['electrical', 'plumbing', 'hvac'];
  const supplier = aed.find((s) => s.categories.some((c) => mepTrades.includes(c))) ?? aed[0];
  const starts = [first, second].flatMap((p) => (p ? [dayOf(p.startDate)] : [])).sort();
  const registered = addDays(starts[0] ?? before, -21);
  const [formwork, waterproofing, glazing, , mep] = demoSubcontractors(today, supplier?.id).map((s) =>
    step(at(registered, 10), () => createSubcontractor(s, PROCUREMENT_MANAGER))
  );

  /** An agreement drafted on `drafted`, signed `signed` days later unless undefined. */
  const agreement = (
    project: Project,
    terms: Pick<SubcontractInput, 'subcontractorId' | 'scope' | 'trades' | 'advancePercent'> & { share: number },
    drafted: string,
    signedAfter?: number
  ) => {
    const { share, ...rest } = terms;
    const start = addDays(drafted, 7);
    const made = step(at(drafted, 9), () =>
      createSubcontract(
        {
          ...rest,
          projectId: project.id,
          value: shareOf(project, share),
          retentionPercent: 10,
          startDate: start,
          endDate: addDays(start, 300)
        },
        project.pmId
      )
    );
    if (signedAfter === undefined) return made;
    return step(at(addDays(drafted, signedAfter), 11), () =>
      setSubcontractStatus({ id: made.id, status: 'active' }, project.pmId)
    );
  };

  if (first) {
    const started = dayOf(first.startDate);
    const frame = agreement(
      first,
      {
        subcontractorId: formwork.id,
        scope: 'Formwork, shuttering and steel fixing for the substructure and the frame',
        trades: ['concrete'],
        advancePercent: 0,
        share: 0.15
      },
      addDays(started, 2),
      3
    );
    const services = agreement(
      first,
      {
        subcontractorId: mep.id,
        scope: 'Electrical, plumbing and HVAC installation, testing and commissioning',
        trades: ['electrical', 'plumbing', 'hvac'],
        advancePercent: 10,
        share: 0.12
      },
      addDays(started, 4),
      5
    );
    const one = step(at(addDays(before, 3), 10), () =>
      createSubcontractCertificate(
        { agreementId: services.id, periodEnd: before, basis: 'percent', cumulative: 25, backCharges: 0 },
        first.pmId
      )
    );
    step(at(addDays(before, 5), 12), () => approveSubcontractCertificate(one.id, TECHNICAL_MANAGER));
    try {
      step(at(addDays(before, 8), 10), () => billSubcontractCertificate(one.id, ACCOUNTANT));
    } catch {
      // No supplier account to bill (none invoicing in AED in the data): it stays approved, waiting for Accounts.
    }
    const two = step(at(addDays(last, 3), 10), () =>
      createSubcontractCertificate(
        {
          agreementId: services.id,
          periodEnd: last,
          basis: 'percent',
          cumulative: 40,
          backCharges: 1_200,
          backChargeNote: 'Scaffolding hire charged to the subcontractor'
        },
        first.pmId
      )
    );
    step(at(addDays(last, 6), 12), () => approveSubcontractCertificate(two.id, TECHNICAL_MANAGER));
    step(at(addDays(today, -2), 14), () =>
      createSubcontractCertificate(
        { agreementId: frame.id, periodEnd: last, basis: 'percent', cumulative: 30, backCharges: 0 },
        first.pmId
      )
    );
  }

  if (second) {
    const membrane = agreement(
      second,
      {
        subcontractorId: waterproofing.id,
        scope: 'Waterproofing of the basement, the wet areas and the roof',
        trades: ['waterproofing'],
        advancePercent: 0,
        share: 0.04
      },
      addDays(dayOf(second.startDate), 10),
      2
    );
    const claim = step(at(addDays(last, 4), 10), () =>
      createSubcontractCertificate(
        { agreementId: membrane.id, periodEnd: last, basis: 'percent', cumulative: 50, backCharges: 0 },
        second.pmId
      )
    );
    step(at(addDays(last, 7), 12), () =>
      rejectSubcontractCertificate(
        claim.id,
        'Roof membrane not flood-tested yet: resubmit after the test',
        TECHNICAL_MANAGER
      )
    );
    agreement(
      second,
      {
        subcontractorId: glazing.id,
        scope: 'Aluminium windows and doors, curtain wall and glazing',
        trades: ['joinery'],
        advancePercent: 15,
        share: 0.08
      },
      addDays(today, -5)
    );
  }
}

/**
 * Letters of guarantee: the first project's performance bond and its advance payment guarantee (extended once, running
 * out within the month); the second project's performance bond; a retention guarantee on a project handed over this
 * year; a bid bond for a tender still open, and one for a lost tender, handed back by the client.
 */
function seedGuarantees({ today, first, second }: Demo) {
  const [crescent, murjan, meridian] = ['Gulf Crescent Bank', 'Al Murjan Bank', 'Emirates Meridian Bank'];
  const beneficiary = (clientId: string) => clientById[clientId]?.name.en ?? '';
  const thousands = (n: number) => Math.max(1_000, Math.round(n / 1_000) * 1_000);
  const register = (input: GuaranteeInput) => step(at(input.issueDate, 11), () => registerGuarantee(input, ACCOUNTANT));
  const bond = (project: Project, bankName: string, bankReference: string, issueDate: string) =>
    register({
      kind: 'performance',
      bankName,
      bankReference,
      beneficiary: beneficiary(project.clientId),
      projectId: project.id,
      amount: thousands(project.value * 0.1),
      issueDate,
      // Kept for the defects liability period after completion.
      expiryDate: addDays(dayOf(project.endDate), 365),
      marginPercent: 10,
      notes: '10% of the contract value, until the end of the defects liability period'
    });

  if (first) {
    const issued = addDays(dayOf(first.startDate), -5);
    bond(first, crescent, 'GCB/LG/26/01184', issued);
    const advance = projectAdvance(first.value, first.paymentTerms) || first.value * 0.1;
    const lapse = addDays(today, -10);
    if (lapse > addDays(issued, 30)) {
      const apg = register({
        kind: 'advancePayment',
        bankName: crescent,
        bankReference: 'GCB/LG/26/01185',
        beneficiary: beneficiary(first.clientId),
        projectId: first.id,
        amount: thousands(advance),
        issueDate: issued,
        expiryDate: lapse,
        marginPercent: 10,
        notes: 'Equal to the advance payment; reduces as the advance is recovered through the payment certificates'
      });
      step(at(addDays(today, -24), 12), () =>
        extendGuarantee(
          {
            id: apg.id,
            expiryDate: addDays(today, 20),
            note: 'Advance not fully recovered yet: extended at the client’s request'
          },
          ACCOUNTANT
        )
      );
    }
  }
  if (second) bond(second, murjan, 'AMB-PG-2026-0457', addDays(dayOf(second.startDate), -7));

  // A retention guarantee releases the retention money of a project handed over this year.
  const handed = projects.find((p) => {
    const since = daysBetween(dayOf(p.endDate), today);
    return p.status === 'completed' && since >= 30 && since <= 300;
  });
  if (handed) {
    const issued = addDays(dayOf(handed.endDate), 14);
    register({
      kind: 'retention',
      bankName: meridian,
      bankReference: 'EMB-RTG-26-0093',
      beneficiary: beneficiary(handed.clientId),
      projectId: handed.id,
      amount: thousands(handed.value * 0.05),
      issueDate: issued,
      expiryDate: addDays(issued, 365),
      marginPercent: 15,
      notes: 'In place of the 5% retention held, released by the client against it'
    });
  }

  // Bid bonds go with the larger tenders (developers and companies), not a private villa.
  const largest = (list: typeof deals) => [...list].sort((x, y) => y.value - x.value)[0];
  const tender = largest(deals.filter((d) => TENDER_STAGES.includes(d.stage) && !d.migrated));
  if (tender)
    register({
      kind: 'bidBond',
      bankName: murjan,
      bankReference: 'AMB-BB-2026-0812',
      beneficiary: beneficiary(tender.clientId),
      dealId: tender.id,
      amount: thousands(tender.value * 0.02),
      issueDate: addDays(today, -21),
      expiryDate: addDays(today, 69),
      marginPercent: 100,
      notes: 'Tender bond: 2% of the tender price, valid 90 days from submission'
    });
  const lost = largest(deals.filter((d) => d.stage === 'lost' && !d.migrated));
  if (lost) {
    const issued = addDays(today, -120);
    const bid = register({
      kind: 'bidBond',
      bankName: crescent,
      bankReference: 'GCB/BB/26/00731',
      beneficiary: beneficiary(lost.clientId),
      dealId: lost.id,
      amount: thousands(lost.value * 0.02),
      issueDate: issued,
      expiryDate: addDays(issued, 90),
      marginPercent: 100
    });
    step(at(addDays(today, -45), 10), () =>
      releaseGuarantee(
        { id: bid.id, date: addDays(today, -46), note: 'Returned by the client: the tender went to another bidder' },
        ACCOUNTANT
      )
    );
  }
}

setSeeding(true);
try {
  const story = demo();
  for (const seed of [seedCertificates, seedSubcontracting, seedGuarantees]) {
    try {
      seed(story);
    } catch (error) {
      // The demo records are a convenience: a seed that no longer fits the data around it never stops the app (the
      // engine tests check that it still makes them).
      console.warn(`Contracting demo records not seeded (${seed.name}):`, error);
    }
  }
} finally {
  setClock(null);
  setSeeding(false);
}
