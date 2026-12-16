import { describe, expect, it } from 'vitest';
import { dryRunLegacyImport, type MigrationContext } from './engine';
import { canImportEntity, importExamples, importTemplates, requiredImportFields, type ImportEntity } from './contracts';
import { noRecordContext, recordEntities, type RecordContext } from './recordRows';
import { toCsv } from '../../lib/readSpreadsheet';
import { applyLegacyImport, previewLegacyImport } from '../../mocks/legacyImportStore';
import { partners } from '../../data/salesRecords';
import { amcContracts, invoices, tickets } from '../../data/finance';
import { companyAssets, profiles, vehicleDetails } from '../../data/hr';
import { campaignRecords } from '../../data/marketing';
import { sensitiveAuditLog } from '../security/audit';

const ADMIN = 'emp-45';
const csvOf = (entity: ImportEntity, rows: string[][]) => toCsv([importTemplates[entity], ...rows]);
const identity = (entity: ImportEntity) => Object.fromEntries(importTemplates[entity].map((f) => [f, f]));

const records: RecordContext = {
  ...noRecordContext,
  actorId: 'emp-hr',
  today: '2026-06-15',
  partnerCodes: ['CON-001'],
  campaignIds: ['MKT-001'],
  amcCodes: ['AMC-001'],
  ticketCodes: ['TKT-001'],
  assetCodes: ['AS-001'],
  serials: ['VIN-OLD'],
  plates: ['D 1'],
  clients: [
    { id: 'cl-1', code: 'CUS-1', names: ['Client One'] },
    { id: 'cl-2', code: 'CUS-2', names: ['Client Two'] }
  ],
  projects: [
    { id: 'prj-1', code: 'PRJ-1', clientId: 'cl-1' },
    { id: 'prj-2', code: 'PRJ-2', clientId: 'cl-1' }
  ],
  amcProjectIds: [],
  employees: [
    { id: 'emp-hr', code: 'EMP-HR', profile: true },
    { id: 'emp-5', code: 'EMP-5', profile: true },
    { id: 'emp-9', code: 'EMP-9', profile: false }
  ],
  leaveTypes: [
    { id: 'annual', names: ['Annual', 'سنوية'], days: 21 },
    { id: 'unpaid', names: ['Unpaid', 'بدون راتب'], days: null }
  ]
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
const run = (entity: ImportEntity, csv: string) => dryRunLegacyImport(entity, csv, {}, [], context);

describe('department record imports', () => {
  it('has a template, required fields, an example row and a department head for every kind', () => {
    recordEntities.forEach((entity) => {
      expect(importExamples[entity][0]).toHaveLength(importTemplates[entity].length);
      requiredImportFields[entity].forEach((field) => expect(importTemplates[entity]).toContain(field));
    });
    expect(canImportEntity('salesManager', 'partners')).toBe(true);
    expect(canImportEntity('marketingManager', 'campaigns')).toBe(true);
    expect(canImportEntity('maintenanceManager', 'serviceTickets')).toBe(true);
    expect(canImportEntity('hrManager', 'leaveBalances')).toBe(true);
    expect(canImportEntity('hrManager', 'serviceTickets')).toBe(false);
    expect(canImportEntity('salesManager', 'campaigns')).toBe(false);
    // The books' registers: the Accountant (opening balances still need another Accountant's approval).
    expect(canImportEntity('accountant', 'invoices')).toBe(true);
    expect(canImportEntity('accountant', 'openingBalances')).toBe(true);
    expect(canImportEntity('projectManager', 'projects')).toBe(true);
    expect(canImportEntity('projectManager', 'invoices')).toBe(false);
    expect(canImportEntity('maintenanceManager', 'invoices')).toBe(false);
  });

  it('checks contractors and consultants and refuses a code on file or repeated', () => {
    const csv =
      'code,name,nameAr,partnerType,contact,phone,city,specialty,status\n' +
      'CON-L-1,Gulf Fitout,,Contractor,Sam Example,+971501112233,Dubai,finishes; joinery,\n' +
      'CSL-L-1,Bad Partner,,architect,Ann,12,Mars,teleport,closed\n' +
      'CON-L-1,Copy,,contractor,Sam,+971501112233,dubai,,\n' +
      'CON-001,Taken,,contractor,Sam,+971501112233,dubai,,';
    const dry = run('partners', csv);
    expect([dry.toCreate, dry.rejected]).toEqual([1, 3]);
    expect(dry.rows[0].values).toMatchObject({
      partnerType: 'contractor',
      status: 'active',
      specialty: 'finishes;joinery'
    });
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.partnerType',
      'migration.errors.partnerStatus',
      'migration.errors.phone',
      'migration.errors.city',
      'migration.errors.system'
    ]);
    expect(dry.rows[2].errors).toContain('migration.errors.duplicateInFile');
    expect(dry.rows[3].errors).toEqual(['migration.errors.exists']);
  });

  it('gives a campaign without a status the one its dates call for', () => {
    const csv =
      'code,name,channel,budget,spent,impressions,clicks,startDate,endDate,status\n' +
      'MKT-L-1,Old expo,Exhibition,50000,48000,1200,80,2025-01-01,2025-02-01,\n' +
      'MKT-L-2,Overspent,Social,100,200,-3,1,2025-03-01,2025-01-01,running\n' +
      'MKT-L-3,Next,Social,100,0,0,0,2026-07-01,2026-08-01,';
    const dry = run('campaigns', csv);
    expect(dry.rows[0].values.status).toBe('completed');
    expect(dry.rows[2].values.status).toBe('planned');
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.dateOrder',
      'migration.errors.spentAboveBudget',
      'migration.errors.count',
      'migration.errors.campaignStatus'
    ]);
  });

  it('links a maintenance contract to its client and project by code', () => {
    const csv =
      'code,client,project,siteAddress,coverage,startDate,endDate,value,visitsPerYear,responseHours,partsIncluded\n' +
      'AMC-L-1,CUS-1,PRJ-1,,,2026-01-01,2026-12-31,12000,4,24,yes\n' +
      'AMC-L-2,CUS-2,,Villa 12 Example Street,hvac,2026-01-01,2026-12-31,5000,2,8,no\n' +
      'AMC-L-3,CUS-2,PRJ-9,,,2026-01-01,2025-12-31,1,60,0,\n' +
      'AMC-L-4,CUS-9,,,,2026-01-01,2026-12-31,1,1,1,\n' +
      'AMC-L-5,CUS-2,PRJ-2,,,2026-01-01,2026-12-31,1,1,1,';
    const dry = run('amcContracts', csv);
    expect([dry.toCreate, dry.rejected]).toEqual([2, 3]);
    expect(dry.rows[0].values).toMatchObject({ clientId: 'cl-1', projectId: 'prj-1', partsIncluded: 'yes' });
    expect(dry.rows[2].errors).toEqual([
      'migration.errors.unknownProject',
      'migration.errors.dateOrder',
      'migration.errors.visits',
      'migration.errors.responseHours'
    ]);
    expect(dry.rows[3].errors).toEqual([
      'migration.errors.unknownClient',
      'migration.missing.siteAddress',
      'migration.missing.coverage'
    ]);
    expect(dry.rows[4].errors).toEqual(['migration.errors.projectClient']);
    const taken = dryRunLegacyImport('amcContracts', csv, {}, [], {
      ...context,
      records: { ...records, amcProjectIds: ['prj-1'] }
    });
    expect(taken.rows[0].errors).toContain('migration.errors.amcExists');
  });

  it('takes only closed history for service tickets', () => {
    const csv =
      'code,client,project,ticketKind,system,subject,priority,openedAt,resolvedAt,technician,csat\n' +
      'TKT-L-1,CUS-1,,complaint,HVAC,AC not cooling,high,2025-05-01,03/05/2025,EMP-5,5\n' +
      'TKT-L-2,CUS-1,,call,teleport,Broken,urgent,2025-05-03,2099-05-01,emp-999,9';
    const dry = run('serviceTickets', csv);
    expect(dry.rows[0].values).toMatchObject({ ticketKind: 'complaint', system: 'hvac', techId: 'emp-5' });
    expect(dry.rows[0].values.resolvedAt).toBe('2025-05-03');
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.ticketKind',
      'migration.errors.priority',
      'migration.errors.system',
      'migration.errors.futureDate',
      'migration.errors.unknownEmployee',
      'migration.errors.csat'
    ]);
  });

  it('refuses a vehicle whose serial or plate is taken', () => {
    const csv =
      'code,name,serial,plate,licenceExpiry,insuranceExpiry,mileage,purchaseDate\n' +
      'VEH-L-1,Pickup,VIN-0001,D 12345,2027-01-31,2026-12-31,"45,000",2022-03-01\n' +
      'VEH-L-2,Van,VIN-0001,D 12345,31/02/2027,,-5,\n' +
      'VEH-L-3,Car,vin-old,d 1,,,,\n' +
      'AS-001,Car,VIN-NEW,,,,,';
    const dry = run('vehicles', csv);
    expect(dry.rows[0].errors).toEqual(['migration.errors.serialTaken', 'migration.errors.plateTaken']);
    expect(dry.rows[1].errors).toEqual([
      'migration.errors.serialTaken',
      'migration.errors.plateTaken',
      'migration.errors.date',
      'migration.errors.count'
    ]);
    expect(dry.rows[2].errors).toEqual(['migration.errors.serialTaken', 'migration.errors.plateTaken']);
    expect(dry.rows[3].errors).toEqual(['migration.errors.exists']);
  });

  it('sets leave balances: one row per employee and type, never one’s own', () => {
    const csv =
      'employee,leaveType,days\nEMP-5,Annual,12.5\nemp-5,annual,3\nEMP-HR,annual,1\nEMP-5,unpaid,4\nEMP-9,annual,2';
    const dry = run('leaveBalances', csv);
    expect([dry.toUpdate, dry.rejected]).toEqual([1, 4]);
    expect(dry.rows[0]).toMatchObject({ action: 'update', values: { employeeId: 'emp-5', leaveType: 'annual' } });
    expect(dry.rows[1].errors).toContain('migration.errors.duplicateInFile');
    expect(dry.rows[2].errors).toEqual(['migration.errors.ownRecord']);
    expect(dry.rows[3].errors).toEqual(['migration.errors.leaveType']);
    expect(dry.rows[4].errors).toEqual(['migration.errors.unknownEmployee']);
  });
});

