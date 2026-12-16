import { describe, expect, it } from 'vitest';
import { dryRunLegacyImport, importAmount, importDate, type MigrationContext } from './engine';
import {
  canApproveOpeningBalances,
  canImportLegacyData,
  importExamples,
  importTemplates,
  type ImportEntity
} from './contracts';
import { rejectReportRows } from './rejectReport';
import { toCsv } from '../../lib/readSpreadsheet';
import { applyLegacyImport, migrationContext, previewLegacyImport } from '../../mocks/legacyImportStore';
import { migrationMock } from '../../mocks/migrationMock';
import { projects } from '../../data/projects';
import { invoices } from '../../data/finance';
import { clients } from '../../data/clients';
import { journalEntries } from '../../data/accounting';
import { syncLedger } from '../accounting/engine';

const ADMIN = 'emp-45';
const ACCOUNTANT = 'emp-13';
const csvOf = (entity: ImportEntity, rows: string[][]) => toCsv([importTemplates[entity], ...rows]);
const identity = (entity: ImportEntity) => Object.fromEntries(importTemplates[entity].map((f) => [f, f]));

const context: MigrationContext = {
  clients: [{ id: 'cl-1', code: 'CUS-002', names: ['Al Noor Villas', 'فلل النور'] }],
  projects: [{ id: 'prj-1', code: 'PRJ-2025-001', clientId: 'cl-1', contractCode: 'CTR-001' }],
  invoiceNumbers: ['INV-2025-001'],
  accounts: [
    { code: '1000', isHeader: true, active: true },
    { code: '1110', isHeader: false, active: true },
    { code: '1520', isHeader: false, active: false },
    { code: '3100', isHeader: false, active: true }
  ],
  isClosed: (date) => date < '2026-08-01',
  openingExists: () => false
};

describe('migration templates', () => {
  it('has a template and a valid example for every new kind', () => {
    expect(importTemplates.projects).toEqual([
      'code',
      'name',
      'client',
      'type',
      'city',
      'startDate',
      'targetDate',
      'contractValue',
      'status',
      'budgetBaseline'
    ]);
    expect(importTemplates.openingBalances).toEqual(['accountCode', 'debit', 'credit', 'asOfDate']);
    expect(importTemplates.invoices).toEqual([
      'number',
      'client',
      'project',
      'issueDate',
      'dueDate',
      'amount',
      'vatTreatment',
      'amountPaid'
    ]);
    (['projects', 'openingBalances', 'invoices'] as const).forEach((entity) =>
      importExamples[entity].forEach((row) => expect(row).toHaveLength(importTemplates[entity].length))
    );
  });

  it('reads dates and AED amounts the way legacy files write them', () => {
    expect(importDate('2026-03-05')).toBe('2026-03-05');
    expect(importDate('5/3/2026')).toBe('2026-03-05');
    expect(importDate('46086')).toBe('2026-03-05');
    expect(importDate('2026-02-30')).toBeNull();
    expect(importAmount('AED 1,250.50')).toBe(1250.5);
    expect(importAmount('12abc')).toBeNull();
  });

  it('keeps apply with the System Administrator and approval with the Accountant', () => {
    expect(canImportLegacyData('systemAdmin')).toBe(true);
    expect(canImportLegacyData('accountant')).toBe(false);
    expect(canApproveOpeningBalances('accountant')).toBe(true);
    expect(canApproveOpeningBalances('systemAdmin')).toBe(false);
    expect(canApproveOpeningBalances('ceo')).toBe(false);
  });
});

