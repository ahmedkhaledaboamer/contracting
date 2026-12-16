import { describe, expect, it } from 'vitest';
import { defaultFinance } from '../../config/settingsDefaults';
import { companyProfile as company } from '../../data/systemSettings';
import { nextCode, updateSequence } from '../../data/settings';

describe('SRF-04 / GEN-01', () => {
  it('restarts a series every month: PREFIX-YYYYMM-NNN', () => {
    const d = new Date();
    const month = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    updateSequence({ id: 'campaign', monthly: true });
    expect(nextCode('campaign')).toBe(`MKT-${month}-001`);
    expect(nextCode('campaign')).toBe(`MKT-${month}-002`);
    updateSequence({ id: 'campaign', monthly: false });
  });

  it('ships no real-looking addresses as defaults', () => {
    expect(defaultFinance.alertEmails).toEqual([]);
    expect(company.email).toMatch(/@example\.com$/);
  });
});
