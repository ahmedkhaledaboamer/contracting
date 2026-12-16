import type { Client } from '../../types/domain';
import type { CreditNote, Invoice, VatTreatment } from '../../types/backoffice';

/**
 * UAE-03 / INT-05: the UAE e-invoicing programme. An issued invoice or an approved credit note becomes a structured
 * document in the PINT AE format (Peppol International, UAE specialisation, on UBL 2.1), exchanged through the
 * Accredited Service Provider (ASP) set up in Settings › Integrations › E-invoicing. The ASP delivers it to the
 * buyer's ASP and reports the tax data to the FTA (the five-corner model).
 *
 * The backend (EInvoiceService) builds the same document and keeps every send. Until the provider's driver is
 * connected, a send is recorded as queued for it. Confirm Apexaora's go-live phase (by revenue) with the tax
 * advisor: the first phases cover business and government buyers, not individuals.
 */
export const E_INVOICE_FORMAT = 'PINT AE (UBL 2.1)';

export type EInvoiceStatus = 'queued' | 'sent' | 'accepted' | 'rejected';

export interface EInvoiceSubmission {
  id: string;
  documentCode: string;
  documentType: 'invoice' | 'creditNote';
  status: EInvoiceStatus;
  provider?: string;
  /** The provider's reference for the document, once it answers. */
  reference?: string;
  message?: string;
  submittedBy: string;
  submittedAt: string;
  /** ACC-10: the exact document sent, kept with the send. */
  xml?: string;
}

export interface EInvoiceDocument {
  documentCode: string;
  documentType: 'invoice' | 'creditNote';
  format: string;
  fileName: string;
  xml: string;
  /** Translation keys of what keeps the document from being exchanged; empty when it is ready. */
  problems: string[];
  submissions: EInvoiceSubmission[];
}

export interface EInvoiceParty {
  name: string;
  trn?: string;
  street?: string;
  city: string;
  licence?: string;
}

const CATEGORY: Record<VatTreatment, string> = { standard: 'S', zeroRated: 'Z', exempt: 'E', outOfScope: 'O' };
const TRN = /^\d{15}$/;

const xmlText = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** What keeps an invoice of this client from being exchanged (translation keys). */
export function eInvoiceProblems(sellerTrn: string, client?: Pick<Client, 'type' | 'trn'>): string[] {
  const problems: string[] = [];
  if (!TRN.test(sellerTrn)) problems.push('finance.einv.problem.sellerTrn');
  if (!client || client.type === 'individual') problems.push('finance.einv.problem.b2c');
  else if (!TRN.test(client.trn ?? '')) problems.push('finance.einv.problem.buyerTrn');
  return problems;
}

/**
 * ACC-10: checks the document itself before it may go: its lines add up to the total before tax, the tax is the rate on
 * that total (standard rate), the payable amount is the two together, and the header is complete (translation keys).
 */
export function validateEInvoice(xml: string): string[] {
  const one = (tag: string) => new RegExp(`<cbc:${tag}[^>]*>([^<]*)</cbc:${tag}>`).exec(xml)?.[1] ?? '';
  const within = (block: string, tag: string) =>
    new RegExp(`<cac:${block}>[\\s\\S]*?<cbc:${tag}[^>]*>([^<]*)</cbc:${tag}>`).exec(xml)?.[1] ?? '';
  const problems: string[] = [];
  if (!one('ID') || !one('IssueDate') || !one('DocumentCurrencyCode')) problems.push('finance.einv.problem.missing');
  const lines = [
    ...xml.matchAll(/<cac:(?:Invoice|CreditNote)Line>[\s\S]*?<cbc:LineExtensionAmount[^>]*>([^<]*)</g)
  ].reduce((s, m) => s + Number(m[1]), 0);
  const net = Number(within('LegalMonetaryTotal', 'TaxExclusiveAmount'));
  const tax = Number(within('TaxTotal', 'TaxAmount'));
  if (Math.abs(Math.round(lines * 100) / 100 - Number(within('LegalMonetaryTotal', 'LineExtensionAmount'))) > 0.004)
    problems.push('finance.einv.problem.lines');
  if (
    within('TaxSubtotal', 'ID') === 'S' &&
    Math.abs(Math.round(((net * Number(within('TaxSubtotal', 'Percent'))) / 100) * 100) / 100 - tax) > 0.011
  )
    problems.push('finance.einv.problem.tax');
  if (Math.abs(Math.round((net + tax) * 100) / 100 - Number(within('LegalMonetaryTotal', 'PayableAmount'))) > 0.004)
    problems.push('finance.einv.problem.totals');
  return problems;
}

/** The credit notes that took effect: approved, or older ones without a status. */
const applied = (invoice: Invoice) =>
  (invoice.creditNotes ?? []).filter((c) => (c.status ?? 'approved') === 'approved');

