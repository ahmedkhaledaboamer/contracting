import type { RoleId } from '../../../types/domain';
import type { VatTreatment, Invoice, CreditNote, InvoiceWriteOff } from '../../../types/backoffice';
import { payments } from '../../../data/finance';
import { clientById } from '../../../data/clients';
import { nextCode, automationSettings } from '../../../data/settings';
import { issued, creditRoom, openBalance, retentionUnreleased, isDisputed } from '../../../utils/finance';
import { nextSerial, must } from '../../engineUtils';
import {
  invoiceById,
  vatRateFor,
  round2,
  pendingOn,
  now,
  notify,
  invoiceLink,
  settleStatus,
  syncReceived
} from './shared';
import { reopenTerm } from './invoices';

export interface InvoiceUpdateInput {
  id: string;
  /** yyyy-mm-dd, not before the issue date. */
  dueDate: string;
  vatTreatment: VatTreatment;
}

/** A draft invoice (awaiting approval) can still be corrected: due date and VAT treatment. It posts nothing yet. */
export function updateInvoice({ id, dueDate, vatTreatment }: InvoiceUpdateInput, actorId?: string): Invoice {
  const inv = invoiceById(id);
  if (inv.status !== 'pendingApproval') throw new Error('finance.inv.notDraft');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('validation.invalid');
  if (dueDate < inv.issueDate.slice(0, 10)) throw new Error('finance.inv.dueBeforeIssue');
  const vatRate = vatTreatment === 'standard' ? vatRateFor(clientById[inv.clientId].country) : 0;
  const vat = round2((inv.net * vatRate) / 100);
  Object.assign(inv, {
    vatTreatment,
    vatRate,
    vat,
    total: round2(inv.net + vat),
    dueDate: new Date(`${dueDate}T12:00:00Z`).toISOString(),
    ...(actorId ? { editedBy: [...new Set([...(inv.editedBy ?? []), actorId])] } : {})
  });
  return inv;
}

export interface CreditNoteInput {
  id: string;
  /** Amount credited, VAT included. */
  amount: number;
  reason: string;
}

/**
 * A credit note against an issued invoice (FIN-06 maker-checker): it is raised waiting for approval and takes effect
 * only when someone other than its maker approves it. It never takes the balance below what was already paid, is
 * waiting to be verified or is already credited and waiting.
 */
export function issueCreditNote({ id, amount, reason }: CreditNoteInput, actorId: string): Invoice {
  const inv = invoiceById(id);
  if (!issued(inv)) throw new Error('finance.cn.notIssued');
  if (!reason.trim()) throw new Error('finance.cn.reasonRequired');
  const total = round2(amount);
  // SAL-02: it may pass what is open, even on a paid invoice; the excess becomes the customer's credit, refunded from the receipt.
  const room = creditRoom(inv, pendingOn(inv.id));
  if (!(total > 0)) throw new Error('finance.cn.invalidAmount');
  if (total > room) throw new Error('finance.cn.tooMuch');
  const vat = round2((total * inv.vatRate) / (100 + inv.vatRate));
  const note: CreditNote = {
    id: `cn-${nextSerial()}`,
    code: nextCode('creditNote'),
    date: now(),
    net: round2(total - vat),
    vat,
    total,
    reason: reason.trim(),
    by: actorId,
    status: 'pendingApproval'
  };
  inv.creditNotes = [...(inv.creditNotes ?? []), note];
  notify(
    'approval',
    'finance',
    {
      en: `Credit note ${note.code} on ${inv.code} waits for approval`,
      ar: `إشعار دائن ${note.code} على ${inv.code} بانتظار الاعتماد`
    },
    clientById[inv.clientId].name,
    invoiceLink(inv.id)
  );
  return inv;
}

export interface CreditRequestInput {
  id: string;
  /** VAT included. */
  amount: number;
  reason: string;
}

