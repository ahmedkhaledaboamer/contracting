import { accountingSettings } from '../data/accounting';
import { clientById } from '../data/clients';
import { eInvoiceSubmissions, invoices } from '../data/finance';
import { integrationSettings } from '../data/settings';
import { companyProfile } from '../data/systemSettings';
import { cityById } from '../config/cities';
import { MockHttpError } from './createHandlers';
import { auditSensitive } from '../features/security/audit';
import { must } from '../features/engineUtils';
import {
  E_INVOICE_FORMAT,
  eInvoiceProblems,
  eInvoiceXml,
  validateEInvoice,
  type EInvoiceDocument,
  type EInvoiceSubmission
} from '../features/finance/eInvoice';

/** Statuses that are not (or no longer) an issued invoice. */
const NOT_ISSUED = ['proforma', 'pendingApproval', 'rejected', 'void'];

function find(id: string, creditNoteId?: string) {
  const invoice = must(
    invoices.find((i) => i.id === id),
    'Invoice'
  );
  if (NOT_ISSUED.includes(invoice.status)) throw new MockHttpError(409, 'finance.einv.notIssued');
  if (!creditNoteId) return { invoice, note: undefined };
  const note = (invoice.creditNotes ?? []).find(
    (c) => c.id === creditNoteId && (c.status ?? 'approved') === 'approved'
  );
  if (!note) throw new MockHttpError(404, 'common.notFound');
  return { invoice, note };
}

function document(id: string, creditNoteId?: string) {
  const { invoice, note } = find(id, creditNoteId);
  const client = clientById[invoice.clientId];
  const xml = eInvoiceXml(
    invoice,
    {
      name: companyProfile.legalName.en,
      trn: accountingSettings.trn,
      street: companyProfile.address.en,
      city: 'Dubai',
      licence: companyProfile.tradeLicence || undefined
    },
    {
      name: client?.name.en ?? invoice.clientId,
      trn: client?.trn,
      street: client?.address,
      city: cityById[client?.cityId ?? '']?.name.en ?? 'Dubai'
    },
    note
  );
  return { invoice, note, client, xml, code: note?.code ?? invoice.code };
}

/** UAE-03 / INT-05: the structured document of an invoice (or an approved credit note), what blocks it, and its sends. */
export function eInvoiceDocument(id: string, creditNoteId?: string): EInvoiceDocument {
  const { note, client, xml, code } = document(id, creditNoteId);
  return {
    documentCode: code,
    documentType: note ? 'creditNote' : 'invoice',
    format: E_INVOICE_FORMAT,
    fileName: `${code}.xml`,
    xml,
    problems: [...eInvoiceProblems(accountingSettings.trn, client), ...validateEInvoice(xml)],
    submissions: eInvoiceSubmissions
      .filter((s) => s.documentCode === code)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
  };
}

/** Sends the document to the service provider: once, when it is ready and the e-invoicing integration is connected. */
export function submitEInvoice(id: string, creditNoteId: string | undefined, actorId: string): EInvoiceSubmission {
  const { note, client, code, xml } = document(id, creditNoteId);
  const integration = integrationSettings.find((i) => i.id === 'eInvoicing');
  if (integration?.status !== 'connected') throw new MockHttpError(409, 'finance.einv.notConnected');
  if (eInvoiceProblems(accountingSettings.trn, client).length || validateEInvoice(xml).length)
    throw new MockHttpError(409, 'finance.einv.notReady');
  if (eInvoiceSubmissions.some((s) => s.documentCode === code && s.status !== 'rejected'))
    throw new MockHttpError(409, 'finance.einv.alreadySent');
  const submission: EInvoiceSubmission = {
    id: `einv-${eInvoiceSubmissions.length + 1}`,
    documentCode: code,
    documentType: note ? 'creditNote' : 'invoice',
    // Until the provider's driver is connected, the document waits in the queue for it.
    status: 'queued',
    provider: integration.fields.provider || undefined,
    submittedBy: actorId,
    submittedAt: new Date().toISOString(),
    xml
  };
  eInvoiceSubmissions.push(submission);
  auditSensitive(actorId, 'finance', `sent e-invoice ${code} to the service provider`, code);
  return submission;
}
