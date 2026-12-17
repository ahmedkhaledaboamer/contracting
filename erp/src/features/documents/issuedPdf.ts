import type { RoleId } from '../../types/domain';
import type { AmcContract, Invoice, Payment, PayrollRun } from '../../types/backoffice';
import type { MaterialRequest, Project, PurchaseOrder, Rfq, SiteReport } from '../../types/operations';
import type { Contract, Quotation } from '../../types/records';
import { freezeDocument, type DocumentKind } from '../settings/documentTemplates';

/**
 * INT-03 (FIN-05, SRF-03, SRV-02, HR-11): the server PDF of an official document, as the API's IssuedDocuments returns
 * it: the stored file (its link signed), its SHA-256 and when it was issued. The screens still print in the browser;
 * these endpoints are the server copy, kept once and handed out unchanged.
 */
export interface IssuedPdf {
  name: string;
  url: string;
  sha256?: string;
  issuedAt?: string;
  templateVersion?: number;
}

/** A one-page PDF with a title, standing in for the server's file in the mock API. */
export function onePagePdf(title: string): string {
  const text = title.replace(/[()\\]/g, '').replace(/[^\x20-\x7E]/g, '?');
  const stream = `BT /F1 18 Tf 60 760 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return `data:application/pdf;base64,${btoa(body)}`;
}

/** Issued documents of the mock: once per kind, subject and version, like the API's issued_documents. */
const issued = new Map<string, IssuedPdf>();

/**
 * The document's PDF, kept the first time it is asked for. A kind with an editable template keeps its version
 * (`layout`: the three vouchers share "voucher").
 */
export function issuePdf(
  kind: string,
  subjectId: string,
  label: string,
  layout?: DocumentKind,
  version = 1
): IssuedPdf {
  const key = `${kind}:${subjectId}:${version}`;
  const found = issued.get(key);
  if (found) return found;
  const template = layout ? freezeDocument(layout, subjectId, version) : null;
  const pdf: IssuedPdf = {
    name: `${label}.pdf`,
    url: onePagePdf(label),
    issuedAt: new Date().toISOString(),
    ...(template ? { templateVersion: template.version } : {})
  };
  issued.set(key, pdf);
  return pdf;
}

export const resetIssuedPdfsForTests = () => issued.clear();

/** Raised by the rules below: a translation key and the status the API answers with. */
export class DocumentError extends Error {
  constructor(
    readonly status: 403 | 404 | 422,
    message: string
  ) {
    super(message);
  }
}

const notIssued = () => new DocumentError(422, 'documents.notIssued');
const notFound = () => new DocumentError(404, 'common.notFound');

/* ---------- When each document is official (the API's OfficialDocuments) ---------- */

export function quotationPdf(q: Quotation | undefined): IssuedPdf {
  if (!q) throw notFound();
  if (q.status !== 'approved') throw notIssued();
  return issuePdf('quotation', q.id, `${q.code} v${q.version ?? 1}`, 'quotation', q.version ?? 1);
}

export function contractPdf(c: Contract | undefined): IssuedPdf {
  if (!c) throw notFound();
  return issuePdf('contract', c.id, `${c.code} v${c.version ?? 1}`, 'contract', c.version ?? 1);
}

export function invoicePdf(i: Invoice | undefined): IssuedPdf {
  if (!i) throw notFound();
  if (i.status === 'pendingApproval' || i.status === 'rejected') throw notIssued();
  const kind = i.status === 'proforma' ? 'proforma' : 'invoice';
  return issuePdf(kind, i.id, i.code, kind);
}

/** A receipt voucher once the receipt is verified; a payment voucher once the supplier payment is recorded. */
export function voucherPdf(p: Payment | undefined): IssuedPdf {
  if (!p) throw notFound();
  if (p.direction === 'in') {
    if (!['verified', 'refunded'].includes(p.status) || !p.voucherCode) throw notIssued();
    return issuePdf('receiptVoucher', p.id, p.voucherCode, 'voucher');
  }
  if (p.status !== 'recorded') throw notIssued();
  return issuePdf('paymentVoucher', p.id, p.code, 'voucher');
}

/** A refund voucher, by its number, once the GM approved the refund. */
export function refundVoucherPdf(p: Payment | undefined, code: string): IssuedPdf {
  const found =
    p?.direction === 'in' && ((p.refunds ?? []).some((r) => r.voucherCode === code) || p.refundVoucherCode === code);
  if (!p || !found) throw notFound();
  return issuePdf('refundVoucher', `${p.id}:${code}`, code, 'voucher');
}

export function creditNotePdf(i: Invoice | undefined, noteId: string): IssuedPdf {
  const note = i?.creditNotes?.find((n) => n.id === noteId);
  if (!note) throw notFound();
  if ((note.status ?? 'approved') !== 'approved') throw notIssued();
  return issuePdf('creditNote', note.id, note.code, 'creditNote');
}

export function purchaseOrderPdf(po: PurchaseOrder | undefined): IssuedPdf {
  if (!po) throw notFound();
  if (po.status !== 'approved') throw notIssued();
  return issuePdf('purchaseOrder', po.id, po.code, 'purchaseOrder');
}

/** SRF-03: once raised, unless rejected or cancelled; quantities only. */
export function materialRequestPdf(mr: MaterialRequest | undefined): IssuedPdf {
  if (!mr) throw notFound();
  if (mr.status === 'rejected' || mr.status === 'cancelled') throw notIssued();
  return issuePdf('materialRequest', mr.id, mr.code);
}

/** SRV-02: once its review is approved. */
export function siteReportPdf(r: SiteReport | undefined): IssuedPdf {
  if (!r) throw notFound();
  if (r.review?.status !== 'approved') throw notIssued();
  return issuePdf('siteReport', r.id, r.code);
}

/** PRC: the RFQ as one invited supplier receives it (quantities only); one copy per supplier. */
export function rfqPdf(rfq: Rfq | undefined, supplierId: string, supplierCode = supplierId): IssuedPdf {
  if (!rfq || !rfq.supplierIds.includes(supplierId)) throw notFound();
  return issuePdf('rfq', `${rfq.id}:${supplierId}`, `${rfq.code} ${supplierCode}`, 'rfq');
}

/** SRV: the AMC contract; each renewal (a new term) is a new version. */
export function amcPdf(amc: AmcContract | undefined): IssuedPdf {
  if (!amc) throw notFound();
  const version = Math.max(1, amc.terms.length);
  return issuePdf('amcContract', amc.id, `${amc.code} v${version}`, 'amcContract', version);
}

/** SRV: the warranty certificate of a project, once its handover is signed. */
export function warrantyCertificatePdf(p: Pick<Project, 'id' | 'code' | 'handover'> | undefined): IssuedPdf {
  if (!p) throw notFound();
  if (!p.handover?.signedAt) throw notIssued();
  return issuePdf('warranty', p.id, `Warranty ${p.code}`, 'warranty');
}

/** HR-11: one's own payslip; HR prints anyone's. Nobody else sees another person's pay, whatever the role. */
export const maySeePayslip = (role: RoleId | undefined, actorId: string, employeeId: string) =>
  employeeId === actorId || role === 'hrManager';

/** A payslip of a run paid in full. */
export function payslipPdf(
  run: Pick<PayrollRun, 'id' | 'month' | 'status'> | undefined,
  employeeIds: string[],
  employeeId: string,
  role: RoleId | undefined,
  actorId: string
): IssuedPdf {
  if (!maySeePayslip(role, actorId, employeeId)) throw new DocumentError(403, 'common.forbiddenAction');
  if (!run) throw notFound();
  if (run.status !== 'paid') throw notIssued();
  if (!employeeIds.includes(employeeId)) throw notFound();
  return issuePdf('payslip', `${run.id}:${employeeId}`, `Payslip ${run.month} ${employeeId}`, 'payslip');
}
