import { payMethods } from '../../types/backoffice';
import { z } from 'zod';
import {
  amount,
  choice,
  date,
  email,
  minText,
  numberText,
  optionalEmail,
  optionalText,
  percent,
  phone,
  quantity,
  text
} from '../../lib/validation';
import type { DocumentKind, PaymentProof } from '../../types/backoffice';
import { documentNeedsExpiry } from './complianceEngine';
import { MAX_NON_COMPETE_MONTHS, MAX_PROBATION_MONTHS } from './contractTerms';

export const DOCUMENT_KINDS: DocumentKind[] = [
  'nationalId',
  'residency',
  'passport',
  'labourCard',
  'contract',
  'offerLetter'
];

/** Largest scanned document HR may upload (kept in memory by the mock API). */
const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const DOC_ACCEPT = 'application/pdf,image/*';

/** ROL-02: a job title from HR › Organisation, or a title typed in. */
export const employeeSchema = z
  .object({
    name: text(),
    title: optionalText(),
    titleCode: optionalText().optional(),
    dept: choice(),
    branch: choice(),
    basic: amount(),
    email: email(),
    phone: phone(),
    /** Blank: the head of the department. */
    managerId: optionalText()
  })
  .refine((v) => Boolean(v.title || v.titleCode), { path: ['title'], message: 'validation.required' });

export const candidateSchema = z.object({ name: text(), position: text(), source: text() });

/** Editing a candidate: contact details, rating (1–5) and interview notes. */
export const candidateEditSchema = z.object({
  name: text(),
  position: text(),
  source: text(),
  email: optionalEmail(),
  phone: z
    .string()
    .trim()
    .refine((v) => !v || /^\+?[0-9\s]{8,16}$/.test(v), 'validation.phone'),
  rating: numberText({ min: 1, max: 5, integer: true }),
  notes: optionalText()
});

/** A blank or a whole number from `min` to `max`, with its own message. */
const optionalWhole = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => !v || (/^\d+$/.test(v) && Number(v) >= min && Number(v) <= max), message);

/** HR edits an employee's personal and job data and contract terms. A fixed-term contract needs its end date. */
export const employeeEditSchema = z
  .object({
    probationMonths: optionalWhole(0, MAX_PROBATION_MONTHS, 'hr.terms.err.probation'),
    noticeDays: optionalWhole(0, 365, 'hr.terms.err.days'),
    mohreTransactionNo: z
      .string()
      .trim()
      .refine((v) => !v || /^[A-Za-z0-9]{1,30}$/.test(v), 'hr.terms.err.mohre'),
    annualLeaveDays: optionalWhole(0, 365, 'hr.terms.err.days'),
    weeklyRestDays: z.array(z.string()).refine((v) => v.length < 7, 'hr.terms.err.restDays'),
    nonCompeteMonths: optionalWhole(0, MAX_NON_COMPETE_MONTHS, 'hr.terms.err.nonCompete'),
    salesTargetAmount: z
      .string()
      .trim()
      .refine((v) => !v || (Number(v) > 0 && Number(v) <= 1_000_000_000), 'hr.terms.err.target'),
    salesTargetPeriod: z.string(),
    name: text(),
    title: optionalText(),
    titleCode: optionalText().optional(),
    dept: choice(),
    branch: choice(),
    email: email(),
    phone: phone(),
    managerId: optionalText(),
    nationality: text(),
    nationalId: text(),
    birthDate: date(),
    hireDate: date(),
    contractType: z.enum(['permanent', 'fixedTerm'], { error: 'validation.required' }),
    contractEnd: optionalText(),
    bankIban: z
      .string()
      .trim()
      .refine((v) => !v || /^AE\d{21}$/.test(v.replace(/\s/g, '')), 'hr.edit.ibanInvalid')
  })
  .refine((v) => v.contractType !== 'fixedTerm' || /^\d{4}-\d{2}-\d{2}/.test(v.contractEnd), {
    path: ['contractEnd'],
    message: 'hr.edit.contractEndRequired'
  })
  .refine((v) => !v.salesTargetAmount || v.salesTargetPeriod, {
    path: ['salesTargetPeriod'],
    message: 'hr.terms.err.target'
  });

