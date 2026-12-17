import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../types/backoffice';
import { eInvoiceProblems, eInvoiceXml, validateEInvoice } from './eInvoice';

const invoice = {
  id: 'inv-1',
  code: 'INV-2026-001',
  clientId: 'cli-1',
  kind: 'progress',
  label: { en: 'Progress invoice <2>', ar: 'فاتورة' },
  currency: 'AED',
  net: 9900,
  vatTreatment: 'standard',
  vatRate: 5,
  vat: 495,
  total: 10395,
  paid: 0,
  status: 'sent',
  issueDate: '2026-12-01T08:00:00.000Z',
  dueDate: '2026-12-31T08:00:00.000Z',
  creditNotes: [
    {
      id: 'cn-1',
      code: 'CN-2026-001',
      date: '2026-12-05',
      net: 100,
      vat: 5,
      total: 105,
      reason: 'Discount',
      by: 'emp-13'
    },
    {
      id: 'cn-2',
      code: 'CN-2026-002',
      date: '2026-12-06',
      net: 50,
      vat: 2.5,
      total: 52.5,
      reason: 'Waiting',
      by: 'emp-13',
      status: 'pendingApproval'
    }
  ]
} as Invoice;
const seller = {
  name: 'Apexaora Contracting',
  trn: '100384752600003',
  street: 'Business Bay',
  city: 'Dubai',
  licence: 'DED-1187254'
};
const buyer = { name: 'Al Noor Developments', trn: '100200300400500', street: 'Business Bay', city: 'Dubai' };

describe('e-invoicing (UAE-03 / INT-05)', () => {
  it('carries every line, the rest as one line, and checks the document itself (ACC-10)', () => {
    const itemised = {
      ...invoice,
      lines: [
        { description: 'Water heaters', qty: 4, unitPrice: 1000, amount: 4000 },
        { description: 'Blockwork', qty: 10, unitPrice: 500, amount: 5000 }
      ]
    } as Invoice;
    const xml = eInvoiceXml(itemised, seller, buyer);
    expect(xml.match(/<cac:InvoiceLine>/g)).toHaveLength(3);
    expect(xml).toContain(
      '<cbc:InvoicedQuantity unitCode="C62">4</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="AED">4000.00</cbc:LineExtensionAmount>'
    );
    expect(xml).toContain('<cbc:PriceAmount currencyID="AED">1000.00</cbc:PriceAmount>');
    // Net as issued 10000 (9900 + the approved 100 credit): 1000 left after the two lines.
    expect(xml).toContain('<cbc:Name>Progress invoice &lt;2&gt;</cbc:Name>');
    expect(validateEInvoice(xml)).toEqual([]);
    expect(
      validateEInvoice(
        xml.replace('<cbc:PayableAmount currencyID="AED">10500.00', '<cbc:PayableAmount currencyID="AED">10600.00')
      )
    ).toEqual(['finance.einv.problem.totals']);
    expect(
      validateEInvoice(xml.replace('>4000.00</cbc:LineExtensionAmount>', '>3000.00</cbc:LineExtensionAmount>'))
    ).toEqual(['finance.einv.problem.lines']);
    expect(
      validateEInvoice(
        xml.replace(
          '<cbc:TaxAmount currencyID="AED">500.00</cbc:TaxAmount>',
          '<cbc:TaxAmount currencyID="AED">400.00</cbc:TaxAmount>'
        )
      )
    ).toContain('finance.einv.problem.tax');
  });

  it('an issued invoice becomes a PINT AE invoice with its amounts as issued', () => {
    const xml = eInvoiceXml(invoice, seller, buyer);
    expect(xml).toContain('<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"');
    expect(xml).toContain('<cbc:CustomizationID>urn:peppol:pint:billing-1@ae-1</cbc:CustomizationID>');
    expect(xml).toContain('<cbc:ID>INV-2026-001</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate>');
    expect(xml).toContain('<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>');
    // The approved credit note is added back; the one waiting for approval is not.
    expect(xml).toContain('<cbc:PayableAmount currencyID="AED">10500.00</cbc:PayableAmount>');
    expect(xml).toContain('<cac:TaxTotal><cbc:TaxAmount currencyID="AED">500.00</cbc:TaxAmount>');
    expect(xml).toContain('<cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>5</cbc:Percent>');
    expect(xml).toContain('<cac:PartyTaxScheme><cbc:CompanyID>100200300400500</cbc:CompanyID>');
    expect(xml).toContain('<cbc:Name>Progress invoice &lt;2&gt;</cbc:Name>');
  });

  it('a credit note refers to its invoice', () => {
    const xml = eInvoiceXml(invoice, seller, buyer, invoice.creditNotes![0]);
    expect(xml).toContain('<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"');
    expect(xml).toContain('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>');
    expect(xml).toContain(
      '<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>INV-2026-001</cbc:ID><cbc:IssueDate>2026-12-01</cbc:IssueDate>'
    );
    expect(xml).toContain('<cbc:PayableAmount currencyID="AED">105.00</cbc:PayableAmount>');
    expect(xml).toContain('<cbc:CreditedQuantity unitCode="C62">1</cbc:CreditedQuantity>');
  });

  it('a zero-rated or out-of-scope supply carries its tax category', () => {
    expect(eInvoiceXml({ ...invoice, vatTreatment: 'zeroRated', vat: 0, creditNotes: [] }, seller, buyer)).toContain(
      '<cac:TaxCategory><cbc:ID>Z</cbc:ID><cbc:Percent>0</cbc:Percent>'
    );
    expect(eInvoiceXml({ ...invoice, vatTreatment: 'outOfScope', vat: 0, creditNotes: [] }, seller, buyer)).toContain(
      '<cac:TaxCategory><cbc:ID>O</cbc:ID><cbc:TaxExemptionReason>'
    );
  });

  it('only a business buyer with a TRN is exchanged, from a seller with a TRN', () => {
    expect(eInvoiceProblems('100384752600003', { type: 'company', trn: '100200300400500' })).toEqual([]);
    expect(eInvoiceProblems('100384752600003', { type: 'developer', trn: '' })).toEqual([
      'finance.einv.problem.buyerTrn'
    ]);
    expect(eInvoiceProblems('100384752600003', { type: 'individual' })).toEqual(['finance.einv.problem.b2c']);
    expect(eInvoiceProblems('', { type: 'company', trn: '100200300400500' })).toEqual([
      'finance.einv.problem.sellerTrn'
    ]);
  });
});
