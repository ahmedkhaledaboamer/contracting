import { afterEach, describe, expect, it } from 'vitest';
import { decideChange, resetSensitiveChangesForTests } from '../security/sensitiveChanges';
import { invoiceVerifyToken } from '../portal/verifyToken';
import {
  currentTemplate,
  documentAssets,
  freezeDocument,
  qrText,
  setDocumentAsset,
  templateForPreview,
  listDocumentTemplates,
  previewDocument,
  proposeDocumentTemplate,
  resetDocumentTemplatesForTests,
  type TemplateContent
} from './documentTemplates';

/** INT-03, as the API's DocumentTemplatesTest. */
afterEach(() => {
  resetDocumentTemplatesForTests();
  resetSensitiveChangesForTests();
});

const template = (over: Partial<TemplateContent> = {}): TemplateContent => ({
  header: { en: 'Building the UAE since 2010', ar: 'نبني الإمارات منذ 2010' },
  footer: { en: 'Thank you', ar: 'شكراً لكم' },
  terms: { en: 'Prices valid 30 days.', ar: 'الأسعار صالحة 30 يوماً.' },
  show: { unitPrice: false, bank: false },
  ...over
});

const company = { iban: 'AE070331234567890123456', bankName: 'Bank', swift: 'EBILAEAD' };

describe('document templates', () => {
  it('lists every official document with its optional parts; the legal ones are not among them', () => {
    const list = listDocumentTemplates();
    expect(list.map((x) => x.kind)).toEqual([
      'quotation',
      'invoice',
      'proforma',
      'contract',
      'purchaseOrder',
      'voucher',
      'creditNote',
      'payslip',
      'rfq',
      'amcContract',
      'warranty',
      'salaryCertificate',
      'experienceLetter',
      'noc',
      'warningLetter',
      'eosSettlement',
      'leaveForm',
      'clearanceForm'
    ]);
    expect(list[0].version).toBe(0);
    expect(list[1].optional).toEqual(['bank', 'notes', 'stamp', 'signature', 'qr']);
  });

  it('waits for a second person and becomes the next version', () => {
    const change = proposeDocumentTemplate('quotation', template(), 'emp-2');
    expect(change).toMatchObject({ status: 'pending', kind: 'documentTemplate', target: 'quotation' });
    expect(() => proposeDocumentTemplate('quotation', template(), 'emp-2')).toThrow('security.changes.err.pending');
    expect(() => decideChange(change.id, true, 'emp-2', 'gm')).toThrow('security.changes.err.own');
    expect(() => proposeDocumentTemplate('receipt', template(), 'emp-2')).toThrow('common.notFound');
    decideChange(change.id, true, 'emp-1', 'ceo');
    const quotation = listDocumentTemplates()[0];
    expect(quotation).toMatchObject({ version: 1, show: { unitPrice: false, qty: true } });
    expect(quotation.pending).toBeUndefined();
    expect(quotation.history).toHaveLength(1);
    expect(() => proposeDocumentTemplate('quotation', template(), 'emp-2')).toThrow(
      'settings.docTemplates.err.unchanged'
    );
  });

  it('keeps the version a document was issued with', () => {
    decideChange(proposeDocumentTemplate('quotation', template(), 'emp-2').id, true, 'emp-1', 'ceo');
    expect(freezeDocument('quotation', 'q-1').version).toBe(1);
    decideChange(
      proposeDocumentTemplate('quotation', template({ footer: { en: 'New', ar: 'جديد' } }), 'emp-2').id,
      true,
      'emp-1',
      'ceo'
    );
    expect(currentTemplate('quotation').version).toBe(2);
    expect(freezeDocument('quotation', 'q-1')).toMatchObject({ version: 1, footer: { en: 'Thank you' } });
    expect(freezeDocument('quotation', 'q-1', 2).version).toBe(2);
  });

  it('previews the layout: hidden columns give their room to the description, totals always show', () => {
    const preview = previewDocument('quotation', template(), company);
    expect(preview.columns.map((c) => c.en)).toEqual(['Item', 'Qty', 'Amount (AED)']);
    expect(preview.columns.reduce((s, c) => s + c.width, 0)).toBe(100);
    expect(preview.rows[0]).toHaveLength(3);
    expect(preview.totals[preview.totals.length - 1].label.en).toBe('Total (AED)');
    expect(preview.notes.some((n) => n.en.includes('IBAN'))).toBe(false);
    expect(previewDocument('invoice', template({ show: {} }), company).notes.some((n) => n.en.includes('IBAN'))).toBe(
      true
    );
  });
});

