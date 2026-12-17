import { z } from 'zod';
import type { Tone } from '../../components/ui/Badge';
import { systemById } from '../../config/systems';
import type { Formatter } from '../../lib/format';
import { guaranteeKeys, ipcKeys, subcontractKeys, subcontractorKeys } from '../../lib/api/queryKeys';
import { useList } from '../../lib/api/useCommand';
import {
  amount,
  choice,
  choices,
  date,
  minText,
  numberText,
  optionalEmail,
  optionalText,
  percent,
  phone,
  text
} from '../../lib/validation';
import type { SystemId } from '../../types/domain';
import type {
  GuaranteeInput,
  GuaranteeKind,
  GuaranteeStatus,
  IpcStatus,
  SubcontractCertificateInput,
  SubcontractCertificateStatus,
  SubcontractorInput,
  SubcontractorStatus,
  SubcontractStatus
} from '../../types/contracting';
import type { DocumentAlert } from './subcontract';
import { contractingRepository } from './repository';

/** Hooks, form rules and display helpers of the Contracting screens. */
export const useIpcs = (enabled = true) => useList(ipcKeys.list(), contractingRepository.listIpcs, { enabled });
export const useSubcontractors = (enabled = true) =>
  useList(subcontractorKeys.list(), contractingRepository.listSubcontractors, { enabled });
export const useSubcontracts = (enabled = true) =>
  useList(subcontractKeys.list(), contractingRepository.listSubcontracts, { enabled });
export const useGuarantees = (enabled = true) =>
  useList(guaranteeKeys.list(), contractingRepository.listGuarantees, { enabled });
/** The open tenders a bid bond may be registered for; only those who register guarantees read them. */
export const useTenders = (enabled = true) =>
  useList(guaranteeKeys.list({ of: 'tenders' }), contractingRepository.listTenders, { enabled });
export const useSubcontractCertificates = (enabled = true) =>
  useList(subcontractKeys.list({ of: 'certificates' }), contractingRepository.listSubcontractCertificates, {
    enabled
  });

/** A business day (YYYY-MM-DD) as text, the same day whatever the device's time zone. */
export const dayText = (f: Formatter, day: string | undefined) => (day ? f.date(`${day.slice(0, 10)}T12:00:00`) : '—');

/** A certificate's period, as text. */
export const periodText = (f: Formatter, c: { periodFrom: string; periodTo: string }) =>
  `${dayText(f, c.periodFrom)} – ${dayText(f, c.periodTo)}`;

/** Trades by name, in the reader's language. */
export const tradeText = (f: Formatter, ids: SystemId[]) =>
  ids.map((id) => f.l(systemById[id]?.label) || id).join(f.isRtl ? '، ' : ', ');

export const ipcTone: Record<IpcStatus, Tone> = {
  draft: 'neutral',
  submitted: 'info',
  certified: 'primary',
  rejected: 'danger',
  invoiced: 'success'
};

export const subcontractorTone: Record<SubcontractorStatus, Tone> = { active: 'success', inactive: 'neutral' };

export const subcontractTone: Record<SubcontractStatus, Tone> = {
  draft: 'neutral',
  active: 'primary',
  completed: 'success',
  terminated: 'danger'
};

export const spcTone: Record<SubcontractCertificateStatus, Tone> = {
  draft: 'info',
  approved: 'primary',
  billed: 'success',
  rejected: 'danger'
};

export const guaranteeTone: Record<GuaranteeStatus, Tone> = {
  active: 'primary',
  released: 'success',
  expired: 'danger',
  claimed: 'violet',
  cancelled: 'neutral'
};

/** A licence or insurance that runs out within 30 days, or has run out. */
export const alertTone: Record<DocumentAlert, Tone> = { expiring: 'warning', expired: 'danger' };

/** A day, or nothing. */
const optionalDay = () =>
  z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'validation.date');

export const ipcCreateSchema = z
  .object({ projectId: choice(), periodFrom: optionalDay(), periodTo: date() })
  .refine((v) => !v.periodFrom || v.periodTo >= v.periodFrom, {
    path: ['periodTo'],
    message: 'contracting.ipc.err.period'
  });

export const ipcCertifySchema = z.object({
  consultantReference: text(),
  certifiedOn: date(),
  certifiedNet: amount()
});

/** The reason for returning or rejecting something, or for terminating an agreement. */
export const reasonSchema = z.object({ reason: minText(3) });
export const ipcRejectSchema = reasonSchema;

