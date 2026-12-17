import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Client, Deal } from '../../types/domain';
import type { SiteSurvey } from '../../types/records';
import { catalog, catalogPriceHistory } from '../../data/catalog';
import { automationSettings } from '../../data/settings';
import { boqFromSurvey } from '../../data/boqDraft';
import { createMaterial, materialPriceHistory, updateMaterial } from './engine';
import { lineMargin, serviceCosts } from './catalogPricing';
import { applyLegacyImport, previewLegacyImport } from '../../mocks/legacyImportStore';
import { canImportEntity, importTemplates } from '../migration/contracts';
import { toCsv } from '../../lib/readSpreadsheet';

const PRESALES = 'emp-10';
const SALES = 'emp-4';

const fieldsOf = (id: string) => {
  const p = catalog.find((x) => x.id === id)!;
  return { name: p.name.en, system: p.system, brand: p.brand, model: p.model };
};

const survey = {
  systems: ['masonry', 'plumbing'],
  points: { masonry: 16, plumbing: 40 },
  title: { en: 'Villa', ar: 'Villa' },
  code: 'SV-T',
  engineerId: PRESALES
} as unknown as SiteSurvey;
const client = { id: 'cl-t', currency: 'AED', vat: 5 } as unknown as Client;
const deal = { id: 'dl-t', ownerId: SALES, projectType: 'fitout' } as unknown as Deal;
const draft = () => boqFromSurvey(survey, client, deal, 'BOQ-T', 'wf-t');