/** The PINT AE document: an Invoice (380) as issued, or a CreditNote (381) referring to it. */
export function eInvoiceXml(
  invoice: Invoice,
  seller: EInvoiceParty,
  buyer: EInvoiceParty,
  note?: Pick<CreditNote, 'code' | 'date' | 'net' | 'vat' | 'reason'>
): string {
  const currency = invoice.currency || 'AED';
  const category = CATEGORY[invoice.vatTreatment ?? 'standard'];
  const rate = category === 'S' ? invoice.vatRate : 0;
  const credited = applied(invoice);
  // As issued: the amounts on the invoice are after its approved credit notes.
  const net = note ? note.net : invoice.net + credited.reduce((s, c) => s + c.net, 0);
  const vat = note ? note.vat : invoice.vat + credited.reduce((s, c) => s + c.vat, 0);
  const total = Math.round((net + vat) * 100) / 100;
  const amount = (tag: string, v: number) => `<cbc:${tag} currencyID="${currency}">${v.toFixed(2)}</cbc:${tag}>`;
  const taxCategory = (tag: string) =>
    `<cac:${tag}><cbc:ID>${category}</cbc:ID>` +
    (category === 'O' ? '' : `<cbc:Percent>${rate}</cbc:Percent>`) +
    (category === 'E' || category === 'O'
      ? `<cbc:TaxExemptionReason>${category === 'E' ? 'Exempt supply' : 'Outside the scope of UAE VAT'}</cbc:TaxExemptionReason>`
      : '') +
    (category === 'O' ? '' : '<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>') +
    `</cac:${tag}>`;
  const party = (p: EInvoiceParty) =>
    (p.trn ? `<cbc:EndpointID schemeID="0235">${xmlText(p.trn)}</cbc:EndpointID>` : '') +
    '<cac:PostalAddress>' +
    (p.street ? `<cbc:StreetName>${xmlText(p.street)}</cbc:StreetName>` : '') +
    `<cbc:CityName>${xmlText(p.city)}</cbc:CityName>` +
    '<cac:Country><cbc:IdentificationCode>AE</cbc:IdentificationCode></cac:Country></cac:PostalAddress>' +
    (p.trn
      ? `<cac:PartyTaxScheme><cbc:CompanyID>${xmlText(p.trn)}</cbc:CompanyID><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>`
      : '') +
    `<cac:PartyLegalEntity><cbc:RegistrationName>${xmlText(p.name)}</cbc:RegistrationName>` +
    (p.licence ? `<cbc:CompanyID>${xmlText(p.licence)}</cbc:CompanyID>` : '') +
    '</cac:PartyLegalEntity>';
  const [root, typeTag, typeCode, lineTag, qtyTag] = note
    ? ['CreditNote', 'CreditNoteTypeCode', '381', 'CreditNoteLine', 'CreditedQuantity']
    : ['Invoice', 'InvoiceTypeCode', '380', 'InvoiceLine', 'InvoicedQuantity'];
  const issued = invoice.issueDate.slice(0, 10);
  // ACC-10: every line of an itemised invoice; what the lines do not cover (or a credit note) is one line.
  const label = note ? note.reason : invoice.label.en;
  const lines = note
    ? []
    : (invoice.lines ?? []).map((l) => ({ name: l.description, qty: l.qty, price: l.unitPrice, amount: l.amount }));
  const rest = Math.round((net - lines.reduce((s, l) => s + l.amount, 0)) * 100) / 100;
  if (lines.length === 0 || Math.abs(rest) > 0.004) lines.push({ name: label, qty: 1, price: rest, amount: rest });
  const lineXml = lines
    .map(
      (l, i) =>
        `<cac:${lineTag}><cbc:ID>${i + 1}</cbc:ID><cbc:${qtyTag} unitCode="C62">${l.qty}</cbc:${qtyTag}>${amount('LineExtensionAmount', l.amount)}` +
        `<cac:Item><cbc:Name>${xmlText(l.name)}</cbc:Name>${taxCategory('ClassifiedTaxCategory')}</cac:Item>` +
        `<cac:Price>${amount('PriceAmount', l.price)}</cac:Price>` +
        `</cac:${lineTag}>`
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">` +
    '<cbc:CustomizationID>urn:peppol:pint:billing-1@ae-1</cbc:CustomizationID><cbc:ProfileID>urn:peppol:bis:billing</cbc:ProfileID>' +
    `<cbc:ID>${xmlText(note?.code ?? invoice.code)}</cbc:ID><cbc:IssueDate>${note ? note.date.slice(0, 10) : issued}</cbc:IssueDate>` +
    (note ? '' : `<cbc:DueDate>${invoice.dueDate.slice(0, 10)}</cbc:DueDate>`) +
    `<cbc:${typeTag}>${typeCode}</cbc:${typeTag}>` +
    `<cbc:DocumentCurrencyCode>${xmlText(currency)}</cbc:DocumentCurrencyCode>` +
    (currency === 'AED' ? '' : '<cbc:TaxCurrencyCode>AED</cbc:TaxCurrencyCode>') +
    (note
      ? `<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${xmlText(invoice.code)}</cbc:ID><cbc:IssueDate>${issued}</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>`
      : '') +
    `<cac:AccountingSupplierParty><cac:Party>${party(seller)}</cac:Party></cac:AccountingSupplierParty>` +
    `<cac:AccountingCustomerParty><cac:Party>${party(buyer)}</cac:Party></cac:AccountingCustomerParty>` +
    `<cac:TaxTotal>${amount('TaxAmount', vat)}<cac:TaxSubtotal>${amount('TaxableAmount', net)}${amount('TaxAmount', vat)}${taxCategory('TaxCategory')}</cac:TaxSubtotal></cac:TaxTotal>` +
    `<cac:LegalMonetaryTotal>${amount('LineExtensionAmount', net)}${amount('TaxExclusiveAmount', net)}${amount('TaxInclusiveAmount', total)}${amount('PayableAmount', total)}</cac:LegalMonetaryTotal>` +
    lineXml +
    `</${root}>\n`
  );
}
