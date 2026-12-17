import type { Contract } from '../../../types/records';
import type { Project } from '../../../types/operations';
import type { VatTreatment, Invoice } from '../../../types/backoffice';
import { invoices } from '../../../data/finance';
import { clientById } from '../../../data/clients';
import { nextCode, financeSettings } from '../../../data/settings';
import { collectableBalance } from '../../../utils/finance';
import { must, nextSerial } from '../../engineUtils';
import { openInstallments, termIdOf, termKind, termShare } from '../../finance/installments';
import { boqBillingStatus, boqExcess } from '../../finance/boqBilling';
import { assertMayInvoice } from '../../finance/creditControl';
import { vatRateFor, projectOf, round2, now, plusDays, settleStatus, invoiceById, notify, invoiceLink } from './shared';

/* ---------- invoicing ---------- */

export interface InvoiceInput {
  projectId: string;
  termIndex: number;
  /** UAE VAT treatment; standard (5%) when not given. */
  vatTreatment?: VatTreatment;
  /** FIN-03: bills all that is left of the installment, or an amount before VAT, a percentage of it, or items. */
  basis?: 'full' | 'amount' | 'percent' | 'items';
  amount?: number;
  percent?: number;
  lines?: { boqItemId?: string; description: string; qty: number; unitPrice: number }[];
}

const openTerms = (p: Project, vatRate: number) =>
  openInstallments(
    p.value,
    p.paymentTerms,
    invoices.filter((i) => i.projectId === p.id),
    vatRate
  );

/** Billing milestones on a project that still have something to bill. */
export function unbilledTerms(p: Project): number[] {
  return [...openTerms(p, vatRateFor(clientById[p.clientId]?.country ?? 'AE')).keys()];
}

export function createInvoice(
  { projectId, termIndex, vatTreatment = 'standard', basis = 'full', ...bill }: InvoiceInput,
  createdBy?: string
): Invoice {
  const p = must(projectOf(projectId), 'Project');
  const term = must(p.paymentTerms[termIndex], 'Milestone');
  const client = clientById[p.clientId];
  const vatRate = vatTreatment === 'standard' ? vatRateFor(client.country) : 0;
  const open = openTerms(p, vatRate).get(termIndex);
  if (!open) throw new Error('finance.inv.termBilled');
  const lines =
    basis === 'items'
      ? (bill.lines ?? []).map((l) => ({
          ...(l.boqItemId ? { boqItemId: l.boqItemId } : {}),
          description: l.description.trim(),
          qty: l.qty,
          unitPrice: l.unitPrice,
          amount: round2(l.qty * l.unitPrice)
        }))
      : undefined;
  if (lines?.some((l) => !l.description || !(l.qty > 0) || !(l.unitPrice >= 0))) throw new Error('validation.invalid');
  // FIN-03-EXT-01: a BOQ line is never billed past its approved quantity or amount (change orders included).
  const excess = lines?.some((l) => l.boqItemId) ? boqExcess(boqBillingStatus(p, invoices), lines) : undefined;
  if (excess) throw new Error(excess);
  const net = {
    full: () => open.net,
    amount: () => round2(bill.amount ?? 0),
    percent: () => round2((open.net * (bill.percent ?? 0)) / 100),
    items: () => round2((lines ?? []).reduce((s, l) => s + l.amount, 0))
  }[basis]();
  if (!(net >= 0.01)) throw new Error('finance.inv.amountRequired');
  if (net - open.net > 0.004) throw new Error('finance.inv.overInstallment');
  const partial = open.net - net > 0.004;
  const vat = partial ? round2((net * vatRate) / 100) : open.vat;
  // ACC-07: credit hold, or a limit this invoice would pass, waits for the GM's override (used up here).
  assertMayInvoice(p.clientId, round2(net + vat), `an invoice of project ${p.code}`, createdBy);
  const issueDate = now();
  const invoice: Invoice = {
    id: `inv-${nextSerial()}`,
    // FIN-02: the official number is given when it is issued.
    code: nextCode('invoiceDraft'),
    projectId,
    termId: termIdOf(term, termIndex),
    clientId: p.clientId,
    kind: termKind(p.paymentTerms, termIndex),
    label: term.label,
    currency: p.currency,
    net,
    vatTreatment,
    vatRate,
    vat,
    total: round2(net + vat),
    paid: 0,
    status: 'pendingApproval',
    issueDate,
    // ACC-07: the customer's own payment terms, else Settings › Finance.
    dueDate: plusDays(issueDate, clientById[p.clientId]?.paymentTermsDays ?? financeSettings.invoiceDueDays),
    createdBy,
    ...(partial ? { partial } : {}),
    ...(lines ? { lines } : {})
  };
  invoices.unshift(invoice);
  return invoice;
}

