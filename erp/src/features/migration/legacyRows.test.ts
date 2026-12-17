import { describe, expect, it } from 'vitest';
import { applyLegacyImport, previewLegacyImport } from '../../mocks/legacyImportStore';
import { accounts, journalEntries } from '../../data/accounting';
import { bills } from '../../data/finance';
import { fixedAssets } from '../../data/fixedAssets';
import { inventory } from '../../data/inventory';
import { stockMovements } from '../../data/procurement';
import { projects } from '../../data/projects';
import { suppliers } from '../../data/suppliers';
import { trialBalance } from '../accounting/engine';
import { importExamples, importTemplates, type ImportEntity } from './contracts';

const ADMIN = 'emp-45';
const preview = (entity: ImportEntity, rows: (string | number)[][]) =>
  previewLegacyImport({
    entity,
    csv: [importTemplates[entity], ...rows].map((r) => r.join(',')).join('\n'),
    mapping: {},
    existing: []
  });
const bring = (entity: ImportEntity, rows: (string | number)[][]) => applyLegacyImport(preview(entity, rows).id, ADMIN);

describe('ACC-EXT-02: another chart of accounts', () => {
  it('adds its accounts, headings first, and maps the others to ours', () => {
    const rows = [
      ['9010', 'Owner drawings', '', 'equity', '9000', '', ''],
      ['9000', 'Old equity', '', 'equity', '', 'yes', ''],
      ['BNK-1', 'Bank', '', '', '', '', '1110']
    ];
    expect(preview('accounts', [...rows, ['9020', 'Bad', '', 'wrong', '', '', '']])).toMatchObject({
      rejected: 1,
      fileErrors: ['migration.errors.wholeFile']
    });
    bring('accounts', rows);
    expect(accounts.find((a) => a.code === '9010')?.parentId).toBe('acc-9000');
    expect(accounts.find((a) => a.code === '1110')?.legacyCodes).toEqual(['BNK-1']);
    expect(preview('accounts', rows).rejected).toBe(3);
  });

  it('reconciles its trial balance with the ledger and changes nothing', () => {
    const tb = trialBalance({ to: '2026-11-01' });
    const lines = tb.rows
      .filter((r) => r.closing !== 0)
      .map((r) => [r.code, Math.max(r.closing, 0), Math.max(-r.closing, 0), '2026-11-01']);
    const same = preview('trialBalance', lines);
    expect(same.fileErrors).toBeUndefined();
    expect(new Set(same.rows.map((r) => r.action))).toEqual(new Set(['matched']));
    expect(() => applyLegacyImport(same.id, ADMIN)).toThrow('migration.errors.nothingToApply');
    const [first] = lines;
    const off = preview('trialBalance', [[first[0], Number(first[1]) + 5, first[2], first[3]]]);
    expect(off.rows[0].errors).toEqual(['migration.errors.tbDiffers']);
    expect(off.fileErrors).toContain('migration.errors.tbMissing');
  });
});

describe('GEN-03: the open registers', () => {
  it('come in once and post nothing', () => {
    trialBalance();
    const before = journalEntries.length;
    const supplier = suppliers[0];
    const bill = [['B-1', supplier.code, '', '2026-09-01', '2026-10-01', 1050, 'standard', 50]];
    bring('bills', bill);
    expect(bills.find((b) => b.invoiceNo === 'B-1')).toMatchObject({ migrated: true, amount: 1050, paid: 50 });
    expect(preview('bills', bill).rows[0].errors).toEqual(['migration.errors.exists']);

    // An item the Sharjah store never held: only a store with no stock history takes an opening balance.
    const item = inventory.find(
      (i) => !i.serialized && !stockMovements.some((m) => m.itemId === i.id && m.warehouseId === 'wh-sharjah')
    )!;
    item.stock = { ...item.stock, 'wh-sharjah': 0 };
    const stock = [[item.sku, 'wh-sharjah', 12, 80.5]];
    bring('openStock', stock);
    expect(item.stock['wh-sharjah']).toBe(12);
    expect(item.unitCost).toBe(80.5);
    expect(preview('openStock', stock).rows[0].errors).toEqual(['migration.errors.exists']);

    bring('fixedAssets', importExamples.fixedAssets);
    expect(fixedAssets.find((a) => a.code === 'FA-L-01')).toMatchObject({ openingAccumulated: 24000 });
    expect(preview('fixedAssets', importExamples.fixedAssets).rejected).toBe(1);

    expect(trialBalance().difference).toBe(0);
    expect(journalEntries.length).toBe(before);
  });

  it('a migrated project takes its payment schedule once', () => {
    const p = projects[0];
    Object.assign(p, { migrated: true, paymentTerms: [] });
    expect(preview('installments', [[p.code, 'Advance', 50]]).rows[0].errors).toEqual([
      'migration.errors.percentTotal'
    ]);
    const rows = [
      [p.code, 'Advance', '60%'],
      [p.code, 'Handover', 40]
    ];
    bring('installments', rows);
    expect(p.paymentTerms.map((t) => t.percent)).toEqual([60, 40]);
    expect(preview('installments', rows).rows[0].errors).toEqual(['migration.errors.scheduleExists']);
  });
});
