import type { L, SystemId } from './domain';

/*
 * The Contracting module (src/features/contracting): client payment certificates (IPCs), subcontractors with their
 * agreements and certificates, and letters of guarantee. Dates without a time are business days (YYYY-MM-DD);
 * `at` fields are instants (ISO).
 */

/* ---------- Payment certificates (IPC, المستخلصات) ---------- */

export type IpcStatus = 'draft' | 'submitted' | 'certified' | 'rejected' | 'invoiced';
export const ipcStatuses: IpcStatus[] = ['draft', 'submitted', 'certified', 'rejected', 'invoiced'];

/**
 * One BOQ line of a certificate. The rate, the approved quantity and the previous figures are taken from the
 * project each time the draft is saved, and frozen once it is submitted, so a certified document never changes.
 */
export interface IpcLine {
  boqItemId: string;
  /** The line's name when the certificate was prepared. */
  name: L;
  system: SystemId;
  /** Contract quantity plus approved variations. */
  approvedQty: number;
  unitRate: number;
  /** The cumulative quantity of the last certified certificate (0 on the first). */
  previousQty: number;
  /** What the last certified certificate valued the line at to date. */
  previousAmount: number;
  /** Measured to date: entered by the project team, defaulted from the approved site progress. */
  cumulativeQty: number;
}

/** A back-charge, penalty or other deduction of this period. */
export interface IpcDeduction {
  label: string;
  amount: number;
}

/** What the earlier certified certificates of the project hand on to this one. */
export interface IpcCarry {
  /** Retention held to date. */
  retention: number;
  /** Advance payment recovered to date. */
  advanceRecovery: number;
  /** Claimed by earlier certificates and not certified by the consultant: claimed again on this one. */
  uncertified: number;
}

export type IpcAction = 'created' | 'edited' | 'submitted' | 'certified' | 'rejected' | 'reopened' | 'invoiced';

export interface IpcEvent {
  action: IpcAction;
  by: string;
  at: string;
  note?: string;
}

export interface PaymentCertificate {
  id: string;
  code: string;
  projectId: string;
  /** Running number within the project: 1, 2, 3… */
  number: number;
  periodFrom: string;
  periodTo: string;
  lines: IpcLine[];
  retentionPercent: number;
  advanceRecoveryPercent: number;
  /** The project's advance payment, recovered over the certificates; 0 when it has none. */
  advanceAmount: number;
  /** The client's VAT rate. */
  vatRate: number;
  deductions: IpcDeduction[];
  carry: IpcCarry;
  status: IpcStatus;
  createdBy: string;
  createdAt: string;
  /** Maker-checker: whoever prepared or changed it never records the consultant's decision on it. */
  makers: string[];
  submittedAt?: string;
  consultantReference?: string;
  /** The net amount (before VAT) the consultant certified for payment; it may be lower than the claim. */
  certifiedNet?: number;
  /** The date of the consultant's certificate. */
  certifiedOn?: string;
  certifiedBy?: string;
  rejectionReason?: string;
  /**
   * The customer invoices raised for it, oldest first (rejected and void ones included): one, or one per
   * installment of the payment schedule when the certified amount spans two.
   */
  invoiceIds?: string[];
  history: IpcEvent[];
}

export interface IpcLineFigures {
  previousAmount: number;
  cumulativeAmount: number;
  thisQty: number;
  thisAmount: number;
}

/** A certificate worked out (src/features/contracting/ipc.ts). */
export interface IpcFigures {
  lines: IpcLineFigures[];
  grossCumulative: number;
  grossPrevious: number;
  grossThis: number;
  retentionCumulative: number;
  retentionPrevious: number;
  retentionThis: number;
  advanceCumulative: number;
  advancePrevious: number;
  advanceThis: number;
  deductions: number;
  /** Gross this period less this period's retention, advance recovery and deductions. */
  net: number;
  /** Claimed again: what earlier certificates claimed and the consultant did not certify. */
  carried: number;
  /** Net plus what is claimed again: the amount claimed before VAT. */
  due: number;
  vat: number;
  total: number;
}

