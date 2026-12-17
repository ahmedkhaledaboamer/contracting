import { describe, expect, it } from 'vitest';
import { canImportEntity, importExamples, importTemplates, type ImportEntity } from '../contracts';
import { toCsv } from '../../../lib/readSpreadsheet';
import { applyLegacyImport, previewLegacyImport } from '../../../mocks/legacyImportStore';
import { clients } from '../../../data/clients';
import { deals } from '../../../data/deals';
import { contracts, leads, quotations, surveys } from '../../../data/chain';
import { followUps } from '../../../data/salesRecords';
import { achievedBy, funnelFigures, quoteConversionIn, salesInScope } from '../../backoffice/metrics';
import { conversionSteps } from '../../sales/quotationConversion';
import { surveyTurnaround } from '../../presales/reports';
import { salesEngineerStats } from '../../sales/engineerStats';
import { reviseQuotation } from '../../handoff/engine';
import { sensitiveAuditLog } from '../../security/audit';
import { periodsFor } from '../../../utils/periods';

const CEO = 'emp-1';
const SALES_MANAGER = 'emp-3';
const csvOf = (entity: ImportEntity, rows: string[][]) => toCsv([importTemplates[entity], ...rows]);
const identity = (entity: ImportEntity) => Object.fromEntries(importTemplates[entity].map((f) => [f, f]));
const preview = (entity: ImportEntity, rows: string[][], actorId = SALES_MANAGER) =>
  previewLegacyImport({
    entity,
    csv: csvOf(entity, rows),
    mapping: identity(entity),
    existing: [],
    addsOnly: true,
    actorId
  });
const client = clients[1];
const other = clients[2];

