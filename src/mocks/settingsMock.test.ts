import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getResponse } from 'msw';
import { authHandlers, DEMO_PASSWORD } from './authMock';
import { settingsMock } from './settingsMock';
import { accountingSettings } from '../data/accounting';
import { companyProfile, securitySettings } from '../data/systemSettings';
import { decideChange } from '../features/security/sensitiveChanges';

const context = { actorId: 'emp-1' } as Parameters<typeof settingsMock.setCompanyProfile>[1];

async function login(email: string, password: string) {
  const request = new Request(new URL('/api/auth/login', location.origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const response = await getResponse(authHandlers, request);
  if (!response) throw new Error('No handler');
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('company profile API', () => {
  const saved = { ...companyProfile };
  const trn = accountingSettings.trn;
  afterEach(() => {
    Object.assign(companyProfile, saved);
    accountingSettings.trn = trn;
  });

  it('saves a valid profile and shares the TRN with the VAT settings', () => {
    const result = settingsMock.setCompanyProfile(
      {
        ...companyProfile,
        legalName: { en: 'Apexaora Contracting LLC', ar: 'أبيكساورا للمقاولات ذ.م.م' },
        trn: '100384752600011'
      },
      context
    ) as typeof companyProfile & { pendingIdentity?: { id: string } };
    expect(result.updatedBy).toBe('emp-1');
    // S-5: the legal name and a TRN already on file change once the other of the CEO and GM approves.
    expect(result.legalName.en).not.toBe('Apexaora Contracting LLC');
    expect(() => decideChange(result.pendingIdentity!.id, true, 'emp-1', 'ceo')).toThrow('security.changes.err.own');
    decideChange(result.pendingIdentity!.id, true, 'emp-2', 'gm');
    expect(companyProfile.legalName.en).toBe('Apexaora Contracting LLC');
    expect(accountingSettings.trn).toBe('100384752600011');
  });

  it('refuses an invalid profile with the reason per field', () => {
    expect(() => settingsMock.setCompanyProfile({ ...companyProfile, trn: '123' }, context)).toThrow(
      'settings.company.err.trn'
    );
    expect(companyProfile.trn).toBe(saved.trn);
  });
});

describe('sign-in lockout', () => {
  const policy = { ...securitySettings };
  beforeEach(() => Object.assign(securitySettings, { lockoutAttempts: 3, lockoutMinutes: 15 }));
  afterEach(() => Object.assign(securitySettings, policy));

  it('locks an account after the set number of wrong passwords, even for the right one', async () => {
    const email = 'salesengineer@demo.local';
    expect((await login(email, 'wrong-1')).status).toBe(401);
    expect((await login(email, 'wrong-2')).status).toBe(401);
    const third = await login(email, 'wrong-3');
    expect(third.status).toBe(429);
    expect(third.body.message).toBe('auth.errors.locked');
    expect((await login(email, DEMO_PASSWORD)).status).toBe(429);
    // Another account is not affected.
    expect((await login('technician@demo.local', DEMO_PASSWORD)).status).toBe(200);
  });
});