/** SAL-02: Sales asks Accounts for a credit note on a client's invoice; nothing changes until they answer. */
export function requestCreditNote({ id, amount, reason }: CreditRequestInput, actorId: string): Invoice {
  const inv = invoiceById(id);
  if (!issued(inv)) throw new Error('finance.cn.notIssued');
  if (!reason.trim()) throw new Error('finance.cn.reasonRequired');
  const total = round2(amount);
  if (!(total > 0) || total > inv.total) throw new Error('finance.cn.invalidAmount');
  if (inv.creditRequests?.some((r) => r.status === 'pending')) throw new Error('finance.cn.requested');
  inv.creditRequests = [
    ...(inv.creditRequests ?? []),
    { id: `cr-${nextSerial()}`, by: actorId, at: now(), amount: total, reason: reason.trim(), status: 'pending' }
  ];
  notify(
    'approval',
    'finance',
    { en: `Credit note asked for on ${inv.code}`, ar: `طلب إشعار دائن على ${inv.code}` },
    { en: reason.trim(), ar: reason.trim() },
    invoiceLink(inv.id)
  );
  return inv;
}

export interface CreditRequestAnswer {
  id: string;
  requestId: string;
  accept: boolean;
  note?: string;
}

/** Accounts issue the credit note (which waits for its own approval), or refuse with the reason. */
export function answerCreditRequest({ id, requestId, accept, note }: CreditRequestAnswer, actorId: string): Invoice {
  const inv = invoiceById(id);
  const request = must(
    inv.creditRequests?.find((r) => r.id === requestId),
    'Credit request'
  );
  if (request.status !== 'pending') throw new Error('proc.rules.alreadyDecided');
  if (request.by === actorId) throw new Error('finance.blocked.ownRequest');
  if (!accept && (note ?? '').trim().length < 3) throw new Error('validation.rejectReason');
  if (accept) {
    const notes = issueCreditNote({ id, amount: request.amount, reason: request.reason }, actorId).creditNotes ?? [];
    request.noteId = notes[notes.length - 1]?.id;
  }
  Object.assign(request, {
    status: accept ? 'issued' : 'refused',
    decidedBy: actorId,
    decidedAt: now(),
    ...(note?.trim() ? { note: note.trim() } : {})
  });
  return inv;
}

export interface CreditNoteDecision {
  id: string;
  noteId: string;
  approve: boolean;
}

/**
 * Approves or rejects a credit note waiting on an invoice. Its maker never decides it. Approved, it lowers the
 * invoice (net, VAT and total) and the ledger posts the sale reversal; rejected, nothing changes.
 */
export function decideCreditNote({ id, noteId, approve }: CreditNoteDecision, actorId: string, role?: RoleId): Invoice {
  const inv = invoiceById(id);
  const note = must(
    inv.creditNotes?.find((c) => c.id === noteId),
    'Credit note'
  );
  if (note.status !== 'pendingApproval') throw new Error('finance.cn.notPending');
  if (note.by === actorId) throw new Error('finance.blocked.ownRequest');
  if (approve) {
    if (!issued(inv)) throw new Error('finance.cn.notIssued');
    // SAL-02: a large credit note is the GM's (or CEO's) to approve, above the Settings › Automation limit (0: off).
    const limit = automationSettings.creditNoteGmAbove;
    if (limit > 0 && note.total > limit && role !== 'gm' && role !== 'ceo') throw new Error('finance.cn.needsGm');
    const waiting = payments
      .filter((p) => p.invoiceId === inv.id && p.status === 'pending')
      .reduce((s, p) => s + p.amount, 0);
    if (note.total > creditRoom(inv, waiting)) throw new Error('finance.cn.tooMuch');
    // What goes past the open balance was paid already: it stays as the customer's credit until refunded.
    note.customerCredit = round2(Math.max(0, note.total - Math.max(0, openBalance(inv) - waiting)));
    inv.net = round2(inv.net - note.net);
    inv.vat = round2(inv.vat - note.vat);
    inv.total = round2(inv.total - note.total);
  }
  Object.assign(note, { status: approve ? 'approved' : 'rejected', decidedBy: actorId, decidedAt: now() });
  if (approve) {
    settleStatus(inv);
    syncReceived(inv.projectId);
  }
  notify(
    'payment',
    'finance',
    approve
      ? {
          en: `Credit note ${note.code} on ${inv.code} approved`,
          ar: `اعتُمد الإشعار الدائن ${note.code} على ${inv.code}`
        }
      : {
          en: `Credit note ${note.code} on ${inv.code} rejected`,
          ar: `رُفض الإشعار الدائن ${note.code} على ${inv.code}`
        },
    clientById[inv.clientId].name,
    invoiceLink(inv.id)
  );
  return inv;
}

