import { describe, expect, it } from 'vitest';
import { guardAuditor, grantInForce, narrowAuditorRows } from './externalAuditor';
import { dataAccessCategory, dataAccessRows, recordDataAccess } from './dataAccess';
import { isHeld, purgeable, releaseLegalHold, setLegalHold, type LegalHold } from './legalHolds';
import { mayCall } from '../../lib/accessPolicy';

const grant = { from: '2026-01-01', to: '2026-06-30', expiresOn: '2026-12-31' };

describe('ROL-02 external auditor', () => {
  it('reads only the books, inside the period, while the grant is in force', () => {
    expect(guardAuditor('accounting.createEntry', false, {}, grant, null, '2026-12-14')).toEqual({
      error: 'common.forbiddenAction'
    });
    expect(guardAuditor('hr.listProfiles', true, {}, grant, null, '2026-12-14')).toEqual({
      error: 'common.forbiddenAction'
    });
    expect(guardAuditor('accounting.ledger', true, {}, grant, 'gm', '2026-12-14')).toEqual({
      error: 'common.forbiddenAction'
    });
    expect(guardAuditor('accounting.ledger', true, {}, grant, null, '2027-01-01')).toEqual({
      error: 'security.auditor.err.expired'
    });
    expect(
      guardAuditor('accounting.trialBalance', true, { from: '2025-01-01', to: '2026-09-01' }, grant, null, '2026-12-14')
    ).toEqual({
      input: { from: '2026-01-01', to: '2026-06-30' }
    });
    expect(grantInForce(undefined)).toBe(false);
  });

  it('leaves out entries dated outside the period', () => {
    const rows = [{ date: '2025-12-31' }, { date: '2026-03-01' }, { date: '2026-07-01' }];
    expect(narrowAuditorRows('accounting.listEntries', rows, grant)).toEqual([{ date: '2026-03-01' }]);
  });

  it('may call only the read-only books in the access policy', () => {
    expect(mayCall('externalAuditor', 'accounting', 'ledger', true)).toBe(true);
    expect(mayCall('externalAuditor', 'accounting', 'createEntry', false)).toBe(false);
    expect(mayCall('externalAuditor', 'hr', 'listDepartments', true)).toBe(false);
  });
});

describe('08 event integrity: data access log', () => {
  it('records sensitive reads by category, and every read of the auditor', () => {
    expect(dataAccessCategory('hr.payslipPdf', 'hrManager', 'hrManager')).toEqual(['payslip', 'export']);
    expect(dataAccessCategory('hr.listProfiles', 'salesManager', 'salesManager')).toBeUndefined();
    expect(dataAccessCategory('accounting.ledger', 'externalAuditor', 'externalAuditor')).toEqual([
      'auditorRead',
      'view'
    ]);
    const entry = recordDataAccess('ext-1', 'externalAuditor', 'externalAuditor', 'accounting.ledger', undefined, {
      from: '2026-01-01',
      to: '2026-06-30'
    });
    expect(entry).toMatchObject({ category: 'auditorRead', period: '2026-01-01 – 2026-06-30' });
    const rows = dataAccessRows([
      { at: '2099-01-01T00:00:00Z', actorId: 'emp-1', name: 'ledger', format: 'xlsx', rows: 3 }
    ]);
    expect(rows[0]).toMatchObject({ category: 'export', kind: 'export', rows: 3 });
  });
});

describe('08 event integrity: legal holds', () => {
  it('keeps held records and days out of the purge until released', () => {
    const list: LegalHold[] = [];
    expect(() =>
      setLegalHold({ kind: 'record', module: 'finance', recordId: 'INV-1', reason: 'short' }, 'ceo', list)
    ).toThrow('security.hold.err.reason');
    expect(() =>
      setLegalHold(
        { kind: 'range', from: '2026-02-01', to: '2026-01-01', reason: 'Court case 2026/17 papers' },
        'ceo',
        list
      )
    ).toThrow('security.hold.err.range');
    const hold = setLegalHold(
      { kind: 'record', module: 'finance', recordId: 'INV-1', reason: 'Court case 2026/17 papers' },
      'ceo',
      list
    );
    setLegalHold(
      { kind: 'range', from: '2025-03-01', to: '2025-03-02', reason: 'Tax inspection of March 2025' },
      'ceo',
      list
    );
    const entries = [
      { area: 'finance', target: 'INV-1', at: '2024-01-01T08:00:00Z' },
      { area: 'finance', target: 'INV-2', at: '2024-01-01T08:00:00Z' },
      { area: 'sales', target: 'Q-1', at: '2025-03-01T21:00:00Z' }, // 2 March in Dubai
      { area: 'sales', target: 'Q-2', at: '2025-03-02T21:00:00Z' } // 3 March in Dubai
    ];
    expect(isHeld(entries[0], list)).toBe(true);
    expect(purgeable(entries, '2026-01-01', list).map((e) => e.target)).toEqual(['INV-2', 'Q-2']);
    releaseLegalHold(hold.id, 'Case closed by the court', 'ceo', list);
    expect(() => releaseLegalHold(hold.id, 'Case closed by the court', 'ceo', list)).toThrow(
      'security.hold.err.released'
    );
    expect(purgeable(entries, '2026-01-01', list).map((e) => e.target)).toEqual(['INV-1', 'INV-2', 'Q-2']);
  });

  it('only the CEO sets and releases holds', () => {
    expect(mayCall('ceo', 'security', 'setLegalHold', false)).toBe(true);
    expect(mayCall('gm', 'security', 'setLegalHold', false)).toBe(false);
    expect(mayCall('ceo', 'security', 'releaseLegalHold', false)).toBe(true);
  });
});