describe('projects import', () => {
  it('creates valid rows, dedupes by code against the records and the file, and rejects bad rows', () => {
    const result = dryRunLegacyImport(
      'projects',
      csvOf('projects', [
        [
          'PRJ-L-1',
          'Villa',
          'CUS-002',
          'Building Construction',
          'Dubai',
          '2026-01-10',
          '2026-12-20',
          '480,000',
          'execution',
          '360000'
        ],
        ['PRJ-L-1', 'Villa again', 'CUS-002', 'fitout', 'sharjah', '2026-01-10', '2026-12-20', '1000', 'planning', ''],
        [
          'PRJ-2025-001',
          'Existing',
          'فلل النور',
          'fitout',
          'abuDhabi',
          '2026-01-10',
          '2026-12-20',
          '1000',
          'planning',
          ''
        ],
        ['PRJ-L-2', 'Bad', 'CUS-999', 'solar', 'Paris', '2026-12-20', '2026-01-10', '-5', 'started', '']
      ]),
      identity('projects'),
      [],
      context
    );
    expect(result).toMatchObject({ toCreate: 1, toUpdate: 0, rejected: 3 });
    expect(result.rows[0].values).toMatchObject({
      clientId: 'cl-1',
      type: 'construction',
      city: 'dubai',
      contractValue: '480000'
    });
    expect(result.rows[1].errors).toContain('migration.errors.duplicateInFile');
    expect(result.rows[2].errors).toEqual(['migration.errors.exists']);
    expect(result.rows[3].errors).toEqual(
      expect.arrayContaining([
        'migration.errors.unknownClient',
        'migration.errors.projectType',
        'migration.errors.city',
        'migration.errors.dateOrder',
        'migration.errors.amount',
        'migration.errors.status'
      ])
    );
    const report = rejectReportRows(result, (key) => key);
    expect(report[0]).toEqual(['row', ...importTemplates.projects, 'errors']);
    expect(report).toHaveLength(4);
    expect(report[3][0]).toBe('5');
  });
});

describe('open invoices import', () => {
  it('links client and project, dedupes by number and refuses settled or inconsistent invoices', () => {
    const result = dryRunLegacyImport(
      'invoices',
      csvOf('invoices', [
        ['INV-L-1', 'CUS-002', 'CTR-001', '2026-09-01', '2026-10-01', '105000', 'standard', '50000'],
        ['INV-2025-001', 'CUS-002', 'PRJ-2025-001', '2026-09-01', '2026-10-01', '100', 'exempt', ''],
        ['INV-L-2', 'CUS-002', 'PRJ-2025-001', '2026-09-01', '2026-08-01', '100', 'luxury', '100'],
        ['INV-L-3', 'CUS-002', 'PRJ-NOPE', '2026-09-01', '2026-10-01', '100', 'zero-rated', '0']
      ]),
      identity('invoices'),
      [],
      context
    );
    expect(result).toMatchObject({ toCreate: 1, rejected: 3 });
    expect(result.rows[0].values).toMatchObject({ clientId: 'cl-1', projectId: 'prj-1', amountPaid: '50000' });
    expect(result.rows[1].errors).toEqual(['migration.errors.exists']);
    expect(result.rows[2].errors).toEqual(
      expect.arrayContaining([
        'migration.errors.dateOrder',
        'migration.errors.vatTreatment',
        'migration.errors.notOpen'
      ])
    );
    expect(result.rows[3].errors).toEqual(['migration.errors.unknownProject']);
  });
});