/**
 * Accounts voids an issued invoice raised in error (FIN-04): only while nothing was received or is waiting to be
 * verified on it, and no credit note waits. The invoice keeps its figures and history, the ledger reverses its
 * posting (and its credit notes), and it no longer counts as revenue or receivable. Its milestone can be invoiced
 * again.
 */
export function voidInvoice(id: string, reason: string, actorId: string): Invoice {
  const inv = invoiceById(id);
  if (inv.status === 'void') throw new Error('finance.void.isVoid');
  if (!issued(inv)) throw new Error('finance.cn.notIssued');
  if ((reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  const receipts = payments.some(
    (p) => p.invoiceId === id && (p.status === 'pending' || p.status === 'verified' || p.status === 'refunded')
  );
  if (inv.paid > 0 || receipts) throw new Error('finance.void.hasReceipts');
  if (inv.creditNotes?.some((c) => c.status === 'pendingApproval')) throw new Error('finance.void.pendingCredit');
  if (inv.writeOff && inv.writeOff.status !== 'rejected') throw new Error('finance.wo.exists');
  inv.status = 'void';
  inv.voided = { reason: reason.trim(), by: actorId, at: now() };
  reopenTerm(inv);
  syncReceived(inv.projectId);
  notify(
    'payment',
    'finance',
    { en: `Invoice ${inv.code} voided`, ar: `أُلغيت الفاتورة ${inv.code}` },
    clientById[inv.clientId].name,
    invoiceLink(inv.id)
  );
  return inv;
}

/* ---------- retention and disputes (DASH-07) ---------- */

/** The invoice must be issued, not void, and still have something open. */
function openIssued(inv: Invoice) {
  if (!issued(inv)) throw new Error('finance.cn.notIssued');
  if (openBalance(inv) <= 0.004) throw new Error('finance.ret.settled');
}

/**
 * Accounts records the retention the client holds back on an invoice (up to 20% of its total, VAT included) and the
 * date it falls due. Until released, that part of the balance is neither due nor overdue.
 */
export function setRetention(
  input: { id: string; percent?: number; amount?: number; releaseDate: string },
  actorId: string
): Invoice {
  const inv = invoiceById(input.id);
  openIssued(inv);
  if (inv.retention?.releasedAt || inv.retention?.releases?.length) throw new Error('finance.ret.released');
  const percent = input.amount ? Math.round((input.amount / inv.total) * 100 * 10000) / 10000 : Number(input.percent);
  if (!(percent > 0 && percent <= 20)) throw new Error('finance.ret.percentRange');
  if (!input.releaseDate || input.releaseDate.slice(0, 10) < inv.issueDate.slice(0, 10))
    throw new Error('finance.ret.releaseDateInvalid');
  inv.retention = {
    percent,
    amount: round2(input.amount || (inv.total * percent) / 100),
    releaseDate: input.releaseDate.slice(0, 10),
    setBy: actorId,
    setAt: now()
  };
  settleStatus(inv);
  return inv;
}

/** The retention falls due (handover or the end of the defects period): it joins the balance the client owes now. */
export function releaseRetention(id: string, actorId: string, amount?: number): Invoice {
  const inv = invoiceById(id);
  if (!inv.retention) throw new Error('finance.ret.none');
  if (inv.retention.releasedAt) throw new Error('finance.ret.released');
  const left = retentionUnreleased(inv);
  if (amount !== undefined && !(amount >= 0.01)) throw new Error('finance.inv.amountRequired');
  if (amount !== undefined && amount - left > 0.004) throw new Error('finance.ret.tooMuch');
  const part = round2(amount ?? left);
  inv.retention.releases = [...(inv.retention.releases ?? []), { amount: part, at: now(), by: actorId }];
  if (left - part <= 0.004) Object.assign(inv.retention, { releasedAt: now(), releasedBy: actorId });
  if (inv.status !== 'paid') settleStatus(inv);
  return inv;
}

/** The client disputes an invoice: it stays receivable, shown apart in collections until the dispute is settled. */
export function raiseDispute(input: { id: string; reason: string }, actorId: string): Invoice {
  const inv = invoiceById(input.id);
  openIssued(inv);
  if (isDisputed(inv)) throw new Error('finance.dispute.open');
  if ((input.reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  inv.dispute = { reason: input.reason.trim(), raisedBy: actorId, raisedAt: now() };
  notify(
    'payment',
    'finance',
    { en: `Invoice ${inv.code} disputed`, ar: `اعتراض على الفاتورة ${inv.code}` },
    clientById[inv.clientId].name,
    invoiceLink(inv.id)
  );
  return inv;
}

/** Accounts records how a dispute was settled (a credit note, if any, is issued on its own). */
export function resolveDispute(input: { id: string; resolution: string }, actorId: string): Invoice {
  const inv = invoiceById(input.id);
  if (!isDisputed(inv)) throw new Error('finance.dispute.none');
  if ((input.resolution ?? '').trim().length < 3) throw new Error('finance.dispute.resolutionRequired');
  inv.dispute = { ...inv.dispute!, resolution: input.resolution.trim(), resolvedBy: actorId, resolvedAt: now() };
  return inv;
}

/* ---------- write-offs (FIN-06) ---------- */

/**
 * Accounts asks to write off the open balance of an invoice, or part of it, that will not be collected, with a reason. Nothing
 * changes until someone other than the requester approves it (maker-checker); a rejected request can be made again.
 */
export function requestWriteOff(input: { id: string; reason: string; amount?: number }, actorId: string): Invoice {
  const inv = invoiceById(input.id);
  openIssued(inv);
  if (inv.writeOff?.status === 'pendingApproval') throw new Error('finance.wo.pending');
  if ((input.reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  const waiting = payments.some((p) => p.invoiceId === inv.id && p.status === 'pending');
  if (waiting) throw new Error('finance.wo.receiptWaiting');
  const amount = round2(input.amount || openBalance(inv));
  if (amount < 0 || amount - openBalance(inv) > 0.004) throw new Error('finance.pay.overBalance');
  // ACC-07: a part written off before stays; this one is on top of it.
  const { earlier: before = [], ...last } = inv.writeOff ?? { status: 'rejected' as const };
  const earlier = last.status === 'approved' ? [...before, last as InvoiceWriteOff] : before;
  inv.writeOff = {
    ...(earlier.length ? { earlier } : {}),
    amount,
    reason: input.reason.trim(),
    status: 'pendingApproval',
    requestedBy: actorId,
    requestedAt: now()
  };
  notify(
    'approval',
    'finance',
    { en: `Write-off on ${inv.code} to approve`, ar: `شطب على ${inv.code} بانتظار الاعتماد` },
    clientById[inv.clientId].name,
    invoiceLink(inv.id)
  );
  return inv;
}

/**
 * Approves or rejects a waiting write-off; never its requester. Approved, the balance is settled to bad debts (the
 * sale and its VAT stay) and the invoice is written off. A receipt that came in since makes it out of date.
 */
export function decideWriteOff(input: { id: string; approve: boolean }, actorId: string): Invoice {
  const inv = invoiceById(input.id);
  const wo = inv.writeOff;
  if (!wo || wo.status !== 'pendingApproval') throw new Error('finance.wo.notPending');
  if (wo.requestedBy === actorId) throw new Error('finance.blocked.ownRequest');
  if (input.approve && wo.amount - openBalance(inv) > 0.004) throw new Error('finance.wo.balanceChanged');
  Object.assign(wo, { status: input.approve ? 'approved' : 'rejected', decidedBy: actorId, decidedAt: now() });
  if (input.approve) {
    settleStatus(inv);
    syncReceived(inv.projectId);
  }
  return inv;
}