describe('sales history import', () => {
  it('has a template with an example for each kind, imported by the Sales Manager, CEO and GM', () => {
    (['leads', 'quotations', 'followUps', 'salesContracts', 'siteSurveys'] as const).forEach((entity) => {
      importExamples[entity].forEach((row) => expect(row).toHaveLength(importTemplates[entity].length));
      expect(canImportEntity('ceo', entity)).toBe(true);
      expect(canImportEntity('gm', entity)).toBe(true);
      expect(canImportEntity('salesEngineer', entity)).toBe(false);
    });
    expect(canImportEntity('salesManager', 'leads')).toBe(true);
    expect(canImportEntity('technicalManager', 'siteSurveys')).toBe(true);
    expect(canImportEntity('marketingManager', 'quotations')).toBe(false);
  });

  it('imports leads with their deals, marked migrated, and leaves them out of the pipeline figures', () => {
    const funnelBefore = funnelFigures();
    const pipelineBefore = salesInScope(deals).length;
    const dry = preview('leads', [
      [
        'LD-H-1',
        'History Villa',
        client.code,
        '',
        '+971501119901',
        'h1@example.com',
        'dubai',
        'construction',
        'concrete',
        '50000',
        'won',
        '',
        '2025-02-01',
        'Expo'
      ],
      [
        'LD-H-2',
        'Fresh Prospect',
        '',
        'Pat Example',
        '+971501119902',
        '',
        'Dubai',
        '',
        '',
        '',
        '',
        '',
        '2025-02-03',
        ''
      ],
      ['LD-H-2', 'Repeat', '', '', '+971501119903', '', 'dubai', '', '', '', '', '', '2025-02-03', ''],
      [
        'LD-H-3',
        'Bad row',
        'CUS-NOPE',
        '',
        '+971501119904',
        '',
        'dubai',
        'house',
        'toaster',
        '',
        'closing',
        'EMP-NOPE',
        '2099-01-01',
        ''
      ],
      [leads[0].code, 'Exists', '', '', '+971501119905', '', 'dubai', '', '', '', '', '', '2025-02-03', '']
    ]);
    expect(dry.toCreate).toBe(2);
    expect(dry.rows[2].errors).toContain('migration.errors.duplicateInFile');
    expect(dry.rows[3].errors).toEqual(
      expect.arrayContaining([
        'migration.errors.unknownClient',
        'migration.errors.projectType',
        'migration.errors.system',
        'migration.errors.dealStage',
        'migration.errors.unknownEmployee',
        'migration.errors.futureDate'
      ])
    );
    expect(dry.rows[4].errors).toContain('migration.errors.exists');
    const clientCount = clients.length;
    applyLegacyImport(dry.id, SALES_MANAGER);
    const lead = leads.find((l) => l.code === 'LD-H-1');
    const deal = deals.find((d) => d.id === lead?.dealId);
    expect(lead).toMatchObject({ clientId: client.id, status: 'converted', migrated: true });
    expect(deal).toMatchObject({ stage: 'won', value: 50000, migrated: true });
    // The second lead named no client and matched no phone: it became a prospect.
    expect(clients.length).toBe(clientCount + 1);
    expect(leads.find((l) => l.code === 'LD-H-2')?.status).toBe('new');
    expect(funnelFigures()).toEqual(funnelBefore);
    expect(salesInScope(deals).length).toBe(pipelineBefore);
    expect(salesEngineerStats(deal?.ownerId ?? '', [deal!], [])).toMatchObject({ won: 0, openDeals: 0 });
    expect(sensitiveAuditLog.some((e) => e.target === 'LD-H-1')).toBe(true);
  });

  it('imports past quotations closed and read-only, outside approvals and conversion', () => {
    const period = periodsFor('12m').current;
    const conversionBefore = quoteConversionIn(period);
    const dry = preview(
      'quotations',
      [
        ['QT-H-1', client.code, '', 'Villa history', '2025-05-02', '2025-06-01', '100000', '5', 'accepted', '', ''],
        ['QT-H-2', client.code, 'LD-H-1', '', '2025-05-03', '', '20000', '', 'lost', '', 'Price'],
        [
          'QT-H-3',
          client.code,
          leads.find((l) => l.clientId === other.id)?.code ?? 'LD-NONE',
          '',
          '2025-05-03',
          '2025-04-01',
          '0',
          '120',
          'draft',
          '',
          ''
        ]
      ],
      CEO
    );
    expect(dry.toCreate).toBe(2);
    expect(dry.rows[2].errors).toEqual(
      expect.arrayContaining([
        'migration.errors.dealClient',
        'migration.errors.dateOrder',
        'migration.errors.amount',
        'migration.errors.vatRate',
        'migration.errors.quoteStatus'
      ])
    );
    applyLegacyImport(dry.id, CEO);
    const q1 = quotations.find((q) => q.code === 'QT-H-1');
    expect(q1).toMatchObject({ status: 'approved', net: 100000, total: 105000, vat: 5, migrated: true });
    expect(deals.find((d) => d.id === q1?.dealId)).toMatchObject({ stage: 'won', migrated: true });
    const q2 = quotations.find((q) => q.code === 'QT-H-2');
    expect(q2).toMatchObject({ status: 'rejected', dealId: leads.find((l) => l.code === 'LD-H-1')?.dealId });
    expect(() => reviseQuotation(q2!.id, SALES_MANAGER, 'try again')).toThrow('quotes.blocked.migrated');
    expect(quoteConversionIn(period)).toEqual(conversionBefore);
    expect(conversionSteps([q1!, q2!], contracts, deals)).toHaveLength(0);
  });

  it('imports follow-ups closed on their date', () => {
    const dry = preview('followUps', [
      ['FU-H-1', client.code, 'LD-H-1', 'Visit', 'Site meeting', '2025-05-10', '', 'Agreed'],
      ['FU-H-2', client.code, '', 'fax', 'Old', '2099-01-01', '', '']
    ]);
    expect(dry.rows[1].errors).toEqual(
      expect.arrayContaining(['migration.errors.channel', 'migration.errors.futureDate'])
    );
    applyLegacyImport(dry.id, SALES_MANAGER);
    expect(followUps.find((f) => f.code === 'FU-H-1')).toMatchObject({
      status: 'done',
      channel: 'visit',
      ownerId: SALES_MANAGER,
      migrated: true
    });
  });

  it('imports signed contracts as history: linked to their quotation, no project made, no target raised', () => {
    const ownerId = client.ownerId;
    const achieved = achievedBy(ownerId);
    const dry = preview('salesContracts', [
      ['CTR-H-1', client.code, 'QT-H-1', '', 'Villa history', '2025-06-15', '100000', '5', '', ''],
      ['CTR-H-2', other.code, 'QT-H-1', '', '', '2025-06-15', '5000', '', '', ''],
      ['CTR-H-3', client.code, 'QT-NOPE', '', '', '2025-06-15', '5000', '', '', '']
    ]);
    expect(dry.rows[1].errors).toContain('migration.errors.quotationClient');
    expect(dry.rows[2].errors).toContain('migration.errors.unknownQuotation');
    applyLegacyImport(dry.id, SALES_MANAGER);
    const contract = contracts.find((c) => c.code === 'CTR-H-1');
    expect(contract).toMatchObject({ status: 'signed', quotationCode: 'QT-H-1', total: 105000, migrated: true });
    expect(achievedBy(ownerId)).toBe(achieved);
    // A quotation takes one contract.
    const again = preview('salesContracts', [
      ['CTR-H-4', client.code, 'QT-H-1', '', '', '2025-06-15', '1000', '', '', '']
    ]);
    expect(again.rows[0].errors).toContain('migration.errors.quotationHasContract');
  });

  it('imports completed site surveys left out of the turnaround report', () => {
    const dry = preview(
      'siteSurveys',
      [
        [
          'SV-H-1',
          client.code,
          '',
          'Survey history',
          '',
          '',
          'concrete;masonry',
          '2025-03-01',
          '2025-03-04',
          '2',
          '650',
          'Villa 1',
          ''
        ],
        ['SV-H-2', client.code, '', '', '', 'atlantis', '', '2025-03-05', '2025-03-04', 'two', '', '', '']
      ],
      CEO
    );
    expect(dry.rows[1].errors).toEqual(
      expect.arrayContaining(['migration.errors.city', 'migration.errors.dateOrder', 'migration.errors.count'])
    );
    applyLegacyImport(dry.id, CEO);
    const survey = surveys.find((s) => s.code === 'SV-H-1');
    expect(survey).toMatchObject({ status: 'completed', engineerId: CEO, cityId: client.cityId, migrated: true });
    expect(surveyTurnaround([survey!], [], 3)).toHaveLength(0);
  });
});
