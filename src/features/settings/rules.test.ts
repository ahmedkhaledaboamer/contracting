import { describe, expect, it } from 'vitest';
import { companyProfile, securitySettings } from '../../data/systemSettings';
import {
  companyProfileErrors,
  companyProfileSchema,
  isLockedOut,
  isPasswordExpired,
  isValidUaeIban,
  passwordProblems,
  recordFailedSignIn,
  securitySettingsSchema
} from './rules';

const valid = () => ({
  ...companyProfile,
  legalName: { ...companyProfile.legalName },
  address: { ...companyProfile.address }
});

describe('company profile validation', () => {
  it('accepts the seeded Apexaora profile and normalises the IBAN and SWIFT', () => {
    expect(companyProfileErrors(valid())).toEqual({});
    const parsed = companyProfileSchema.parse({ ...valid(), iban: 'ae07 0331 2345 6789 0123 456', swift: 'ebilaead' });
    expect(parsed.iban).toBe('AE070331234567890123456');
    expect(parsed.swift).toBe('EBILAEAD');
  });

  it('checks the UAE IBAN checksum, not only its shape', () => {
    expect(isValidUaeIban('AE070331234567890123456')).toBe(true);
    expect(isValidUaeIban('AE080331234567890123456')).toBe(false);
    expect(isValidUaeIban('GB82WEST12345698765432')).toBe(false);
    expect(isValidUaeIban('AE07033123456789012345')).toBe(false);
  });

  it('names every wrong field with its own reason', () => {
    const errors = companyProfileErrors({
      ...valid(),
      legalName: { en: 'Apexaora Contracting', ar: ' ' },
      trn: '10038475260000',
      phone: '+20 100 000 0000',
      email: 'accounts@',
      website: 'apexaora',
      iban: 'AE080331234567890123456',
      swift: 'NBEGEGCX',
      fiscalYearStartMonth: 13
    });
    expect(errors).toMatchObject({
      'legalName.ar': 'validation.required',
      trn: 'settings.company.err.trn',
      phone: 'settings.company.err.phone',
      email: 'validation.email',
      website: 'settings.company.err.website',
      iban: 'settings.company.err.iban',
      swift: 'settings.company.err.swift',
      fiscalYearStartMonth: 'validation.invalid'
    });
    expect(errors['legalName.en']).toBeUndefined();
  });

  it('accepts only small image logos as data URLs', () => {
    expect(companyProfileErrors({ ...valid(), logo: 'data:image/png;base64,iVBORw0KGgo=' })).toEqual({});
    expect(companyProfileErrors({ ...valid(), logo: 'data:application/pdf;base64,JVBER' }).logo).toBe(
      'settings.company.err.logoType'
    );
    const big = `data:image/png;base64,${'A'.repeat(500 * 1024)}`;
    expect(companyProfileErrors({ ...valid(), logo: big }).logo).toBe('settings.company.err.logoSize');
  });
});

describe('password policy', () => {
  const policy = { passwordMinLength: 10, passwordRequireNumber: true, passwordRequireSymbol: true };

  it('lists what a new password lacks', () => {
    expect(passwordProblems('Demo123!', policy)).toEqual(['settings.security.pw.short|10']);
    expect(passwordProblems('apexaoraerp', policy)).toEqual([
      'settings.security.pw.case',
      'settings.security.pw.number',
      'settings.security.pw.symbol'
    ]);
    expect(passwordProblems('Apexaora2026!', policy)).toEqual([]);
    expect(
      passwordProblems('ApexaoraERP', { ...policy, passwordRequireNumber: false, passwordRequireSymbol: false })
    ).toEqual([]);
  });

  it('lets the demo password through the default policy', () => {
    expect(passwordProblems('Demo123!', securitySettings)).toEqual([]);
  });

  it('expires passwords after the set number of days, never with 0', () => {
    const now = new Date('2026-11-17T08:00:00Z');
    expect(isPasswordExpired('2026-08-19T08:00:00Z', 90, now)).toBe(true);
    expect(isPasswordExpired('2026-08-20T08:00:00Z', 90, now)).toBe(false);
    expect(isPasswordExpired('2020-01-01T00:00:00Z', 0, now)).toBe(false);
  });

  it('locks the account after the set number of failures, and counts again after the lock', () => {
    const lockout = { lockoutAttempts: 3, lockoutMinutes: 15 };
    const t0 = Date.UTC(2026, 10, 17, 8);
    let state = recordFailedSignIn(undefined, lockout, t0);
    state = recordFailedSignIn(state, lockout, t0 + 1000);
    expect(isLockedOut(state, t0 + 2000)).toBe(false);
    state = recordFailedSignIn(state, lockout, t0 + 2000);
    expect(isLockedOut(state, t0 + 3000)).toBe(true);
    expect(isLockedOut(state, t0 + 2000 + 15 * 60_000)).toBe(false);
    expect(recordFailedSignIn(state, lockout, t0 + 16 * 60_000)).toEqual({ count: 1 });
  });

  it('keeps the settings within their limits', () => {
    expect(securitySettingsSchema.safeParse(securitySettings).success).toBe(true);
    expect(securitySettingsSchema.safeParse({ ...securitySettings, sessionTimeoutMinutes: 2 }).success).toBe(false);
    expect(securitySettingsSchema.safeParse({ ...securitySettings, passwordMinLength: 6 }).success).toBe(false);
    expect(securitySettingsSchema.safeParse({ ...securitySettings, lockoutAttempts: 20 }).success).toBe(false);
  });
});