/** The subcontractor form: both names, and the supplier account its bills go through (optional). */
export const subcontractorSchema = z
  .object({
    nameEn: text(),
    nameAr: text(),
    trades: choices<SystemId>(),
    contactPerson: text(),
    phone: phone(),
    email: optionalEmail(),
    licenceNo: text(),
    licenceExpiry: date(),
    insuranceExpiry: date(),
    rating: choice(),
    status: choice<SubcontractorStatus>(),
    supplierId: z.string()
  })
  .transform((v): SubcontractorInput => ({
    name: { en: v.nameEn, ar: v.nameAr },
    trades: v.trades,
    contactPerson: v.contactPerson,
    phone: v.phone,
    email: v.email,
    licenceNo: v.licenceNo,
    licenceExpiry: v.licenceExpiry,
    insuranceExpiry: v.insuranceExpiry,
    rating: Number(v.rating),
    status: v.status,
    supplierId: v.supplierId || undefined
  }));

export const subcontractSchema = z
  .object({
    subcontractorId: choice(),
    projectId: choice(),
    scope: text(),
    trades: choices<SystemId>(),
    value: amount(),
    retentionPercent: percent(),
    advancePercent: percent(),
    startDate: date(),
    endDate: date()
  })
  .refine((v) => v.endDate >= v.startDate, { path: ['endDate'], message: 'contracting.sct.err.dates' });

/** The certificate form: the work done to date as an amount or as a percentage, and this period's back-charges. */
const spcFields = {
  periodEnd: date(),
  basis: z.enum(['amount', 'percent'], { error: 'validation.required' }),
  cumulativeAmount: z.string(),
  cumulativePercent: z.string(),
  backCharges: numberText({ min: 0 }),
  backChargeNote: optionalText()
};

interface SpcValues {
  periodEnd: string;
  basis: 'amount' | 'percent';
  cumulativeAmount: string;
  cumulativePercent: string;
  backCharges: number;
  backChargeNote: string;
}

/** Only the field of the chosen basis is shown, so only that one is checked. */
const workField = (v: SpcValues) => (v.basis === 'amount' ? 'cumulativeAmount' : 'cumulativePercent');

function checkSpc(v: SpcValues, ctx: z.RefinementCtx) {
  const field = workField(v);
  const rule = v.basis === 'amount' ? numberText({ min: 0 }) : percent();
  const result = rule.safeParse(v[field]);
  if (!result.success)
    ctx.addIssue({ code: 'custom', path: [field], message: result.error.issues[0]?.message ?? 'validation.number' });
  if (v.backCharges > 0 && !v.backChargeNote)
    ctx.addIssue({ code: 'custom', path: ['backChargeNote'], message: 'contracting.spc.err.backChargeNote' });
}

const spcInput = (v: SpcValues): Omit<SubcontractCertificateInput, 'agreementId'> => ({
  periodEnd: v.periodEnd,
  basis: v.basis,
  cumulative: Number(v[workField(v)]),
  backCharges: v.backCharges,
  backChargeNote: v.backChargeNote || undefined
});

export const spcCreateSchema = z
  .object({ agreementId: choice(), ...spcFields })
  .superRefine(checkSpc)
  .transform((v): SubcontractCertificateInput => ({ agreementId: v.agreementId, ...spcInput(v) }));

export const spcEditSchema = z.object(spcFields).superRefine(checkSpc).transform(spcInput);

/** Registering a guarantee: a project for every type but a bid bond, which may name its tender instead. */
export const guaranteeSchema = z
  .object({
    kind: choice<GuaranteeKind>(),
    bankName: text(),
    bankReference: text(),
    beneficiary: text(),
    projectId: z.string(),
    dealId: z.string(),
    amount: amount(),
    issueDate: date(),
    expiryDate: date(),
    marginPercent: percent(),
    notes: optionalText()
  })
  .superRefine((v, ctx) => {
    if (v.kind !== 'bidBond' && !v.projectId)
      ctx.addIssue({ code: 'custom', path: ['projectId'], message: 'contracting.lg.err.project' });
    if (v.expiryDate <= v.issueDate)
      ctx.addIssue({ code: 'custom', path: ['expiryDate'], message: 'contracting.lg.err.expiryDate' });
  })
  .transform((v): GuaranteeInput => ({
    kind: v.kind,
    bankName: v.bankName,
    bankReference: v.bankReference,
    beneficiary: v.beneficiary,
    projectId: v.projectId || undefined,
    dealId: v.kind === 'bidBond' && v.dealId ? v.dealId : undefined,
    amount: v.amount,
    issueDate: v.issueDate,
    expiryDate: v.expiryDate,
    marginPercent: v.marginPercent,
    notes: v.notes || undefined
  }));

/** The bank's amendment: an expiry later than the current one. */
export const guaranteeExtendSchema = (current: string) =>
  z
    .object({ expiryDate: date(), note: optionalText() })
    .refine((v) => v.expiryDate > current, { path: ['expiryDate'], message: 'contracting.lg.err.extension' });

export const guaranteeReleaseSchema = z.object({ date: date(), note: optionalText() });

/** What the bank paid out: no more than the guarantee. */
export const guaranteeClaimSchema = (max: number) =>
  z.object({ amount: numberText({ min: 0.01, max }), date: date(), note: optionalText() });