/** An uploaded scan from a `file` field: optional, at most MAX_DOC_BYTES. */
const scan = z
  .string()
  .transform((v) => (v ? (JSON.parse(v) as PaymentProof) : undefined))
  .refine((f) => !f || (f.size > 0 && f.dataUrl.startsWith('data:')), 'hr.docs.fileInvalid')
  .refine((f) => !f || f.size <= MAX_DOC_BYTES, 'hr.docs.fileTooLarge');

/** HR adds or renews an employee document: kind, number, expiry and (for a new one) the scanned copy. */
export const documentSchema = (requireFile: boolean) =>
  z
    .object({
      employeeId: choice(),
      kind: z.enum(DOCUMENT_KINDS as [DocumentKind, ...DocumentKind[]], { error: 'validation.required' }),
      number: text(),
      /** Optional only for an offer letter (it does not expire). */
      expiry: z
        .string()
        .trim()
        .regex(/^(\d{4}-\d{2}-\d{2}.*)?$/, 'validation.date'),
      file: requireFile ? scan.refine((f) => Boolean(f), 'hr.docs.fileRequired') : scan
    })
    .refine((v) => !documentNeedsExpiry(v.kind) || v.expiry !== '', {
      path: ['expiry'],
      message: 'validation.required'
    });

/** A training record: planned (future course) or already completed. */
export const trainingSchema = z.object({
  employeeId: choice(),
  course: text(),
  provider: text(),
  date: date(),
  hours: numberText({ min: 1, max: 500 }),
  status: z.enum(['planned', 'completed'], { error: 'validation.required' })
});

/** HR changes one employee's pay on a draft run (AED). A note is required for the audit trail. */
export const payrollAdjustmentSchema = z.object({
  allowances: numberText({ min: 0 }),
  overtime: numberText({ min: 0 }),
  deductions: numberText({ min: 0 }),
  note: text(),
  payBy: z.enum(['', ...payMethods]).optional()
});

/** A leave decision: a rejection needs a reason, an approval may carry a comment. */
export const leaveDecisionSchema = (approve: boolean) => z.object({ note: approve ? optionalText() : text() });

export const leaveRequestSchema = z.object({
  employeeId: choice(),
  type: choice(),
  days: quantity(1, 60),
  from: date(),
  reason: optionalText()
});

export const assetAssignSchema = z.object({ employeeId: choice(), returnDue: optionalText() });
export const evaluationScoreSchema = percent(100);

const clock = z
  .string()
  .optional()
  .refine((value) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'attendance.import.invalidTime');

/** HR records a day by hand (HH:mm times). */
export const attendanceManualSchema = z.object({
  employeeId: choice(),
  date: date(),
  status: z.enum(['auto', 'present', 'late', 'absent', 'leave']),
  checkIn: clock,
  checkOut: clock
});

/** HR correction of a recorded day: the reason is required and kept with the original values. */
export const attendanceCorrectionSchema = z.object({
  status: z.enum(['present', 'late', 'absent', 'leave']),
  checkIn: clock,
  checkOut: clock,
  reason: text()
});

/** Editing a planned course; it is completed with its own action. */
export const trainingEditSchema = trainingSchema.omit({ status: true });

/** A company asset in the register (laptop, phone, vehicle, tool…). */
export const assetSchema = z.object({
  kind: z.enum(['laptop', 'phone', 'vehicle', 'tool', 'other'], { error: 'hr.asset.blocked.kind' }),
  name: text(),
  serial: text(),
  purchaseDate: optionalText(),
  notes: optionalText()
});

export const reasonSchema = z.object({ reason: minText(3) });
export const optionalReasonSchema = z.object({ reason: optionalText() });
