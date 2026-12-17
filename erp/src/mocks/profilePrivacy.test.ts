import { describe, expect, it } from 'vitest';
import { hrMock } from './backofficeMock';
import { getRole } from '../lib/permissions';

const asRole = (role: Parameters<typeof getRole>[0]) => ({ actorId: getRole(role).userId });

describe('employee profile privacy', () => {
  it('gives salary, bank and identity fields to HR and the Accountant only', async () => {
    const hr = await hrMock.listProfiles(undefined, asRole('hrManager'));
    expect(hr.some((p) => p.basic > 0)).toBe(true);
    const accountant = await hrMock.listProfiles(undefined, asRole('accountant'));
    expect(accountant.some((p) => p.basic > 0)).toBe(true);
    for (const role of ['technician', 'projectManager', 'salesEngineer', 'ceo'] as const) {
      const rows = await hrMock.listProfiles(undefined, asRole(role));
      expect(rows.every((p) => p.basic === 0 && p.allowances === 0 && !p.bankIban && !p.nationalId)).toBe(true);
    }
  });
});
