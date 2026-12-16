import { describe, expect, it } from 'vitest';
import { dryRunLegacyImport } from './engine';
import { canImportLegacyData } from './contracts';

describe('legacy import dry run', () => {
  it('detects creates, updates, rejected rows and duplicate fields', () => {
    const result = dryRunLegacyImport(
      'customers',
      'code,name,email,phone\nCUS-901,Updated,old@example.com,+971500000001\nCUS-902,New,new@example.com,+971500000002\n,Broken,bad,12',
      { code: 'code', name: 'name', email: 'email', phone: 'phone' },
      [{ code: 'CUS-901', email: 'old@example.com' }]
    );
    expect(result).toMatchObject({ toCreate: 1, toUpdate: 1, rejected: 1 });
    expect(result.rows[0].duplicateBy).toBe('code');
    expect(result.rows[2].errors.length).toBeGreaterThan(0);
  });
  it('allows only System Administrator to apply imports', () => {
    expect(canImportLegacyData('systemAdmin')).toBe(true);
    expect(canImportLegacyData('ceo')).toBe(false);
    expect(canImportLegacyData('accountant')).toBe(false);
  });
});