/** One of a certificate's customer invoices, as its page shows it. */
export interface IpcInvoice {
  id: string;
  code: string;
  status: string;
  net: number;
  total: number;
  paid: number;
}

/** A certificate as the API lists it: the record, its figures and its invoices. */
export interface IpcView extends PaymentCertificate {
  figures: IpcFigures;
  invoices: IpcInvoice[];
  /** What is certified and not on a live (neither rejected nor void) invoice yet, before VAT. */
  uninvoiced: number;
}

export interface IpcCreateInput {
  projectId: string;
  /** Empty: the day after the last certified period ended (the project's start on the first certificate). */
  periodFrom?: string;
  periodTo: string;
}

export interface IpcUpdateInput {
  id: string;
  periodFrom: string;
  periodTo: string;
  retentionPercent: number;
  advanceRecoveryPercent: number;
  lines: { boqItemId: string; cumulativeQty: number }[];
  deductions: IpcDeduction[];
}

export interface IpcCertifyInput {
  id: string;
  consultantReference: string;
  certifiedNet: number;
  certifiedOn: string;
}

/* ---------- Subcontractors (مقاولو الباطن) ---------- */

export type SubcontractorStatus = 'active' | 'inactive';

export interface SubcontractorInput {
  name: L;
  trades: SystemId[];
  contactPerson: string;
  phone: string;
  email: string;
  licenceNo: string;
  licenceExpiry: string;
  insuranceExpiry: string;
  /** 1 to 5. */
  rating: number;
  status: SubcontractorStatus;
  /** The supplier account its bills and payments go through (Procurement › Suppliers). */
  supplierId?: string;
}