/** Maker-checker: whoever raised or corrected the draft cannot approve it (automatic invoices have no maker). */
export function decideInvoice(id: string, approve: boolean, actorId?: string): Invoice {
  const inv = must(
    invoices.find((i) => i.id === id),
    'Invoice'
  );
  if (inv.status !== 'pendingApproval') throw new Error('Already decided');
  if (actorId && (inv.createdBy === actorId || inv.editedBy?.includes(actorId)))
    throw new Error('finance.blocked.ownRequest');
  Object.assign(inv, { decidedBy: actorId, decidedAt: now() });
  if (approve) issueInvoice(inv);
  else if (inv.proformaCode) {
    // The proforma stands as it was: the customer may still pay on it.
    Object.assign(inv, { status: 'proforma', code: inv.proformaCode, proformaCode: undefined });
  } else {
    inv.status = 'rejected';
    reopenTerm(inv);
  }
  return inv;
}

/** An approved draft becomes the official invoice: its number, today's date, and the document kept as issued (FIN-02, FIN-05). */
export function issueInvoice(inv: Invoice, at: string = now()) {
  inv.code = nextCode('invoice');
  inv.issueDate = at;
  if (inv.dueDate < at) inv.dueDate = at;
  inv.status = 'sent';
  settleStatus(inv);
  const client = clientById[inv.clientId];
  inv.original = {
    code: inv.code,
    issueDate: at,
    net: inv.net,
    vatRate: inv.vatRate,
    vat: inv.vat,
    total: inv.total,
    lines: inv.lines,
    customer: { name: client.name, trn: client.trn, address: client.address }
  };
}

/** FIN-03: an invoice that is no more frees its part of the installment, even when another one had billed the last of it. */
export function reopenTerm(inv: Invoice) {
  if (!inv.projectId || !inv.termId) return;
  invoices
    .filter(
      (i) =>
        i.id !== inv.id &&
        i.projectId === inv.projectId &&
        i.termId === inv.termId &&
        i.status !== 'rejected' &&
        i.status !== 'void'
    )
    .forEach((i) => {
      i.partial = true;
    });
}

/**
 * FIN-01: Accounts asks for the tax invoice of a proforma. The same record becomes a draft waiting for approval, so
 * nothing is billed twice; it takes its official number and posts only once someone else approves it.
 */
export function requestTaxInvoice(id: string, actorId: string): Invoice {
  const inv = invoiceById(id);
  if (inv.status !== 'proforma') throw new Error('finance.inv.notProforma');
  // ACC-07: credit hold, or a limit this invoice would pass, waits for the GM's override (used up here).
  assertMayInvoice(inv.clientId, inv.total, `the tax invoice of ${inv.code}`, actorId);
  Object.assign(inv, {
    status: 'pendingApproval',
    proformaCode: inv.code,
    code: nextCode('invoiceDraft'),
    createdBy: actorId,
    editedBy: undefined
  });
  return inv;
}

/**
 * The first-installment proforma, raised from the contract as soon as every page is signed, before any project
 * exists: a request for payment only, until Accounts issues its tax invoice (FIN-01). Registering the project later
 * links it to that project. Calling it twice returns the same record.
 */
export function createContractInvoice(contract: Contract): Invoice {
  const existing = invoices.find((i) => i.contractId === contract.id && i.kind === 'advance');
  if (existing) return existing;
  const term = must(contract.milestones[0], 'Milestone');
  const client = clientById[contract.clientId];
  const vatRate = vatRateFor(client.country);
  const { net, vat } = termShare(contract.value, contract.milestones, 0, vatRate);
  const issueDate = now();
  const invoice: Invoice = {
    id: `inv-${nextSerial()}`,
    code: nextCode('proforma'),
    contractId: contract.id,
    termId: termIdOf(term, 0),
    clientId: contract.clientId,
    kind: 'advance',
    label: term.label,
    currency: contract.currency,
    net,
    vatRate,
    vat,
    total: round2(net + vat),
    paid: 0,
    status: 'proforma',
    issueDate,
    dueDate: plusDays(issueDate, 7)
  };
  invoices.unshift(invoice);
  notify(
    'payment',
    'finance',
    { en: `First installment due ${invoice.code}`, ar: `الدفعة الأولى مستحقة ${invoice.code}` },
    contract.title,
    invoiceLink(invoice.id)
  );
  return invoice;
}

/** Overdue is a date fact: refresh it on read, the way a nightly job would on a server. */
export function refreshOverdue(): void {
  const today = new Date().toISOString();
  invoices
    .filter(
      (i) => (i.status === 'sent' || i.status === 'partial') && i.dueDate < today && collectableBalance(i) > 0.004
    )
    .forEach((i) => {
      i.status = 'overdue';
    });
}
