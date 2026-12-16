import { beforeEach, describe, expect, it } from 'vitest';
import { securityMock } from './securityMock';
import { userAccounts } from '../features/security/engine';
import { decideChange, listChanges, resetSensitiveChangesForTests } from '../features/security/sensitiveChanges';
import { setSalaryAccount, updateEmployee } from '../features/backoffice/engine';
import { profileOf } from '../data/hr';
import { employees } from '../data/employees';
import { getRole } from '../lib/permissions';
import { REAUTH_OPERATIONS } from '../features/auth/reauth';
import { auditSensitive } from '../features/security/audit';
import { auditLogFor } from './auditDiff';
import { settingsMock } from './settingsMock';
import {
  portalLegal,
  resetLegalTextsForTests,
  type LegalTextEntry,
  type LegalTextKind
} from '../features/settings/legalTexts';
import { deleteReport, reportsFor, saveReport, saveReportSchedule, updateReport } from '../features/insights/engine';

const as = (role: Parameters<typeof getRole>[0]) =>
  ({ actorId: getRole(role).userId }) as Parameters<typeof securityMock.assignRole>[1];

describe('changes that take a second person (S-6, ROL-01)', () => {
  beforeEach(() => resetSensitiveChangesForTests());

  it('a sensitive role given by the System Administrator waits for the CEO or GM', async () => {
    const target = userAccounts.find((a) => a.role === 'technicalManager' && !a.extraRoles?.length)!;
    const change = (await securityMock.setUserRoles(
      { employeeId: target.employeeId, roles: ['procurementManager'] },
      as('systemAdmin')
    )) as { id: string; kind: string };
    expect(change.kind).toBe('roleGrant');
    expect(target.extraRoles ?? []).toEqual([]);
    expect(() => securityMock.decideSensitiveChange({ id: change.id, approve: true }, as('accountant'))).toThrow();
    await securityMock.decideSensitiveChange({ id: change.id, approve: true }, as('gm'));
    expect(target.extraRoles).toEqual(['procurementManager']);
    expect(REAUTH_OPERATIONS).toEqual(
      expect.arrayContaining(['security.decideSensitiveChange', 'insights.setCompanyProfile'])
    );
  });

  it('a salary IBAN already on file changes only through its own call, when Accounts approves', () => {
    const employee = employees.find((e) => profileOf(e.id)?.bankIban)!;
    const profile = profileOf(employee.id)!;
    const before = profile.bankIban;
    const hr = getRole('hrManager').userId;
    expect(() =>
      updateEmployee(
        employee.id,
        {
          name: employee.name.en,
          title: employee.title.en,
          dept: employee.dept,
          branch: employee.branch,
          email: employee.email,
          phone: employee.phone,
          managerId: profile.managerId,
          nationality: profile.nationality.en,
          nationalId: profile.nationalId,
          birthDate: profile.birthDate,
          hireDate: profile.hireDate,
          contractType: profile.contractType,
          contractEnd: profile.contractEnd,
          bankIban: 'AE630330000010123456789'
        } as Parameters<typeof updateEmployee>[1],
        hr
      )
    ).toThrow('hr.edit.ibanSeparate');
    expect(listChanges(getRole('accountant').userId, 'accountant')).toHaveLength(0);
    expect(() => setSalaryAccount(employee.id, 'GB00', hr)).toThrow('hr.edit.ibanInvalid');
    expect(setSalaryAccount(employee.id, 'AE63 0330 0000 1012 3456 789', hr)).toHaveProperty('kind', 'salaryIban');
    expect(profile.bankIban).toBe(before);
    const [change] = listChanges(getRole('accountant').userId, 'accountant');
    expect(change.after.bankIban).toBe('••••6789');
    expect(() => securityMock.decideSensitiveChange({ id: change.id, approve: true }, as('gm'))).toThrow();
    securityMock.decideSensitiveChange({ id: change.id, approve: true }, as('accountant'));
    expect(profile.bankIban).toBe('AE630330000010123456789');
  });
});

