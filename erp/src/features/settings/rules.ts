import { z } from 'zod';
import type { SecuritySettings } from '../../data/systemSettings';
import { withValue } from '../../lib/validation';

/* ---------- Company profile ---------- */

/** UAE IBAN: AE, 2 check digits, 3-digit bank code and 16-digit account number, with a valid ISO 13616 checksum. */
export function isValidUaeIban(value: string): boolean {
  const iban = value.replace(/\s/g, '').toUpperCase();
  if (!/^AE\d{21}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

/** Largest logo kept as a data URL. */
export const MAX_LOGO_BYTES = 300 * 1024;

const required = (max: number) =>
  z.string().trim().min(1, 'validation.required').max(max, withValue('settings.company.err.tooLong', max));

/** The company profile as the form sends it. The API checks the same rules. */
export const companyProfileSchema = z.object({
  legalName: z.object({ en: required(120), ar: required(120) }),
  tradeLicence: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9/-]{3,29}$/, 'settings.company.err.licence'),
  trn: z
    .string()
    .trim()
    .regex(/^\d{15}$/, 'settings.company.err.trn'),
  address: z.object({ en: required(200), ar: required(200) }),
  phone: z
    .string()
    .trim()
    .regex(/^\+971[\s-]?\d(?:[\s-]?\d){6,9}$/, 'settings.company.err.phone'),
  email: z.string().trim().email('validation.email'),
  website: z.union([
    z.literal(''),
    z
      .string()
      .trim()
      .regex(/^https?:\/\/[^\s.]+\.[^\s]{2,}$/i, 'settings.company.err.website')
  ]),
  logo: z.union([
    z.literal(''),
    z
      .string()
      .regex(/^data:image\/(png|jpeg|svg\+xml|webp);base64,/, 'settings.company.err.logoType')
      .refine(
        (v) => Math.floor((v.length - v.indexOf(',') - 1) * 0.75) <= MAX_LOGO_BYTES,
        'settings.company.err.logoSize'
      )
  ]),
  bankName: required(80),
  iban: z
    .string()
    .transform((v) => v.replace(/\s/g, '').toUpperCase())
    .refine(isValidUaeIban, 'settings.company.err.iban'),
  swift: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}AE[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'settings.company.err.swift'),
  invoiceFooter: z.string().trim().max(400, withValue('settings.company.err.tooLong', 400)),
  quotationTerms: z.object({
    en: z.string().trim().max(4000, withValue('settings.company.err.tooLong', 4000)),
    ar: z.string().trim().max(4000, withValue('settings.company.err.tooLong', 4000))
  }),
  fiscalYearStartMonth: z.number().int().min(1, 'validation.invalid').max(12, 'validation.invalid'),
  defaultLanguage: z.enum(['en', 'ar'])
});

export type CompanyProfileInput = z.input<typeof companyProfileSchema>;

/** The first problem per field (dotted path, e.g. `legalName.ar`), as translation keys; empty when valid. */
export function companyProfileErrors(input: unknown): Record<string, string> {
  const parsed = companyProfileSchema.safeParse(input);
  if (parsed.success) return {};
  const errors: Record<string, string> = {};
  parsed.error.issues.forEach((issue) => {
    const path = issue.path.join('.');
    errors[path] ??= issue.message;
  });
  return errors;
}

/** Groups an IBAN in fours for reading: AE07 0331 2345 … */
export const formatIban = (iban: string) => iban.replace(/(.{4})/g, '$1 ').trim();

/* ---------- Security ---------- */

export const securitySettingsSchema = z.object({
  sessionTimeoutMinutes: z
    .number()
    .int()
    .min(5, withValue('validation.min', 5))
    .max(480, withValue('validation.max', 480)),
  reauthMinutes: z.number().int().min(1, withValue('validation.min', 1)).max(60, withValue('validation.max', 60)),
  passwordMinLength: z.number().int().min(8, withValue('validation.min', 8)).max(64, withValue('validation.max', 64)),
  passwordRequireNumber: z.boolean(),
  passwordRequireSymbol: z.boolean(),
  passwordExpiryDays: z
    .number()
    .int()
    .min(0, withValue('validation.min', 0))
    .max(365, withValue('validation.max', 365)),
  lockoutAttempts: z.number().int().min(3, withValue('validation.min', 3)).max(10, withValue('validation.max', 10)),
  lockoutMinutes: z.number().int().min(1, withValue('validation.min', 1)).max(1440, withValue('validation.max', 1440)),
  backupFrequency: z.enum(['hourly', 'daily', 'weekly'])
});

type PasswordPolicy = Pick<SecuritySettings, 'passwordMinLength' | 'passwordRequireNumber' | 'passwordRequireSymbol'>;

/**
 * What a new password lacks under the policy, as translation keys (a length key carries the minimum after `|`).
 * Upper and lower case letters are always required.
 */
export function passwordProblems(password: string, policy: PasswordPolicy): string[] {
  const problems: string[] = [];
  if (password.length < policy.passwordMinLength)
    problems.push(withValue('settings.security.pw.short', policy.passwordMinLength));
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) problems.push('settings.security.pw.case');
  if (policy.passwordRequireNumber && !/\d/.test(password)) problems.push('settings.security.pw.number');
  if (policy.passwordRequireSymbol && !/[^A-Za-z0-9]/.test(password)) problems.push('settings.security.pw.symbol');
  return problems;
}

/** Whether a password set on `changedAt` has expired by `now` (0 days = never). */
export function isPasswordExpired(changedAt: string, expiryDays: number, now = new Date()): boolean {
  if (expiryDays <= 0) return false;
  return now.getTime() - new Date(changedAt).getTime() >= expiryDays * 86_400_000;
}

export interface FailedSignIns {
  count: number;
  lockedUntil?: number;
}

type LockoutPolicy = Pick<SecuritySettings, 'lockoutAttempts' | 'lockoutMinutes'>;

/** Whether the account is locked at `now` (milliseconds). */
export const isLockedOut = (state: FailedSignIns | undefined, now: number) =>
  state?.lockedUntil !== undefined && state.lockedUntil > now;

/**
 * Records a failed sign-in: after `lockoutAttempts` failures in a row the account is locked for `lockoutMinutes`,
 * and the count starts again when the lock ends.
 */
export function recordFailedSignIn(
  state: FailedSignIns | undefined,
  policy: LockoutPolicy,
  now: number
): FailedSignIns {
  const expired = state?.lockedUntil !== undefined && state.lockedUntil <= now;
  const count = (expired || !state ? 0 : state.count) + 1;
  return count >= policy.lockoutAttempts ? { count, lockedUntil: now + policy.lockoutMinutes * 60_000 } : { count };
}
