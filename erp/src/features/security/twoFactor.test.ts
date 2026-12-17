import { beforeEach, describe, expect, it } from 'vitest';
import { totp } from './totp';
import {
  DEMO_TOTP_SECRET,
  disableTwoFactor,
  enrolTwoFactor,
  isEnrolled,
  resetTwoFactor,
  resetTwoFactorForTests,
  signInStep,
  verifyUserCode
} from './twoFactor';
import { SENSITIVE_TWO_FACTOR_ROLES, isSensitiveRole } from './twoFactorPolicy';

const NOW = 1_800_000_000_000;

describe('two-factor policy and state', () => {
  beforeEach(resetTwoFactorForTests);

  it('lists the sensitive roles once', () => {
    expect([...SENSITIVE_TWO_FACTOR_ROLES].sort()).toEqual(
      ['accountant', 'ceo', 'externalAuditor', 'gm', 'hrManager', 'procurementManager', 'systemAdmin'].sort()
    );
    expect(isSensitiveRole('salesEngineer')).toBe(false);
  });

  it('forces enrolment for a sensitive role and asks others for nothing until they opt in', () => {
    expect(signInStep('emp-1', 'ceo')).toBe('enrol');
    expect(signInStep('emp-45', 'systemAdmin')).toBe('enrol');
    expect(signInStep('emp-46', 'procurementManager')).toBe('enrol');
    expect(signInStep('emp-4', 'salesEngineer')).toBe('none');
  });

  it('enrols with a real TOTP code, then verifies codes once each, and recovery codes once each', async () => {
    await expect(enrolTwoFactor('emp-13', DEMO_TOTP_SECRET, '123456', NOW)).rejects.toThrow('security.2fa.invalid');
    const codes = await enrolTwoFactor('emp-13', DEMO_TOTP_SECRET, await totp(DEMO_TOTP_SECRET, NOW), NOW);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(signInStep('emp-13', 'accountant')).toBe('verify');

    // The step used for enrolment cannot be used again; the next step can.
    expect(await verifyUserCode('emp-13', await totp(DEMO_TOTP_SECRET, NOW), NOW)).toBe(false);
    const later = NOW + 30_000;
    expect(await verifyUserCode('emp-13', await totp(DEMO_TOTP_SECRET, later), later)).toBe(true);

    expect(await verifyUserCode('emp-13', codes[0].toLowerCase(), later)).toBe(true);
    expect(await verifyUserCode('emp-13', codes[0], later)).toBe(false);
  });

  it('no longer accepts the old fixed code 123456', async () => {
    await enrolTwoFactor('emp-4', DEMO_TOTP_SECRET, await totp(DEMO_TOTP_SECRET, NOW), NOW);
    const at = NOW + 60_000;
    const current = await totp(DEMO_TOTP_SECRET, at);
    if (current !== '123456') expect(await verifyUserCode('emp-4', '123456', at)).toBe(false);
    expect(await verifyUserCode('emp-4', current, at)).toBe(true);
  });

  it('lets an optional user turn 2FA off but never a sensitive role; an admin reset forces re-enrolment', async () => {
    await enrolTwoFactor('emp-4', DEMO_TOTP_SECRET, await totp(DEMO_TOTP_SECRET, NOW), NOW);
    await enrolTwoFactor('emp-2', DEMO_TOTP_SECRET, await totp(DEMO_TOTP_SECRET, NOW), NOW);
    const at = NOW + 30_000;
    await expect(disableTwoFactor('emp-2', 'gm', await totp(DEMO_TOTP_SECRET, at), at)).rejects.toThrow(
      'security.2fa.mandatory'
    );
    await disableTwoFactor('emp-4', 'salesEngineer', await totp(DEMO_TOTP_SECRET, at), at);
    expect(isEnrolled('emp-4')).toBe(false);
    resetTwoFactor('emp-2');
    expect(signInStep('emp-2', 'gm')).toBe('enrol');
  });
});
