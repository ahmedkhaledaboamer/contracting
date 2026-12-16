import { describe, expect, it } from 'vitest';
import { dryRunLegacyImport, type MigrationContext } from '../engine';
import { canImportEntity, importExamples, importTemplates, type ImportEntity } from '../contracts';
import { toCsv } from '../../../lib/readSpreadsheet';
import { applyLegacyImport, previewLegacyImport } from '../../../mocks/legacyImportStore';
import {
  attendance,
  candidates,
  companyAssets,
  employeeDocuments,
  evaluations,
  trainingRecords
} from '../../../data/hr';
import { fixedAssets } from '../../../data/fixedAssets';
import { employees } from '../../../data/employees';
import { linesOf } from '../../hr/payLines';
import { sensitiveAuditLog } from '../../security/audit';
import type { PayrollRun } from '../../../types/backoffice';
import { importCycle, importTime } from './hr';
import { noHistoryContext, type HistoryContext } from './spec';

const HR = 'emp-15';
const csvOf = (entity: ImportEntity, rows: string[][]) => toCsv([importTemplates[entity], ...rows]);

const history: HistoryContext = {
  ...noHistoryContext,
  actorId: 'emp-hr',
  today: '2026-06-15',
  employees: [
    { id: 'emp-hr', code: 'EMP-HR', profile: true },
    { id: 'emp-5', code: 'EMP-5', profile: true }
  ],
  known: { attendance: ['emp-5|2026-01-05'], companyAssets: ['AST-1'] },
  hr: { firstRunMonth: '2026-03', currentCycle: '2026 H1', serials: ['SN-TAKEN'] }
};
const context: MigrationContext = {
  clients: [],
  projects: [],
  invoiceNumbers: [],
  accounts: [],
  isClosed: () => false,
  openingExists: () => false,
  history
};
const run = (entity: ImportEntity, rows: string[][]) =>
  dryRunLegacyImport(entity, csvOf(entity, rows), {}, [], context);

