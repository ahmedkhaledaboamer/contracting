import { afterEach, describe, expect, it, vi } from 'vitest';
import { catalog, catalogPriceHistory } from '../../data/catalog';
import { cancelMaterialPriceChange, listMaterials, materialPriceHistory, updateMaterial } from './engine';
import { applyLegacyImport, previewLegacyImport } from '../../mocks/legacyImportStore';
import { toCsv } from '../../lib/readSpreadsheet';
import { importTemplates } from '../migration/contracts';

const PRESALES = 'emp-10';
const SALES = 'emp-4';

/** Sets the clock (UTC). */
const at = (utc: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(utc));
};

const fieldsOf = (id: string) => {
  const p = catalog.find((x) => x.id === id)!;
  return { name: p.name.en, system: p.system, brand: p.brand, model: p.model };
};

describe('PRE-02 scheduled (future-dated) catalog prices', () => {
  afterEach(() => vi.useRealTimers());

  it('waits for its Dubai date, applies on read, and can be cancelled before', () => {
    at('2027-01-10T06:00:00Z');
    const id = catalog.find((p) => p.system === 'plumbing')!.id;
    const cost = catalog.find((p) => p.id === id)!.unitCost;
    updateMaterial(id, { ...fieldsOf(id), unitCost: cost + 100, effectiveDate: '2027-02-01' }, PRESALES);
    updateMaterial(id, { ...fieldsOf(id), referencePrice: 5000, effectiveDate: '2027-01-20' }, PRESALES);
    expect(listMaterials().find((p) => p.id === id)?.unitCost).toBe(cost);
    const rows = materialPriceHistory(id, PRESALES);
    const costChange = rows.find((h) => h.field === 'unitCost' && h.status === 'scheduled')!;
    const refChange = rows.find((h) => h.field === 'referencePrice' && h.status === 'scheduled')!;
    expect([costChange.effectiveDate, costChange.newValue, costChange.appliedAt]).toEqual([
      '2027-02-01',
      cost + 100,
      undefined
    ]);

    // Cancelled before its date; not twice, and not by a role that does not see costs.
    expect(() => cancelMaterialPriceChange(id, refChange.id, SALES)).toThrow('common.forbiddenAction');
    const after = cancelMaterialPriceChange(id, refChange.id, PRESALES).find((h) => h.id === refChange.id)!;
    expect([after.status, after.cancelledBy]).toEqual(['cancelled', PRESALES]);
    expect(() => cancelMaterialPriceChange(id, refChange.id, PRESALES)).toThrow('presales.pricing.notScheduled');
    expect(() => cancelMaterialPriceChange(id, 'nope', PRESALES)).toThrow('common.notFound');

    // 31 Jan 20:30 UTC is already 1 Feb in Dubai.
    at('2027-01-31T19:00:00Z');
    expect(listMaterials().find((p) => p.id === id)?.unitCost).toBe(cost);
    at('2027-01-31T20:30:00Z');
    expect(listMaterials().find((p) => p.id === id)?.unitCost).toBe(cost + 100);
    const applied = catalogPriceHistory.find((h) => h.id === costChange.id)!;
    expect([applied.status, applied.oldValue, Boolean(applied.appliedAt)]).toEqual(['applied', cost, true]);
    expect(catalog.find((p) => p.id === id)?.referencePrice ?? null).not.toBe(5000);
    expect(() => cancelMaterialPriceChange(id, costChange.id, PRESALES)).toThrow('presales.pricing.notScheduled');
  });

  it('a price list row with a later date is scheduled too', () => {
    at('2027-01-10T06:00:00Z');
    const item = catalog.find((p) => p.system === 'hvac')!;
    const before = item.unitCost;
    const row = (values: Record<string, string>) => importTemplates.catalogPrices.map((f) => values[f] ?? '');
    const csv = toCsv([
      importTemplates.catalogPrices,
      row({
        code: item.model,
        brand: item.brand,
        unitCost: String(before + 7),
        effectiveDate: '01/03/2027',
        note: 'Q1'
      })
    ]);
    const preview = previewLegacyImport({
      entity: 'catalogPrices',
      csv,
      mapping: {},
      existing: [],
      addsOnly: true,
      actorId: PRESALES
    });
    expect(preview.rows.map((r) => r.action)).toEqual(['update']);
    applyLegacyImport(preview.id, PRESALES);
    expect(item.unitCost).toBe(before);
    expect(catalogPriceHistory.find((h) => h.materialId === item.id && h.source === 'import')?.status).toBe(
      'scheduled'
    );
    at('2027-03-01T01:00:00Z');
    listMaterials();
    expect(item.unitCost).toBe(before + 7);
  });
});
