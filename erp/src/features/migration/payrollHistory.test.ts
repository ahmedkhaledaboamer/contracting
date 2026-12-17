import { describe, expect, it } from 'vitest';
import { dryRunLegacyImport, type MigrationContext } from './engine';
import { canImportEntity, importExamples, importTemplates, type ImportEntity } from './contracts';
import { importMonth, noRecordContext, type RecordContext } from './recordRows';
import { importDate } from './engine';
import { toCsv } from '../../lib/readSpreadsheet';
import { applyLegacyImport, previewLegacyImport } from '../../mocks/legacyImportStore';
import { insightsMock } from '../../mocks/backofficeMock';
import { payMock } from '../../mocks/payMock';
import { payrollRuns } from '../../data/finance';
import { employeeLoans, payrollDeductions, payrollHistory } from '../../data/hr';
import { journalEntries } from '../../data/accounting';
import { syncLedger } from '../accounting/engine';
import { sensitiveAuditLog } from '../security/audit';
import { mayCall } from '../../lib/accessPolicy';
import { myPay } from '../hr/payEngine';

const HR = 'emp-15';
const TECH = 'emp-24';
const entity: ImportEntity = 'payrollHistory';
const csvOf = (rows: string[][]) => toCsv([importTemplates[entity], ...rows]);

const records: RecordContext = {
  ...noRecordContext,
  actorId: 'emp-hr',
  today: '2026-06-15',
  employees: [
    { id: 'emp-hr', code: 'EMP-HR', profile: true },
    { id: 'emp-5', code: 'EMP-5', profile: true }
  ],
  payslipKeys: ['emp-5|2025-12'],
  firstRunMonth: '2026-03'
};
const context: MigrationContext = {
  clients: [],
  projects: [],
  invoiceNumbers: [],
  accounts: [],
  isClosed: () => false,
  openingExists: () => false,
  records
};
const run = (rows: string[][]) => dryRunLegacyImport(entity, csvOf(rows), {}, [], context);
const slip = (employee: string, month: string, net = '10200', paid = `${month.slice(0, 7)}-28`, method = 'wps') => [
  employee,
  month,
  '8000',
  '2000',
  '500',
  '300',
  net,
  paid,
  method,
  'REF-1'
];

