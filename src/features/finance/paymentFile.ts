import type { Payment } from '../../types/backoffice';
import type { Supplier } from '../../types/operations';

/**
 * INT-03: the bank payment file. Approved supplier payments waiting for Accounts are exported together as one ISO
 * 20022 Customer Credit Transfer Initiation (pain.001.001.03), the bulk-transfer format UAE banks take through their
 * corporate online banking. The file is uploaded to the bank, which makes the transfers; Accounts then executes each
 * payment with the bank's confirmation as proof, as before. A payment goes into one file only.
 */
export interface PaymentFile {
  id: string;
  code: string;
  fileName: string;
  paymentIds: string[];
  count: number;
  /** In AED, at the rate each payment was approved at. */
  total: number;
  createdBy: string;
  createdAt: string;
}

export interface PaymentFileResult {
  file: PaymentFile;
  xml: string;
}

export interface CompanyBank {
  name: string;
  iban: string;
  swift: string;
}

/** A UAE IBAN is AE + 2 check digits + 19 digits; any other IBAN is 15 to 34 letters and digits. */
const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;
const SWIFT = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const clean = (v?: string) => (v ?? '').replace(/\s+/g, '').toUpperCase();

/** What keeps a payment out of a bank file (translation keys); empty when it can go. */
export function paymentFileProblems(payment: Payment, supplier: Supplier | undefined, company: CompanyBank): string[] {
  const problems: string[] = [];
  if (payment.direction !== 'out' || payment.status !== 'approved') problems.push('finance.pf.problem.notApproved');
  if (payment.paymentFileId) problems.push('finance.pf.problem.inFile');
  if (!IBAN.test(clean(company.iban)) || !SWIFT.test(clean(company.swift)))
    problems.push('finance.pf.problem.companyBank');
  if (supplier?.bankChange) problems.push('finance.pf.problem.bankPending');
  else if (supplier?.iban && !supplier.bankVerified) problems.push('finance.pf.problem.bankUnverified');
  else if (!supplier || !IBAN.test(clean(supplier.iban))) problems.push('finance.pf.problem.supplierIban');
  else if (payment.fx && !SWIFT.test(clean(supplier.swift))) problems.push('finance.pf.problem.supplierSwift');
  return problems;
}

const xmlText = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
/** Bank files take Latin text of limited length. */
const name = (v: string, max = 70) => xmlText(v.slice(0, max));

/** The pain.001.001.03 document of the payments, executed on `day` (YYYY-MM-DD) from the company's account. */
export function pain001Xml(
  code: string,
  createdAt: string,
  day: string,
  company: CompanyBank,
  lines: { payment: Payment; supplier: Supplier; remittance: string }[]
): string {
  const amountOf = (p: Payment) =>
    p.fx ? { ccy: p.fx.currency, value: p.fx.amount } : { ccy: 'AED', value: p.amount };
  const sum = lines.reduce((s, l) => s + amountOf(l.payment).value, 0).toFixed(2);
  const tx = lines
    .map(({ payment, supplier, remittance }) => {
      const amount = amountOf(payment);
      const swift = clean(supplier.swift);
      return (
        '<CdtTrfTxInf>' +
        `<PmtId><EndToEndId>${xmlText(payment.code)}</EndToEndId></PmtId>` +
        `<Amt><InstdAmt Ccy="${amount.ccy}">${amount.value.toFixed(2)}</InstdAmt></Amt>` +
        (swift ? `<CdtrAgt><FinInstnId><BIC>${swift}</BIC></FinInstnId></CdtrAgt>` : '') +
        `<Cdtr><Nm>${name(supplier.name.en)}</Nm></Cdtr>` +
        `<CdtrAcct><Id><IBAN>${clean(supplier.iban)}</IBAN></Id></CdtrAcct>` +
        `<RmtInf><Ustrd>${name(remittance, 140)}</Ustrd></RmtInf>` +
        '</CdtTrfTxInf>'
      );
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03"><CstmrCdtTrfInitn>' +
    `<GrpHdr><MsgId>${xmlText(code)}</MsgId><CreDtTm>${createdAt.slice(0, 19)}</CreDtTm>` +
    `<NbOfTxs>${lines.length}</NbOfTxs><CtrlSum>${sum}</CtrlSum><InitgPty><Nm>${name(company.name)}</Nm></InitgPty></GrpHdr>` +
    `<PmtInf><PmtInfId>${xmlText(code)}-1</PmtInfId><PmtMtd>TRF</PmtMtd><NbOfTxs>${lines.length}</NbOfTxs><CtrlSum>${sum}</CtrlSum>` +
    `<ReqdExctnDt>${day}</ReqdExctnDt><Dbtr><Nm>${name(company.name)}</Nm></Dbtr>` +
    `<DbtrAcct><Id><IBAN>${clean(company.iban)}</IBAN></Id><Ccy>AED</Ccy></DbtrAcct>` +
    `<DbtrAgt><FinInstnId><BIC>${clean(company.swift)}</BIC></FinInstnId></DbtrAgt><ChrgBr>SHAR</ChrgBr>` +
    tx +
    '</PmtInf></CstmrCdtTrfInitn></Document>\n'
  );
}