export interface Subcontractor extends SubcontractorInput {
  id: string;
  code: string;
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type SubcontractStatus = 'draft' | 'active' | 'completed' | 'terminated';
export const subcontractStatuses: SubcontractStatus[] = ['draft', 'active', 'completed', 'terminated'];

export interface SubcontractInput {
  subcontractorId: string;
  projectId: string;
  scope: string;
  trades: SystemId[];
  /** AED before VAT. */
  value: number;
  retentionPercent: number;
  /** Advance paid to the subcontractor, as a percent of the value; recovered from its certificates. */
  advancePercent: number;
  startDate: string;
  endDate: string;
}

export interface SubcontractEvent {
  action: 'created' | 'edited' | 'active' | 'completed' | 'terminated';
  by: string;
  at: string;
  note?: string;
}

export interface SubcontractAgreement extends SubcontractInput {
  id: string;
  code: string;
  status: SubcontractStatus;
  createdBy: string;
  createdAt: string;
  history: SubcontractEvent[];
}

/** An agreement as the API lists it, with the work certified on it so far. */
export interface SubcontractView extends SubcontractAgreement {
  /** Cumulative work of its last approved or billed certificate. */
  certified: number;
  /** Retention held on it to date. */
  retentionHeld: number;
}

/** Signing (draft to active), completion or termination (with the reason) of an agreement. */
export interface SubcontractStatusInput {
  id: string;
  status: Exclude<SubcontractStatus, 'draft'>;
  note?: string;
}

export type SubcontractCertificateStatus = 'draft' | 'approved' | 'billed' | 'rejected';
export const subcontractCertificateStatuses: SubcontractCertificateStatus[] = [
  'draft',
  'approved',
  'billed',
  'rejected'
];

/** What the earlier approved certificates of an agreement hand on to the next one. */
export interface SubcontractPrevious {
  amount: number;
  retention: number;
  advanceRecovery: number;
}

export interface SubcontractCertificate {
  id: string;
  code: string;
  agreementId: string;
  number: number;
  periodEnd: string;
  /** Work done to date, AED before VAT. */
  cumulativeAmount: number;
  backCharges: number;
  backChargeNote?: string;
  /** The agreement's terms and the earlier certificates when it was saved; frozen once approved. */
  agreementValue: number;
  retentionPercent: number;
  advancePercent: number;
  vatRate: number;
  previous: SubcontractPrevious;
  status: SubcontractCertificateStatus;
  createdBy: string;
  createdAt: string;
  /** Maker-checker: whoever prepared or changed it does not approve it. */
  makers: string[];
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  /** The supplier bill it was turned into. */
  billId?: string;
  history: {
    action: 'created' | 'edited' | 'approved' | 'rejected' | 'billed';
    by: string;
    at: string;
    note?: string;
  }[];
}

/** A subcontractor certificate worked out (src/features/contracting/subcontract.ts). */
export interface SubcontractFigures {
  previousAmount: number;
  cumulativeAmount: number;
  thisAmount: number;
  /** Cumulative work as a percent of the agreement value. */
  percentComplete: number;
  retentionCumulative: number;
  retentionThis: number;
  /** The advance paid on the agreement. */
  advance: number;
  advanceCumulative: number;
  advanceThis: number;
  backCharges: number;
  net: number;
  vat: number;
  total: number;
}

export interface SubcontractCertificateView extends SubcontractCertificate {
  figures: SubcontractFigures;
  bill?: { code: string; status: string; paid: number };
}

export interface SubcontractCertificateInput {
  agreementId: string;
  periodEnd: string;
  /** Work done to date as an amount, or as a percent of the agreement value. */
  basis: 'amount' | 'percent';
  cumulative: number;
  backCharges: number;
  backChargeNote?: string;
}

/* ---------- Letters of guarantee (خطابات الضمان) ---------- */

export type GuaranteeKind = 'bidBond' | 'performance' | 'advancePayment' | 'retention';
export const guaranteeKinds: GuaranteeKind[] = ['bidBond', 'performance', 'advancePayment', 'retention'];

export type GuaranteeStatus = 'active' | 'released' | 'expired' | 'claimed' | 'cancelled';
export const guaranteeStatuses: GuaranteeStatus[] = ['active', 'released', 'expired', 'claimed', 'cancelled'];

export interface GuaranteeInput {
  kind: GuaranteeKind;
  bankName: string;
  bankReference: string;
  beneficiary: string;
  projectId?: string;
  /** A bid bond for a tender not won yet: the opportunity it was issued for. */
  dealId?: string;
  amount: number;
  issueDate: string;
  expiryDate: string;
  /** Cash margin the bank holds against it, as a percent of the amount. */
  marginPercent: number;
  notes?: string;
}

export interface GuaranteeExtension {
  from: string;
  to: string;
  by: string;
  at: string;
  note?: string;
}

export interface Guarantee extends GuaranteeInput {
  id: string;
  code: string;
  status: GuaranteeStatus;
  extensions: GuaranteeExtension[];
  release?: { date: string; by: string; at: string; note?: string };
  claim?: { amount: number; date: string; by: string; at: string; note?: string };
  cancellation?: { by: string; at: string; reason: string };
  createdBy: string;
  createdAt: string;
}

/** A guarantee as the API lists it: its status today and the opportunity a bid bond is for. */
export interface GuaranteeView extends Guarantee {
  /** `expired` once past its expiry while still active. */
  effectiveStatus: GuaranteeStatus;
  daysToExpiry: number;
  expiringSoon: boolean;
  margin: number;
  /** The project's code and title, or a bid bond's opportunity: shown to readers who may not open them. */
  project?: { code: string; title: L };
  deal?: { code: string; title: L };
}

/** An open opportunity a bid bond may be issued for. */
export interface TenderOption {
  id: string;
  code: string;
  title: L;
  clientId: string;
}

/** The bank's amendment: a later expiry. */
export interface GuaranteeExtendInput {
  id: string;
  expiryDate: string;
  note?: string;
}

/** The beneficiary handed it back, or the bank confirmed it is released. */
export interface GuaranteeReleaseInput {
  id: string;
  date: string;
  note?: string;
}

/** The beneficiary called it: what the bank paid out. */
export interface GuaranteeClaimInput {
  id: string;
  amount: number;
  date: string;
  note?: string;
}

/** Withdrawn before it was used (issued in error, or the tender was not submitted). */
export interface GuaranteeCancelInput {
  id: string;
  reason: string;
}