describe('payroll history import', () => {
  it('has a template with an example, and reads months the way the backend does', () => {
    expect(importExamples.payrollHistory[0]).toHaveLength(importTemplates.payrollHistory.length);
    expect(importMonth('2025-3', importDate)).toBe('2025-03');
    expect(importMonth('03/2025', importDate)).toBe('2025-03');
    expect(importMonth('2025-03-31', importDate)).toBe('2025-03');
    expect(importMonth('2025-13', importDate)).toBeNull();
  });

  it('accepts a valid file and normalizes it', () => {
    const dry = run([slip('EMP-5', '2026-01'), slip('emp-5', '02/2026', '10200', '2026-02-27', 'Bank')]);
    expect([dry.toCreate, dry.rejected]).toEqual([2, 0]);
    expect(dry.rows[1].values).toMatchObject({ employeeId: 'emp-5', month: '2026-02', paymentMethod: 'bank' });
  });

  it('refuses a net that does not add up, beyond a fils', () => {
    const dry = run([slip('EMP-5', '2026-01', '10200.01'), slip('EMP-5', '2026-02', '10200.02')]);
    expect(dry.rows[0].action).toBe('create');
    expect(dry.rows[1].errors).toEqual(['migration.errors.netMismatch']);
  });

  it('refuses a month payroll already runs for, a bad month, and a payment before the month', () => {
    const dry = run([
      slip('EMP-5', '2026-03'),
      slip('EMP-5', '2026-05'),
      slip('EMP-5', '2026-13'),
      slip('EMP-5', '2026-02', '10200', '2026-01-28')
    ]);
    expect(dry.rows[0].errors).toEqual(['migration.errors.payrollOverlap']);
    expect(dry.rows[1].errors).toEqual(['migration.errors.payrollOverlap']);
    expect(dry.rows[2].errors).toContain('migration.errors.month');
    expect(dry.rows[3].errors).toEqual(['migration.errors.paidBeforeMonth']);
  });

  it('takes one payslip per employee and month, in the file or already imported', () => {
    const dry = run([
      slip('EMP-5', '2026-01'),
      slip('emp-5', '2026-01'),
      slip('EMP-5', '2025-12'),
      slip('EMP-HR', '2026-01'),
      slip('EMP-404', '2026-01'),
      slip('EMP-5', '2026-02', '10200', '2026-02-28', 'cheque')
    ]);
    expect(dry.rows[1].errors).toEqual(['migration.errors.duplicateInFile']);
    expect(dry.rows[2].errors).toEqual(['migration.errors.exists']);
    expect(dry.rows[3].errors).toEqual(['migration.errors.ownRecord']);
    expect(dry.rows[4].errors).toEqual(['migration.errors.unknownEmployee']);
    expect(dry.rows[5].errors).toEqual(['migration.errors.paymentMethod']);
  });

  it('only HR and the System Administrator import; the history reads like the payroll lines', () => {
    expect(canImportEntity('hrManager', entity)).toBe(true);
    expect(canImportEntity('systemAdmin', entity)).toBe(true);
    (['accountant', 'ceo', 'gm', 'salesManager', 'technician'] as const).forEach((role) =>
      expect(canImportEntity(role, entity)).toBe(false)
    );
    expect(() =>
      insightsMock.dryRunImport(
        { entity, csv: csvOf([slip(TECH, '2020-01')]), mapping: {}, existing: [] },
        { actorId: 'emp-13' }
      )
    ).toThrow('migration.forbidden');
    expect(mayCall('hrManager', 'hr', 'listPayrollHistory', true)).toBe(true);
    expect(mayCall('accountant', 'hr', 'listPayrollHistory', true)).toBe(true);
    (['ceo', 'gm', 'systemAdmin', 'technician'] as const).forEach((role) =>
      expect(mayCall(role, 'hr', 'listPayrollHistory', true)).toBe(false)
    );
  });

  it('keeps applied rows as read-only history that posts nothing and shows in My Pay, marked imported', async () => {
    syncLedger();
    const before = {
      entries: journalEntries.length,
      runs: payrollRuns.length,
      loans: JSON.stringify(employeeLoans),
      deductions: JSON.stringify(payrollDeductions)
    };
    const preview = previewLegacyImport({
      entity,
      csv: csvOf([slip(TECH, '2020-01'), slip(TECH, '2020-02')]),
      mapping: {},
      existing: [],
      actorId: HR
    });
    expect([preview.toCreate, preview.rejected]).toEqual([2, 0]);
    applyLegacyImport(preview.id, HR);
    syncLedger();
    expect(journalEntries.length).toBe(before.entries);
    expect(payrollRuns.length).toBe(before.runs);
    expect(JSON.stringify(employeeLoans)).toBe(before.loans);
    expect(JSON.stringify(payrollDeductions)).toBe(before.deductions);
    expect(payrollHistory.filter((h) => h.employeeId === TECH).map((h) => h.month)).toEqual(['2020-01', '2020-02']);
    expect(sensitiveAuditLog.some((e) => e.action === 'imported a payslip from the old system')).toBe(true);

    const history = await payMock.listPayrollHistory(undefined, { actorId: HR });
    expect(history.map((h) => h.month).slice(0, 2)).toEqual(['2020-02', '2020-01']);
    expect(history[0]).toMatchObject({ imported: true, net: 10200, method: 'wps' });
    const mine = myPay(TECH).payslips.filter((s) => s.imported);
    expect(mine.map((s) => s.month)).toEqual(['2020-02', '2020-01']);
    expect(mine[0].line.net).toBe(10200);
    expect(myPay(HR).payslips.some((s) => s.imported)).toBe(false);

    // Imported again: already on file.
    const again = previewLegacyImport({
      entity,
      csv: csvOf([slip(TECH, '2020-01')]),
      mapping: {},
      existing: [],
      actorId: 'emp-45'
    });
    expect(again.rows[0].errors).toEqual(['migration.errors.exists']);
  });
});