describe('department record imports in the mock API', () => {
  const apply = (entity: ImportEntity, rows: string[][], actorId = ADMIN) => {
    const preview = previewLegacyImport({
      entity,
      csv: csvOf(entity, rows),
      mapping: identity(entity),
      existing: [],
      actorId
    });
    expect(preview.rejected).toBe(0);
    applyLegacyImport(preview.id, actorId);
    return preview;
  };

  it('marks each imported record and audits it, without an invoice for the maintenance contract', () => {
    const invoiceCount = invoices.length;
    apply('partners', [['CON-T-1', 'Test Fitout', '', 'contractor', 'Sam', '+971501112233', 'dubai', 'finishes', '']]);
    expect(partners.find((p) => p.code === 'CON-T-1')).toMatchObject({ migrated: true, status: 'active' });
    apply('campaigns', [
      ['MKT-T-1', 'Expo', '', 'Exhibition', '', '1000', '900', '10', '1', '2025-01-01', '2025-01-31']
    ]);
    expect(campaignRecords.find((c) => c.id === 'MKT-T-1')).toMatchObject({ status: 'completed', migrated: true });
    apply('amcContracts', [
      ['AMC-T-1', 'CUS-002', '', 'Villa 1, Example', 'hvac', '2026-01-01', '2026-12-31', '5000', '2', '8', 'no']
    ]);
    expect(amcContracts.find((a) => a.code === 'AMC-T-1')).toMatchObject({ migrated: true, value: 5000 });
    expect(invoices).toHaveLength(invoiceCount);
    apply('serviceTickets', [
      ['TKT-T-1', 'CUS-002', '', '', 'plumbing', 'Leaking tap', '', '2025-05-01', '2025-05-02', '', '4']
    ]);
    const ticket = tickets.find((t) => t.code === 'TKT-T-1');
    expect(ticket).toMatchObject({ status: 'closed', priority: 'medium', migrated: true, csat: 4 });
    expect(ticket?.openedAt).toBe('2025-04-30T20:00:00.000Z');
    apply('vehicles', [['VEH-T-1', 'Pickup', 'VIN-T-1', 'D 99999', '', '', '100', '']]);
    const vehicle = companyAssets.find((a) => a.code === 'VEH-T-1');
    expect(vehicle).toMatchObject({ kind: 'vehicle', migrated: true });
    expect(vehicleDetails[vehicle?.id ?? '']).toMatchObject({ plate: 'D 99999', mileage: 100 });
    expect(sensitiveAuditLog.some((e) => e.action === 'imported a vehicle')).toBe(true);
  });

  it('books the difference to a leave balance as an adjustment', () => {
    const profile = profiles.find((p) => p.employeeId !== ADMIN);
    if (!profile) throw new Error('no profile');
    apply('leaveBalances', [[profile.employeeId, 'annual', '7.5']]);
    expect(profile.balances.annual).toBe(7.5);
  });
});