describe('the portal legal texts wait for the CEO or GM', () => {
  beforeEach(() => {
    resetSensitiveChangesForTests();
    resetLegalTextsForTests();
  });
  const save = (kind: LegalTextKind, en: string, role: Parameters<typeof getRole>[0]) =>
    settingsMock.setLegalText({ kind, text: { en, ar: `${en} ع` } }, as(role)) as LegalTextEntry;

  it('a change is published only once someone else of the CEO and GM approves it', () => {
    const saved = save('portalTerms', 'Terms v1', 'systemAdmin');
    expect(saved.version).toBe(0);
    expect(saved.pending).toMatchObject({ kind: 'legalText', target: 'portalTerms', status: 'pending' });
    expect(portalLegal().terms).toBeUndefined();
    expect(() => save('portalTerms', 'Terms other', 'gm')).toThrow('security.changes.err.pending');
    expect(() =>
      securityMock.decideSensitiveChange({ id: saved.pending!.id, approve: true }, as('accountant'))
    ).toThrow();
    securityMock.decideSensitiveChange({ id: saved.pending!.id, approve: true }, as('gm'));
    expect(portalLegal().terms).toMatchObject({ version: 1, text: { en: 'Terms v1' } });
    const listed = (settingsMock.legalTexts(undefined as never, as('ceo')) as LegalTextEntry[]).find(
      (x) => x.kind === 'portalTerms'
    )!;
    expect(listed).toMatchObject({ approvedBy: getRole('gm').userId, publishedBy: getRole('systemAdmin').userId });
    expect(listed.pending).toBeUndefined();
    expect(
      auditLogFor('ceo').some((e) => e.action === 'approved a legalText change' && e.target === 'portalTerms')
    ).toBe(true);
  });

  it('the editor cannot approve their own change; a rejection keeps the text in force', () => {
    const { pending } = save('portalPrivacy', 'Privacy v1', 'gm');
    expect(() => securityMock.decideSensitiveChange({ id: pending!.id, approve: true }, as('gm'))).toThrow(
      'security.changes.err.own'
    );
    securityMock.decideSensitiveChange({ id: pending!.id, approve: false, note: 'Not final' }, as('ceo'));
    expect(portalLegal().privacy).toBeUndefined();
    expect(auditLogFor('ceo').some((e) => e.action === 'rejected a legalText change')).toBe(true);
    // The email signature is still published at once.
    expect(save('emailSignature', 'Example Team', 'ceo')).toMatchObject({ version: 1 });
  });
});

describe('the audit log (S-12)', () => {
  it('hides the free text of a pay entry from readers who may not see pay', () => {
    auditSensitive('emp-13', 'payroll', 'adjusted pay for emp-4: bonus 5,000 for the handover', 'PR-S12');
    const entry = (role: Parameters<typeof auditLogFor>[0]) => auditLogFor(role).find((e) => e.target === 'PR-S12')!;
    expect(entry('systemAdmin').action).toBe('adjusted pay for emp-4: •••');
    expect(entry('ceo').action).toContain('bonus 5,000');
  });
});

describe('saved report layouts (S-11)', () => {
  it('belong to whoever saved them', () => {
    const layout = {
      module: 'finance',
      fields: ['amount'],
      filterField: '',
      filterValue: '',
      groupBy: '',
      chart: 'table' as const
    };
    saveReport({ id: 'rp-own-1', name: 'My open invoices', ...layout }, 'emp-1');
    expect(reportsFor('emp-1').map((r) => r.id)).toContain('rp-own-1');
    expect(reportsFor('emp-2').map((r) => r.id)).not.toContain('rp-own-1');
    expect(() => updateReport('rp-own-1', { name: 'Taken over', ...layout }, 'emp-2')).toThrow();
    expect(() => deleteReport('rp-own-1', 'emp-2')).toThrow();
    deleteReport('rp-own-1', 'emp-1');
  });
});

describe('scheduling a saved layout (S-11)', () => {
  it('is refused for another person’s layout', () => {
    const layout = {
      module: 'finance',
      fields: ['amount'],
      filterField: '',
      filterValue: '',
      groupBy: '',
      chart: 'table' as const
    };
    saveReport({ id: 'rp-ceo-only', name: 'CEO layout', ...layout }, getRole('ceo').userId);
    expect(() =>
      saveReportSchedule(
        {
          report: 'saved:rp-ceo-only',
          frequency: 'daily',
          hour: 7,
          recipientIds: [getRole('gm').userId],
          email: false,
          active: true
        },
        getRole('gm').userId
      )
    ).toThrow('insights.schedule.err.report');
    deleteReport('rp-ceo-only', getRole('ceo').userId);
  });

  it('a rejection needs a reason', () => {
    expect(() => decideChange('none', false, 'emp-2', 'gm')).toThrow('security.changes.err.note');
  });
});