describe('opening balances import', () => {
  /** The first day of the current month: always in an open period of the seeded books. */
  const asOf = `${new Date().toISOString().slice(0, 7)}-01`;
  const balanced = [
    ['1110', '250000', '0', asOf],
    ['3100', '0', '250000', asOf]
  ];
  const preview = (rows: string[][]) =>
    dryRunLegacyImport('openingBalances', csvOf('openingBalances', rows), identity('openingBalances'), [], context);

  it('accepts a balanced file and reports the totals', () => {
    expect(preview(balanced)).toMatchObject({
      toCreate: 2,
      rejected: 0,
      fileErrors: [],
      totals: { debit: 250000, credit: 250000 }
    });
  });

  it('must balance, use posting accounts, one line per account and an open period', () => {
    expect(preview([balanced[0], ['3100', '0', '200000', asOf]]).fileErrors).toEqual(['migration.errors.unbalanced']);
    const bad = preview([
      ['1000', '10', '0', asOf],
      ['1520', '10', '0', asOf],
      ['9999', '10', '0', asOf],
      ['1110', '10', '10', asOf],
      ['1110', '0', '10', asOf]
    ]);
    expect(bad.rows.map((row) => row.errors[0])).toEqual([
      'migration.errors.headerAccount',
      'migration.errors.inactiveAccount',
      'migration.errors.unknownAccount',
      'migration.errors.debitOrCredit',
      'migration.errors.duplicateInFile'
    ]);
    expect(bad.fileErrors).toContain('migration.errors.openingHasRejects');
    expect(preview(balanced.map(([a, d, c]) => [a, d, c, '2026-05-01'])).fileErrors).toEqual([
      'migration.errors.periodClosed'
    ]);
  });

  it('posts once through the accounting engine, after the Accountant approves', () => {
    syncLedger();
    const input = {
      entity: 'openingBalances' as const,
      csv: csvOf('openingBalances', balanced),
      mapping: identity('openingBalances'),
      existing: []
    };
    const first = previewLegacyImport(input);
    expect(first.fileErrors).toEqual([]);
    const before = journalEntries.length;
    const batch = applyLegacyImport(first.id, ADMIN);
    // Submitting posts nothing: it waits for the Accountant.
    expect(journalEntries.length).toBe(before);
    const opening = migrationMock.listOpeningBalances(undefined, { actorId: ACCOUNTANT }) as {
      id: string;
      status: string;
    }[];
    expect(opening[0]).toMatchObject({ id: batch.openingBatchId, status: 'pendingApproval' });
    expect(() => applyLegacyImport(first.id, ADMIN)).toThrow('migration.errors.previewExpired');

    expect(() => migrationMock.approveOpeningBalances({ id: opening[0].id }, { actorId: ADMIN })).toThrow();
    const posted = migrationMock.approveOpeningBalances({ id: opening[0].id }, { actorId: ACCOUNTANT }) as {
      status: string;
      entryCode: string;
    };
    expect(posted.status).toBe('posted');
    const entry = journalEntries.find((e) => e.code === posted.entryCode);
    expect(entry).toMatchObject({ source: 'opening', status: 'posted', date: asOf, postedBy: ACCOUNTANT });
    expect(entry?.lines.reduce((s, l) => s + l.debit, 0)).toBe(250000);
    expect(() => migrationMock.approveOpeningBalances({ id: opening[0].id }, { actorId: ACCOUNTANT })).toThrow(
      'migration.errors.alreadyDecided'
    );

    // A second opening-balance import is refused at preview and cannot be submitted.
    const again = previewLegacyImport(input);
    expect(again.fileErrors).toContain('migration.errors.openingExists');
    expect(() => applyLegacyImport(again.id, ADMIN)).toThrow('migration.errors.openingExists');
    expect(
      journalEntries.filter((e) => e.source === 'opening' && e.sourceKey?.startsWith('migration-opening:'))
    ).toHaveLength(1);
  });
});

describe('applying projects and open invoices', () => {
  it('creates them once, and migrated invoices post nothing to the ledger', () => {
    const client = clients[0];
    const projectCsv = csvOf('projects', [
      [
        'PRJ-MIG-1',
        'Migrated villa',
        client.code,
        'construction',
        'dubai',
        '2026-01-10',
        '2026-12-20',
        '480000',
        'execution',
        '360000'
      ]
    ]);
    const projectPreview = previewLegacyImport({
      entity: 'projects',
      csv: projectCsv,
      mapping: identity('projects'),
      existing: []
    });
    expect(projectPreview.toCreate).toBe(1);
    applyLegacyImport(projectPreview.id, ADMIN);
    const project = projects.find((p) => p.code === 'PRJ-MIG-1');
    expect(project).toMatchObject({ clientId: client.id, projectType: 'construction', cityId: 'dubai', value: 480000 });
    expect(project?.budgetBaseline?.total).toBe(360000);
    expect(migrationContext().projects.some((p) => p.code === 'PRJ-MIG-1')).toBe(true);

    const invoiceCsv = csvOf('invoices', [
      ['INV-MIG-1', client.code, 'PRJ-MIG-1', '2026-09-01', '2030-10-01', '105000', 'standard', '5000']
    ]);
    const invoiceInput = { entity: 'invoices' as const, csv: invoiceCsv, mapping: identity('invoices'), existing: [] };
    const invoicePreview = previewLegacyImport(invoiceInput);
    expect(invoicePreview.toCreate).toBe(1);
    applyLegacyImport(invoicePreview.id, ADMIN);
    const invoice = invoices.find((i) => i.code === 'INV-MIG-1');
    expect(invoice).toMatchObject({
      total: 105000,
      net: 100000,
      vat: 5000,
      paid: 5000,
      status: 'partial',
      migrated: true
    });
    syncLedger();
    expect(journalEntries.some((e) => e.sourceId === invoice?.id)).toBe(false);

    expect(previewLegacyImport(invoiceInput).rows[0].errors).toEqual(['migration.errors.exists']);
  });
});