describe('PRE-02 catalog pricing', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps every price apart, with its history, for roles that see costs only', () => {
    // The dates below have come: they apply at once (a later one is scheduled, see scheduledPrices.test.ts).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-01T09:00:00Z'));
    const id = catalog.find((p) => p.system === 'hvac')!.id;
    expect(() => updateMaterial(id, { ...fieldsOf(id), pricingMode: 'fixed' }, PRESALES)).toThrow(
      'presales.pricing.sellingRequired'
    );
    expect(() => updateMaterial(id, { ...fieldsOf(id), pricingMode: 'fixed', sellingPrice: 1 }, PRESALES)).toThrow(
      'presales.pricing.belowCost'
    );
    const before = catalog.find((p) => p.id === id)!.unitCost;
    updateMaterial(
      id,
      {
        ...fieldsOf(id),
        unitCost: before + 100,
        referencePrice: before * 1.2,
        installCost: 40,
        effectiveDate: '2027-01-01',
        priceNote: 'Supplier list'
      },
      PRESALES
    );
    const history = materialPriceHistory(id, PRESALES);
    expect(history.map((h) => h.field).sort()).toEqual(['installCost', 'referencePrice', 'unitCost']);
    const cost = history.find((h) => h.field === 'unitCost')!;
    expect([cost.oldValue, cost.newValue, cost.effectiveDate, cost.source, cost.by, cost.note]).toEqual([
      before,
      before + 100,
      '2027-01-01',
      'manual',
      PRESALES,
      'Supplier list'
    ]);
    // An unchanged price writes nothing; a role that does not see costs changes none and reads no history.
    updateMaterial(id, { ...fieldsOf(id), unitCost: before + 100 }, PRESALES);
    updateMaterial(id, { ...fieldsOf(id), unitCost: 1, installCost: 1 }, SALES);
    expect(materialPriceHistory(id, PRESALES)).toHaveLength(3);
    expect(catalog.find((p) => p.id === id)!.installCost).toBe(40);
    expect(() => materialPriceHistory(id, SALES)).toThrow('common.forbiddenAction');
  });

  it('a new item keeps its first prices without history', () => {
    const created = createMaterial(
      {
        name: { en: 'Example grille', ar: 'Example grille' },
        system: 'hvac',
        brand: 'Example',
        model: 'GRL-T1',
        unitCost: 100,
        sellingPrice: 150,
        pricingMode: 'fixed'
      },
      PRESALES
    );
    expect([created.sellingPrice, created.pricingMode]).toEqual([150, 'fixed']);
    expect(catalogPriceHistory.filter((h) => h.materialId === created.id)).toEqual([]);
  });

  it('new BOQ lines take their margin and service costs from the catalog; saved BOQs keep their copy', () => {
    const plain = draft();
    const materials = plain.items.reduce((s, i) => s + i.qty * i.unitCost, 0);
    expect(plain.items.map((i) => i.margin)).toEqual([28, 28, 28, 28]);
    expect(plain.costs).toEqual({
      labor: Math.round(materials * 0.12),
      programming: Math.round(materials * 0.05),
      other: Math.round(materials * 0.03)
    });

    const [core, second] = catalog.filter((p) => p.system === 'masonry');
    const light = catalog.find((p) => p.system === 'plumbing')!;
    updateMaterial(
      core.id,
      { ...fieldsOf(core.id), pricingMode: 'fixed', sellingPrice: core.unitCost * 1.4 },
      PRESALES
    );
    updateMaterial(second.id, { ...fieldsOf(second.id), pricingMode: 'costPlus', marginPercent: 35 }, PRESALES);
    updateMaterial(
      light.id,
      { ...fieldsOf(light.id), pricingMode: 'costPlus', installCost: 20, programmingCost: 5 },
      PRESALES
    );
    const boq = draft();
    expect(boq.items.map((i) => i.margin)).toEqual([40, 35, 28, 28]);
    const mat = (k: number) => boq.items[k].qty * boq.items[k].unitCost;
    expect(boq.costs.labor).toBe(Math.round(mat(0) * 0.12 + mat(1) * 0.12 + 40 * 20 + mat(3) * 0.12));

    automationSettings.catalogDefaultMargin = 22;
    expect(draft().items[2].margin).toBe(22);
    automationSettings.catalogDefaultMargin = 0;

    // PRE-02-AC01: a later price change reaches no saved line.
    const saved = structuredClone(boq.items);
    updateMaterial(core.id, { ...fieldsOf(core.id), unitCost: 9999, pricingMode: 'custom' }, PRESALES);
    expect(boq.items).toEqual(saved);
    expect(
      lineMargin(
        catalog.find((p) => p.id === core.id)!,
        25
      )
    ).toBe(25);
    expect(serviceCosts([{ qty: 2, unitCost: 100 }], {})).toEqual({ labor: 24, programming: 10, other: 6 });
  });

  it('the price list import updates by item code, adds new items and keeps the history', () => {
    // The dates below have come: they apply at once (a later one is scheduled, see scheduledPrices.test.ts).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-01T09:00:00Z'));
    expect(canImportEntity('presalesEngineer', 'catalogPrices')).toBe(true);
    expect(canImportEntity('salesEngineer', 'catalogPrices')).toBe(false);
    const item = catalog.find((p) => p.system === 'concrete')!;
    const row = (values: Record<string, string>) => importTemplates.catalogPrices.map((f) => values[f] ?? '');
    const csv = toCsv([
      importTemplates.catalogPrices,
      row({
        code: item.model,
        unitCost: '3100',
        pricingMode: 'cost plus',
        marginPercent: '30',
        effectiveDate: '01/02/2027',
        note: 'Q1 list'
      }),
      row({
        code: 'NEW-T1',
        brand: 'Example',
        name: 'Block adhesive',
        system: 'masonry',
        unitCost: '400',
        pricingMode: 'fixed'
      }),
      row({
        code: 'NEW-T2',
        brand: 'Example',
        name: 'Block adhesive 2',
        system: 'masonry',
        unitCost: '400',
        sellingPrice: '600',
        pricingMode: 'fixed'
      }),
      row({ code: 'NEW-T3' }),
      row({ code: item.model, unitCost: 'abc', pricingMode: 'odd' })
    ]);
    const preview = previewLegacyImport({
      entity: 'catalogPrices',
      csv,
      mapping: {},
      existing: [],
      addsOnly: true,
      actorId: PRESALES
    });
    expect(preview.rows.map((r) => r.action)).toEqual(['update', 'rejected', 'create', 'rejected', 'rejected']);
    expect(preview.rows[1].errors).toContain('presales.pricing.sellingRequired');
    expect(preview.rows[3].errors).toContain('migration.missing.name');
    expect(preview.rows[4].errors).toEqual(
      expect.arrayContaining(['migration.errors.amount', 'migration.errors.pricingMode'])
    );

    applyLegacyImport(preview.id, PRESALES);
    expect([item.unitCost, item.pricingMode, item.marginPercent]).toEqual([3100, 'costPlus', 30]);
    const history = catalogPriceHistory.filter((h) => h.materialId === item.id);
    expect(history).toHaveLength(3);
    expect(
      history.every((h) => h.source === 'import' && h.effectiveDate === '2027-02-01' && h.note === 'Q1 list')
    ).toBe(true);
    expect(catalog.find((p) => p.model === 'NEW-T2')).toMatchObject({
      brand: 'Example',
      sellingPrice: 600,
      pricingMode: 'fixed'
    });
  });
});