/** INT-03, as the API's DocumentStampQrPreviewTest. */
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const image = (name = 'stamp.png', over: Partial<{ type: string; size: number; dataUrl: string }> = {}) => ({
  name,
  type: 'image/png',
  size: 120,
  dataUrl: PNG,
  ...over
});

describe('stamp, signature and QR code', () => {
  it('uploads a PNG or JPG within the limit; nothing else', () => {
    expect(documentAssets()).toEqual({ stamp: null, signature: null });
    expect(() => setDocumentAsset('stamp', image('x.pdf', { type: 'application/pdf' }), 'emp-2')).toThrow(
      'settings.docTemplates.err.imageType'
    );
    expect(() => setDocumentAsset('stamp', image('big.png', { size: 400 * 1024 }), 'emp-2')).toThrow(
      'settings.docTemplates.err.imageSize'
    );
    expect(() => setDocumentAsset('seal', image(), 'emp-2')).toThrow('common.notFound');
    expect(setDocumentAsset('stamp', image(), 'emp-2').stamp).toMatchObject({ name: 'stamp.png', url: PNG });
    expect(setDocumentAsset('stamp', null, 'emp-2').stamp).toBeNull();
  });

  it('a version keeps the images on file when proposed; an issued document keeps them', () => {
    setDocumentAsset('stamp', image(), 'emp-2');
    // Sent by a caller, an image is ignored: only the one on file counts.
    const change = proposeDocumentTemplate(
      'invoice',
      { ...template(), signature: 'data:image/png;base64,FAKE' },
      'emp-2'
    );
    decideChange(change.id, true, 'emp-1', 'ceo');
    expect(currentTemplate('invoice')).toMatchObject({ version: 1, stamp: PNG, signature: null });
    expect(freezeDocument('invoice', 'inv-1').stamp).toBe(PNG);
    // A new stamp: the version and the issued document keep the old one.
    setDocumentAsset('stamp', image('new.png', { dataUrl: 'data:image/png;base64,TkVX' }), 'emp-2');
    expect(currentTemplate('invoice').stamp).toBe(PNG);
    expect(freezeDocument('invoice', 'inv-1').stamp).toBe(PNG);
  });

  it('the preview shows the stamp, the signature and a tax invoice’s QR code as the template says', () => {
    const full = { ...company, legalName: { en: 'Example FZE', ar: 'مثال' }, trn: '100000000000003' };
    const shown = previewDocument('invoice', { ...template({ show: {} }), stamp: PNG, signature: PNG }, full);
    expect([shown.stamp, shown.signature]).toEqual([PNG, PNG]);
    expect(shown.qr).toContain('Seller: Example FZE');
    expect(shown.qr).toContain('TRN: 100000000000003');
    const hidden = previewDocument(
      'invoice',
      { ...template({ show: { stamp: false, signature: false, qr: false } }), stamp: PNG, signature: PNG },
      full
    );
    expect([hidden.stamp, hidden.signature, hidden.qr]).toEqual([null, null, null]);
    // A proforma is not a tax invoice.
    expect(previewDocument('proforma', template({ show: {} }), full).qr).toBeNull();
  });

  it('builds the QR text as the API does', () => {
    expect(
      qrText(
        { legalName: { en: 'Example FZE', ar: '' }, trn: '100000000000003' },
        'INV-0001',
        '2026-12-12T08:00:00+00:00',
        1050,
        50,
        'https://erp.example.com'
      )
    ).toBe(
      [
        'Seller: Example FZE',
        'TRN: 100000000000003',
        'Invoice: INV-0001',
        'Issued: 2026-12-12T08:00:00+00:00',
        'Total (AED): 1050.00',
        'VAT (AED): 50.00',
        `Verify: https://erp.example.com/verify/invoice/INV-0001?t=${invoiceVerifyToken('INV-0001')}`
      ].join('\n')
    );
  });

  it('previews a draft or the version waiting, and keeps nothing', () => {
    setDocumentAsset('signature', image('sign.png'), 'emp-2');
    expect(() => templateForPreview('invoice', { pending: true })).toThrow('common.notFound');
    expect(() => templateForPreview('receipt', template())).toThrow('common.notFound');
    const draft = templateForPreview('invoice', template({ footer: { en: 'Draft', ar: 'مسودة' } }));
    expect(draft).toMatchObject({ version: 1, signature: PNG, footer: { en: 'Draft' } });
    proposeDocumentTemplate('invoice', template({ footer: { en: 'Waiting', ar: 'بانتظار' } }), 'emp-2');
    expect(templateForPreview('invoice', { pending: true }).footer.en).toBe('Waiting');
    expect(currentTemplate('invoice').version).toBe(0);
    expect(listDocumentTemplates()[1].history).toHaveLength(0);
  });
});
