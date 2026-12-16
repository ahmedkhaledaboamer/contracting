import { bills, paymentFiles, payments } from '../data/finance';
import { suppliers } from '../data/suppliers';
import { companyProfile } from '../data/systemSettings';
import { MockHttpError } from './createHandlers';
import { auditSensitive } from '../features/security/audit';
import {
  pain001Xml,
  paymentFileProblems,
  type CompanyBank,
  type PaymentFile,
  type PaymentFileResult
} from '../features/finance/paymentFile';
import { currentTime } from '../lib/dates';
import { businessDay } from '../utils/periods';

const companyBank = (): CompanyBank => ({
  name: companyProfile.legalName.en,
  iban: companyProfile.iban,
  swift: companyProfile.swift
});

/**
 * INT-03: exports approved supplier payments as one pain.001 bank file. Every payment must be ready (approved, not in
 * another file, both bank accounts on record); the file is all-or-nothing.
 */
export function createPaymentFile(ids: string[], actorId: string): PaymentFileResult {
  const unique = [...new Set(ids)];
  if (!unique.length) throw new MockHttpError(422, 'validation.invalid', { ids: 'finance.pf.none' });
  const company = companyBank();
  const lines = unique.map((id) => {
    const payment = payments.find((p) => p.id === id);
    if (!payment) throw new MockHttpError(404, 'common.notFound');
    const supplier = suppliers.find((s) => s.id === payment.supplierId);
    const problems = paymentFileProblems(payment, supplier, company);
    if (problems.includes('finance.pf.problem.inFile')) throw new MockHttpError(409, 'finance.pf.alreadyInFile');
    if (problems.length || !supplier) throw new MockHttpError(409, 'finance.pf.notReady');
    const bill = bills.find((b) => b.id === payment.billId);
    const remittance = [bill?.code, payment.reference || payment.code].filter(Boolean).join(' / ');
    return { payment, supplier, remittance };
  });
  const now = new Date(currentTime());
  const code = `PF-${String(paymentFiles.length + 1).padStart(4, '0')}`;
  const file: PaymentFile = {
    id: `pf-${paymentFiles.length + 1}`,
    code,
    fileName: `${code}.xml`,
    paymentIds: lines.map((l) => l.payment.id),
    count: lines.length,
    total: Math.round(lines.reduce((s, l) => s + l.payment.amount, 0) * 100) / 100,
    createdBy: actorId,
    createdAt: now.toISOString()
  };
  const xml = pain001Xml(code, file.createdAt, businessDay(now.getTime()), company, lines);
  paymentFiles.push(file);
  lines.forEach((l) => (l.payment.paymentFileId = file.id));
  auditSensitive(actorId, 'finance', `exported bank payment file ${code} with ${lines.length} payment(s)`, code);
  return { file, xml };
}
