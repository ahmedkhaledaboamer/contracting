import { beforeEach, describe, expect, it } from 'vitest';
import type { Invoice, Payment } from '../../types/backoffice';
import type { PurchaseOrder, SiteReport } from '../../types/operations';
import {
  DocumentError,
  creditNotePdf,
  maySeePayslip,
  payslipPdf,
  purchaseOrderPdf,
  refundVoucherPdf,
  resetIssuedPdfsForTests,
  siteReportPdf,
  voucherPdf
} from './issuedPdf';
import { resetDocumentTemplatesForTests } from '../settings/documentTemplates';
import { mayCall } from '../../lib/accessPolicy';

const receipt = (over: Partial<Payment> = {}): Payment =>
  ({
    id: 'pay-t1',
    code: 'PAY-0001',
    direction: 'in',
    amount: 1000,
    currency: 'AED',
    method: 'bank',
    reference: '',
    date: '2026-12-09',
    by: 'emp-13',
    status: 'pending',
    ...over
  }) as Payment;

const failsWith = (run: () => unknown, status: number, message: string) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(DocumentError);
    expect([(error as DocumentError).status, (error as DocumentError).message]).toEqual([status, message]);
    return;
  }
  throw new Error('expected a refusal');
};

describe('official document PDFs (INT-03, FIN-05, SRF-03, SRV-02, HR-11)', () => {
  beforeEach(() => {
    resetIssuedPdfsForTests();
    resetDocumentTemplatesForTests();
  });

  it('prints a voucher only once final, and gives the same file again', () => {
    failsWith(() => voucherPdf(receipt()), 422, 'documents.notIssued');
    const verified = receipt({ status: 'verified', voucherCode: 'RV-0001' });
    const first = voucherPdf(verified);
    expect(first.name).toBe('RV-0001.pdf');
    expect(first.url.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(voucherPdf(verified)).toBe(first);
    failsWith(() => voucherPdf(receipt({ direction: 'out', status: 'approved' })), 422, 'documents.notIssued');
    expect(voucherPdf(receipt({ id: 'pay-t2', direction: 'out', status: 'recorded' })).name).toBe('PAY-0001.pdf');
    failsWith(() => refundVoucherPdf(verified, 'RF-9'), 404, 'common.notFound');
    expect(refundVoucherPdf({ ...verified, refundVoucherCode: 'RF-1' }, 'RF-1').name).toBe('RF-1.pdf');
  });

  it('prints a credit note, a purchase order and a site report once approved', () => {
    const note = {
      id: 'cn-1',
      code: 'CN-0001',
      date: '2026-12-09',
      net: 2000,
      vat: 100,
      total: 2100,
      reason: 'x',
      by: 'emp-13'
    };
    const invoice = { id: 'inv-1', creditNotes: [{ ...note, status: 'pendingApproval' }] } as unknown as Invoice;
    failsWith(() => creditNotePdf(invoice, 'cn-1'), 422, 'documents.notIssued');
    const approved = { ...invoice, creditNotes: [{ ...note, status: 'approved' }] } as unknown as Invoice;
    expect(creditNotePdf(approved, 'cn-1')).toMatchObject({ name: 'CN-0001.pdf', templateVersion: 0 });

    failsWith(
      () => purchaseOrderPdf({ id: 'po-1', code: 'PO-1', status: 'pendingApproval' } as PurchaseOrder),
      422,
      'documents.notIssued'
    );
    expect(purchaseOrderPdf({ id: 'po-1', code: 'PO-1', status: 'approved' } as PurchaseOrder).name).toBe('PO-1.pdf');

    const report = { id: 'sr-1', code: 'SR-1', review: { status: 'pending' } } as unknown as SiteReport;
    failsWith(() => siteReportPdf(report), 422, 'documents.notIssued');
    expect(siteReportPdf({ ...report, review: { status: 'approved' } } as unknown as SiteReport).name).toBe('SR-1.pdf');
  });

  it('gives a payslip to its employee and HR only, once the run is paid', () => {
    const run = { id: 'run-1', month: '2026-10', status: 'approved' as const };
    expect(maySeePayslip('salesEngineer', 'emp-4', 'emp-4')).toBe(true);
    expect(maySeePayslip('hrManager', 'emp-15', 'emp-4')).toBe(true);
    expect(maySeePayslip('ceo', 'emp-1', 'emp-4')).toBe(false);
    failsWith(() => payslipPdf(run, ['emp-4'], 'emp-4', 'salesEngineer', 'emp-4'), 422, 'documents.notIssued');
    const paid = { ...run, status: 'paid' as const };
    expect(payslipPdf(paid, ['emp-4', 'emp-3'], 'emp-4', 'salesEngineer', 'emp-4').name).toBe(
      'Payslip 2026-10 emp-4.pdf'
    );
    failsWith(
      () => payslipPdf(paid, ['emp-4', 'emp-3'], 'emp-3', 'salesEngineer', 'emp-4'),
      403,
      'common.forbiddenAction'
    );
    failsWith(() => payslipPdf(paid, ['emp-4'], 'emp-99', 'hrManager', 'emp-15'), 404, 'common.notFound');
  });

  it('lets the same roles call each PDF as the API contract', () => {
    expect(mayCall('technician', 'procurement', 'purchaseOrderPdf', true)).toBe(false);
    expect(mayCall('procurementManager', 'procurement', 'purchaseOrderPdf', true)).toBe(true);
    expect(mayCall('technician', 'procurement', 'materialRequestPdf', true)).toBe(true);
    expect(mayCall('salesManager', 'accounting', 'ledgerPdf', true)).toBe(false);
    expect(mayCall('accountant', 'accounting', 'profitAndLossPdf', true)).toBe(true);
    expect(mayCall('technician', 'hr', 'payslipPdf', true)).toBe(true);
    expect(mayCall('storekeeper', 'finance', 'voucherPdf', true)).toBe(false);
  });
});