describe('HR history import', () => {
  it('has templates with examples, for HR, the CEO and the GM only', () => {
    (
      ['attendance', 'employeeDocuments', 'evaluations', 'trainingRecords', 'candidates', 'companyAssets'] as const
    ).forEach((entity) => {
      importExamples[entity].forEach((row) => expect(row).toHaveLength(importTemplates[entity].length));
      expect(canImportEntity('hrManager', entity)).toBe(true);
      expect(canImportEntity('ceo', entity)).toBe(true);
      expect(canImportEntity('salesManager', entity)).toBe(false);
    });
    expect(importTime('8:05')).toBe('08:05');
    expect(importTime('25:00')).toBeNull();
    expect(importCycle('H2 2025')).toBe('2025 H2');
    expect(importCycle('2025-h1')).toBe('2025 H1');
    expect(importCycle('2025')).toBeNull();
  });

  it('checks attendance: before the first payroll run, one day per employee, never about oneself', () => {
    const preview = run('attendance', [
      ['EMP-5', '2026-02-02', 'present', '8:00', '17:00'],
      ['EMP-5', '2026-03-02', 'present', '', ''],
      ['EMP-5', '2026-01-05', 'late', '', ''],
      ['EMP-5', '2026-02-03', 'absent', '08:00', ''],
      ['EMP-HR', '2026-02-02', 'present', '', ''],
      ['EMP-5', '2026-02-02', 'present', '', ''],
      ['EMP-X', '2026-02-04', 'sick', '', '']
    ]);
    expect(preview.rows.map((r) => r.action)).toEqual([
      'create',
      'rejected',
      'rejected',
      'rejected',
      'rejected',
      'rejected',
      'rejected'
    ]);
    expect(preview.rows[0].values.checkIn).toBe('08:00');
    expect(preview.rows[1].errors).toContain('migration.errors.payrollOverlap');
    expect(preview.rows[2].errors).toContain('migration.errors.exists');
    expect(preview.rows[3].errors).toContain('migration.errors.attendanceTimes');
    expect(preview.rows[4].errors).toContain('migration.errors.ownRecord');
    expect(preview.rows[5].errors).toContain('migration.errors.duplicateInFile');
    expect(preview.rows[6].errors).toEqual(
      expect.arrayContaining(['migration.errors.unknownEmployee', 'migration.errors.attendanceStatus'])
    );
  });

  it('checks documents, evaluations, training, candidates and assets', () => {
    const docs = run('employeeDocuments', [
      ['EMP-5', 'passport', 'P1', ''],
      ['EMP-5', 'offer letter', 'OL-1', ''],
      ['EMP-5', 'visa card', 'V1', '2027-01-01']
    ]);
    expect(docs.rows[0].errors).toContain('migration.missing.expiry');
    expect(docs.rows[1].action).toBe('create');
    expect(docs.rows[1].values.kind).toBe('offerLetter');
    expect(docs.rows[2].errors).toContain('migration.errors.documentKind');

    const reviews = run('evaluations', [
      ['EMP-5', '2025 H2', '4.2', 'Quality:85;Teamwork:70'],
      ['EMP-5', '2026 H1', '4', ''],
      ['EMP-5', '2025 H1', '7', 'Quality'],
      ['EMP-HR', '2025 H1', '4', '']
    ]);
    expect(reviews.rows[0].action).toBe('create');
    expect(reviews.rows[1].errors).toContain('migration.errors.currentCycle');
    expect(reviews.rows[2].errors).toEqual(
      expect.arrayContaining(['migration.errors.rating', 'migration.errors.kpis'])
    );
    expect(reviews.rows[3].errors).toContain('migration.errors.ownRecord');

    const training = run('trainingRecords', [
      ['EMP-5', 'First aid', 'Example Centre', '2026-01-10', '8'],
      ['EMP-5', 'First aid', 'Example Centre', '2026-07-10', '0']
    ]);
    expect(training.rows[0].action).toBe('create');
    expect(training.rows[1].errors).toEqual(
      expect.arrayContaining(['migration.errors.futureDate', 'migration.errors.hours'])
    );

    const people = run('candidates', [
      ['Sam Example', 'Technician', 'sam@example.com', '', '', 'interview', '2026-05-01', '', ''],
      ['Sam Other', 'Technician', 'SAM@example.com', '', '', 'hired', '2026-05-01', '', ''],
      ['Kim Example', 'Engineer', '', '', '', 'won', '2026-05-01', '', '']
    ]);
    expect(people.rows[0].values.source).toBe('Legacy import');
    expect(people.rows[1].errors).toContain('migration.errors.duplicateInFile');
    expect(people.rows[2].errors).toContain('migration.errors.stage');

    const assets = run('companyAssets', [
      ['AST-2', 'laptop', 'Laptop', 'SN-1', 'EMP-5', '', '', ''],
      ['AST-1', 'phone', 'Phone', 'SN-2', '', '', '', ''],
      ['AST-3', 'vehicle', 'Van', 'SN-3', '', '', '', ''],
      ['AST-4', 'tool', 'Drill', 'SN-TAKEN', '', '', '', '']
    ]);
    expect(assets.rows[0].values.employeeId).toBe('emp-5');
    expect(assets.rows[1].errors).toContain('migration.errors.exists');
    expect(assets.rows[2].errors).toContain('migration.errors.vehicleAsset');
    expect(assets.rows[3].errors).toContain('migration.errors.serialTaken');
  });

  it('applies through the mock as imported history that payroll and the books never read', () => {
    const employee = employees.find((e) => e.id !== HR)!;
    const month = '2020-02';
    const payRun = { id: 'x', month, kind: 'monthly', status: 'draft' } as unknown as PayrollRun;
    const absentBefore = linesOf(payRun).find((l) => l.employeeId === employee.id)?.absent;
    const imports: [ImportEntity, string[][]][] = [
      [
        'attendance',
        [
          [employee.code, `${month}-03`, 'absent', '', ''],
          [employee.code, `${month}-04`, 'late', '09:30', '17:00']
        ]
      ],
      ['employeeDocuments', [[employee.code, 'passport', 'P-HIST-1', '2030-01-01']]],
      ['evaluations', [[employee.code, '2019 H2', '4', 'Quality:80']]],
      ['trainingRecords', [[employee.code, 'Legacy course', 'Example Centre', '2019-05-05', '6']]],
      ['candidates', [['Lee Example', 'Driver', 'lee.history@example.com', '', '', 'rejected', '2019-03-01', '', '']]],
      ['companyAssets', [['AST-HIST-1', 'phone', 'Old phone', 'SN-HIST-1', employee.code, '2019-01-01', '', '']]]
    ];
    const assetsInBooks = fixedAssets.length;
    imports.forEach(([entity, rows]) => {
      const preview = previewLegacyImport({
        entity,
        csv: csvOf(entity, rows),
        mapping: {},
        existing: [],
        addsOnly: true,
        actorId: HR
      });
      expect(preview.rejected).toBe(0);
      applyLegacyImport(preview.id, HR);
      // Applied once: the same file again is refused.
      const again = previewLegacyImport({ entity, csv: csvOf(entity, rows), mapping: {}, existing: [], actorId: HR });
      expect(again.rows.every((r) => r.errors.includes('migration.errors.exists'))).toBe(true);
    });
    expect(attendance.filter((a) => a.migrated && a.employeeId === employee.id)).toHaveLength(2);
    expect(employeeDocuments.find((d) => d.number === 'P-HIST-1')?.migrated).toBe(true);
    expect(evaluations.find((e) => e.cycle === '2019 H2')).toMatchObject({ status: 'completed', migrated: true });
    expect(trainingRecords.find((r) => r.course.en === 'Legacy course')?.status).toBe('completed');
    expect(candidates.find((c) => c.email === 'lee.history@example.com')).toMatchObject({ stage: 'rejected' });
    expect(companyAssets.find((a) => a.code === 'AST-HIST-1')).toMatchObject({
      status: 'assigned',
      employeeId: employee.id,
      migrated: true
    });
    expect(fixedAssets).toHaveLength(assetsInBooks);
    // The old system's absences and lateness are never deducted here.
    expect(linesOf(payRun).find((l) => l.employeeId === employee.id)?.absent).toBe(absentBefore);
    expect(sensitiveAuditLog.some((e) => e.action === 'imported attendance history')).toBe(true);
  });
});
