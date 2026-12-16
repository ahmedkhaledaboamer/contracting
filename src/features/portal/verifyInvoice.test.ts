import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { invoices } from '../../data/finance';
import { clientById } from '../../data/clients';
import type { Invoice } from '../../types/backoffice';
import { qrText } from '../settings/documentTemplates';
import { maskName, resetVerifyLimitForTests, verifyInvoice } from './engine';
import { invoiceVerifyPath, invoiceVerifyToken } from './verifyToken';
import { portalMock } from '../../mocks/portalMock';
import { MockHttpError } from '../../mocks/createHandlers';

const CODE = 'INV-2099-901';

function seedInvoice(over: Partial<Invoice> = {}): Invoice {
  const inv: Invoice = {
    id: 'inv-verify-test',
    code: CODE,
    clientId: Object.keys(clientById)[0],
    kind: 'advance',
    label: { en: 'Advance', ar: 'دفعة مقدمة' },
    currency: 'AED',
    net: 1000,
    vatRate: 5,
    vat: 50,
    total: 1050,
    paid: 0,
    status: 'sent',
    issueDate: '2099-01-10T08:00:00.000Z',
    dueDate: '2099-02-10T08:00:00.000Z',
    original: {
      code: CODE,
      issueDate: '2099-01-10T08:00:00.000Z',
      net: 1000,
      vatRate: 5,
      vat: 50,
      total: 1050,
      customer: { name: { en: 'Example Trading LLC', ar: 'مثال للتجارة' }, trn: '100000000000003' }
    },
    ...over
  } as Invoice;
  invoices.push(inv);
  return inv;
}

describe('the invoice QR check', () => {
  beforeEach(() => resetVerifyLimitForTests());
  afterEach(() => {
    const at = invoices.findIndex((i) => i.id === 'inv-verify-test');
    if (at >= 0) invoices.splice(at, 1);
  });

  it('prints the token in the QR link and verifies with it, without customer data', () => {
    seedInvoice();
    const text = qrText(
      { legalName: { en: 'Example FZE', ar: '' }, trn: '1' },
      CODE,
      'x',
      1050,
      50,
      'https://e.example.com'
    );
    expect(text).toContain(`https://e.example.com${invoiceVerifyPath(CODE)}`);
    expect(invoiceVerifyToken(CODE)).toMatch(/^[0-9a-f]{24}$/);

    const result = verifyInvoice(CODE, invoiceVerifyToken(CODE));
    expect(result).toMatchObject({
      code: CODE,
      status: 'valid',
      total: 1050,
      vat: 50,
      currency: 'AED',
      credited: 0,
      pdf: null
    });
    expect(Object.keys(result).sort()).toEqual(
      [
        'code',
        'credited',
        'currency',
        'customer',
        'issueDate',
        'pdf',
        'seller',
        'sellerTrn',
        'status',
        'total',
        'vat'
      ].sort()
    );
    expect(result.customer.en).toBe('E*** T*** L***');
    expect(JSON.stringify(result)).not.toContain('100000000000003');
    expect(JSON.stringify(result)).not.toContain('Example Trading');
  });

  it('gives the same not found for a wrong token, an unknown number and a draft', () => {
    const inv = seedInvoice();
    expect(() => verifyInvoice(CODE, '0'.repeat(24))).toThrow('portal.invalid');
    expect(() => verifyInvoice(CODE, invoiceVerifyToken('INV-2099-902'))).toThrow('portal.invalid');
    expect(() => verifyInvoice('INV-2099-999', invoiceVerifyToken('INV-2099-999'))).toThrow('portal.invalid');
    inv.status = 'pendingApproval';
    expect(() => verifyInvoice(CODE, invoiceVerifyToken(CODE))).toThrow('portal.invalid');
  });

  it('shows a voided invoice as cancelled and one with an approved credit note as credited', () => {
    const inv = seedInvoice({
      creditNotes: [
        {
          id: 'cn-1',
          code: 'CN-1',
          date: '2099-01-12',
          net: 100,
          vat: 5,
          total: 105,
          reason: 'Return',
          by: 'emp-13',
          status: 'approved'
        }
      ]
    });
    expect(verifyInvoice(CODE, invoiceVerifyToken(CODE))).toMatchObject({
      status: 'credited',
      credited: 105,
      total: 1050
    });
    inv.creditNotes![0].status = 'pendingApproval';
    expect(verifyInvoice(CODE, invoiceVerifyToken(CODE)).status).toBe('valid');
    inv.status = 'void';
    expect(verifyInvoice(CODE, invoiceVerifyToken(CODE)).status).toBe('cancelled');
  });

  it('is limited to 20 checks a minute, answered 429 by the mock API', () => {
    const now = Date.now();
    for (let i = 0; i < 20; i++) expect(() => verifyInvoice(CODE, 'a'.repeat(24), now)).toThrow('portal.invalid');
    expect(() => verifyInvoice(CODE, 'a'.repeat(24), now)).toThrow('portal.tooMany');
    try {
      portalMock.verifyInvoice({ code: CODE, token: 'a'.repeat(24) }, { actorId: 'public' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(MockHttpError);
      expect((error as MockHttpError).status).toBe(429);
    }
    // A minute later it opens again.
    expect(() => verifyInvoice(CODE, 'a'.repeat(24), now + 61_000)).toThrow('portal.invalid');
  });

  it('masks every word of the name', () => {
    expect(maskName('Example Trading LLC')).toBe('E*** T*** L***');
    expect(maskName('  ')).toBe('');
  });
});
