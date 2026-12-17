import { describe, expect, it } from 'vitest';
import type { Payment } from '../../types/backoffice';
import type { Supplier } from '../../types/operations';
import { pain001Xml, paymentFileProblems } from './paymentFile';

const company = { name: 'Apexaora Contracting', iban: 'AE07 0331 2345 6789 0123 456', swift: 'EBILAEAD' };
const supplier = {
  id: 'sup-1',
  name: { en: 'Gulf Steel & Co', ar: 'x' },
  iban: 'AE460260001015558226201',
  // PRE-04: only a verified IBAN is paid.
  bankVerified: { by: 'emp-13', at: '2026-12-01', note: 'Called them' },
  swift: ''
} as Supplier;
const payment = {
  id: 'pay-1',
  code: 'PAY-2026-010',
  direction: 'out',
  supplierId: 'sup-1',
  amount: 10500,
  currency: 'AED',
  status: 'approved'
} as Payment;

describe('bank payment file (INT-03)', () => {
  it('only an approved supplier payment with the bank details goes into a file, once', () => {
    expect(paymentFileProblems(payment, supplier, company)).toEqual([]);
    expect(paymentFileProblems({ ...payment, status: 'pendingApproval' }, supplier, company)).toEqual([
      'finance.pf.problem.notApproved'
    ]);
    expect(paymentFileProblems({ ...payment, paymentFileId: 'pf-1' }, supplier, company)).toEqual([
      'finance.pf.problem.inFile'
    ]);
    expect(paymentFileProblems(payment, { ...supplier, iban: '' }, company)).toEqual([
      'finance.pf.problem.supplierIban'
    ]);
    expect(paymentFileProblems(payment, supplier, { ...company, iban: '' })).toEqual([
      'finance.pf.problem.companyBank'
    ]);
    // A foreign-currency transfer needs the supplier's bank SWIFT code.
    const fx = { ...payment, fx: { currency: 'EUR' as const, rate: 4.05, amount: 2000, cleared: 7920 } };
    expect(paymentFileProblems(fx, supplier, company)).toEqual(['finance.pf.problem.supplierSwift']);
    expect(paymentFileProblems(fx, { ...supplier, swift: 'DEUTDEFF' }, company)).toEqual([]);
  });

  it('writes an ISO 20022 pain.001.001.03 credit transfer', () => {
    const fx = {
      ...payment,
      id: 'pay-2',
      code: 'PAY-2026-011',
      fx: { currency: 'EUR' as const, rate: 4.05, amount: 2000, cleared: 7920 }
    };
    const xml = pain001Xml('PF-20261209-1', '2026-12-09T08:00:00.000Z', '2026-12-09', company, [
      { payment, supplier, remittance: 'Bill RENT-01 <Dec>' },
      { payment: fx, supplier: { ...supplier, swift: 'DEUTDEFF' }, remittance: 'Bill DE-7' }
    ]);
    expect(xml).toContain('<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03">');
    expect(xml).toContain('<MsgId>PF-20261209-1</MsgId><CreDtTm>2026-12-09T08:00:00</CreDtTm><NbOfTxs>2</NbOfTxs>');
    expect(xml).toContain('<CtrlSum>12500.00</CtrlSum>');
    expect(xml).toContain('<DbtrAcct><Id><IBAN>AE070331234567890123456</IBAN></Id><Ccy>AED</Ccy></DbtrAcct>');
    expect(xml).toContain('<EndToEndId>PAY-2026-010</EndToEndId></PmtId><Amt><InstdAmt Ccy="AED">10500.00</InstdAmt>');
    expect(xml).toContain('<InstdAmt Ccy="EUR">2000.00</InstdAmt></Amt><CdtrAgt><FinInstnId><BIC>DEUTDEFF</BIC>');
    expect(xml).toContain('<Cdtr><Nm>Gulf Steel &amp; Co</Nm></Cdtr>');
    expect(xml).toContain('<Ustrd>Bill RENT-01 &lt;Dec&gt;</Ustrd>');
  });
});
