import { describe, expect, it } from 'vitest';
import type { MaterialRequest } from '../../types/operations';
import { catalog } from '../../data/catalog';
import { inventory } from '../../data/inventory';
import { materialRequests } from '../../data/procurement';
import { SKU_RULES } from '../../config/itemCodes';
import { createMaterial, updateMaterial } from '../presales/engine';
import { createInventoryItem, updateInventoryItem } from '../store/engine';
import { proposeSubstitute } from '../operations/engine/materialLines';
import {
  alternativesByModel,
  createItemFromMaterial,
  createMaterialFromItem,
  itemLinkReview,
  linkItem,
  saveAlternatives,
  traceItem
} from './engine';
import { backfillLinks, nextSku, stampSkus } from './itemCodes';

const PRESALES = 'emp-10';
const TECH_MANAGER = 'emp-11';
const STOREKEEPER = 'emp-43';

const materialOf = (id: string) => catalog.find((p) => p.id === id)!;
const itemOf = (id: string) => inventory.find((i) => i.id === id)!;
const edit = (id: string, changes: Partial<Parameters<typeof updateMaterial>[1]> = {}) => {
  const m = materialOf(id);
  return updateMaterial(id, { name: m.name.en, system: m.system, brand: m.brand, model: m.model, ...changes });
};
const itemInput = (id: string) => {
  const i = itemOf(id);
  return {
    sku: i.sku,
    name: i.name.en,
    system: i.system,
    brand: i.brand,
    model: i.model,
    unitCost: i.unitCost,
    minStock: i.minStock,
    serialized: i.serialized
  };
};

describe('PRE-03: one item identity across the catalog and the store', () => {
  it('links the demo catalog to the store items with its models', () => {
    expect(materialOf('p-1')).toMatchObject({ sku: 'SKU-10001', itemId: 'it-1' });
    expect(backfillLinks()).toBe(0);
  });

  it('keeps the shared fields the same on both sides and one item per code', () => {
    edit('p-1', { name: 'Hollow block 200 mm', model: 'HCB-200X' });
    expect(itemOf('it-1')).toMatchObject({ model: 'HCB-200X', name: { en: 'Hollow block 200 mm' } });
    updateInventoryItem('it-1', { ...itemInput('it-1'), sku: 'ds-hcb200', brand: 'Dunestone Blocks' });
    expect(materialOf('p-1')).toMatchObject({ sku: 'DS-HCB200', brand: 'Dunestone Blocks' });

    // A model another store item has is refused on the material, and nothing changes.
    expect(() => edit('p-1', { model: itemOf('it-2').model })).toThrow('opsForms.item.err.model');
    expect(itemOf('it-1').model).toBe('HCB-200X');
    expect(() =>
      createMaterial({
        name: { en: 'Other', ar: '' },
        system: 'concrete',
        brand: 'X',
        model: 'X-1',
        unitCost: 10,
        sku: 'SKU-10002'
      })
    ).toThrow('itemMaster.err.skuTaken');
    expect(() =>
      createMaterial({
        name: { en: 'Other', ar: '' },
        system: 'concrete',
        brand: 'X',
        model: 'X-1',
        unitCost: 10,
        sku: 'bad code!'
      })
    ).toThrow('itemMaster.err.sku');
    expect(
      createMaterial({
        name: { en: 'Other', ar: '' },
        system: 'concrete',
        brand: 'X',
        model: 'X-1',
        unitCost: 10,
        sku: 'cat-x1'
      }).sku
    ).toBe('CAT-X1');
    expect(() =>
      createInventoryItem({
        sku: 'CAT-X1',
        name: 'X',
        system: 'concrete',
        brand: 'X',
        model: 'X-2',
        unitCost: 10,
        minStock: 0,
        serialized: false
      })
    ).toThrow('itemMaster.err.skuTaken');
  });

  it('reviews, links, unlinks and creates the missing side', () => {
    const item = createInventoryItem({
      sku: 'SKU-TEST-1',
      name: 'Test block',
      system: 'masonry',
      brand: 'Acme',
      model: 'T-100',
      unitCost: 50,
      minStock: 2,
      serialized: false
    });
    expect(itemLinkReview().items.map((i) => i.id)).toContain(item.id);
    const m = createMaterial({
      name: { en: 'Block', ar: '' },
      system: 'masonry',
      brand: 'ACME',
      model: 't-100',
      unitCost: 60
    });
    expect(itemLinkReview().suggestions).toContainEqual({ materialId: m.id, itemId: item.id });

    expect(linkItem(m.id, item.id, PRESALES)).toMatchObject({
      sku: 'SKU-TEST-1',
      model: 'T-100',
      brand: 'Acme',
      itemId: item.id
    });
    expect(() => linkItem('p-2', item.id, PRESALES)).toThrow('itemMaster.err.linked');
    expect(linkItem(m.id, null, PRESALES).sku).toBeUndefined();

    expect(() => createItemFromMaterial(m.id, {}, STOREKEEPER)).toThrow('opsForms.item.err.model');
    m.model = 'T-200';
    const expected = nextSku();
    const created = createItemFromMaterial(m.id, { minStock: 3 }, STOREKEEPER);
    expect(created).toMatchObject({ model: 'T-200', minStock: 3, sku: expected });
    expect(m).toMatchObject({ itemId: created.id, sku: expected });

    const fromItem = createMaterialFromItem(item.id, {}, PRESALES);
    expect(fromItem).toMatchObject({ sku: 'SKU-TEST-1', model: 'T-100', unitCost: 50, itemId: item.id });
    expect(() => createMaterialFromItem(item.id, {}, PRESALES)).toThrow('itemMaster.err.linked');
  });

  it('generates codes in the configured format when asked to', () => {
    SKU_RULES.generate = true;
    try {
      const next = nextSku();
      expect(next).toMatch(/^SKU-\d{5}$/);
      expect(
        createMaterial({ name: { en: 'Gen', ar: '' }, system: 'concrete', brand: 'G', model: 'G-1', unitCost: 10 }).sku
      ).toBe(next);
      expect(
        createInventoryItem({
          sku: '',
          name: 'Gen 2',
          system: 'concrete',
          brand: 'G',
          model: 'G-2',
          unitCost: 10,
          minStock: 0,
          serialized: false
        }).sku
      ).toBe(`SKU-${Number(next.slice(4)) + 1}`);
    } finally {
      SKU_RULES.generate = false;
    }
  });

  it('keeps approved alternatives, suggests them for substitutes and traces a code end to end', () => {
    expect(() => saveAlternatives('p-3', [{ materialId: 'p-4' }], PRESALES)).toThrow('common.forbiddenAction');
    expect(() => saveAlternatives('p-3', [{ materialId: 'p-3' }], TECH_MANAGER)).toThrow('itemMaster.err.self');
    expect(() => saveAlternatives('p-3', [{ materialId: 'p-4' }, { materialId: 'p-4' }], TECH_MANAGER)).toThrow(
      'itemMaster.err.duplicate'
    );
    expect(() => saveAlternatives('p-3', [{ materialId: 'p-404' }], TECH_MANAGER)).toThrow('itemMaster.err.unknown');
    const saved = saveAlternatives('p-3', [{ materialId: 'p-4', note: 'Same footprint' }], TECH_MANAGER);
    expect(saved.alternatives?.[0]).toMatchObject({
      materialId: 'p-4',
      note: 'Same footprint',
      approvedBy: TECH_MANAGER
    });
    const p3 = materialOf('p-3');
    const p4item = itemOf(materialOf('p-4').itemId!);
    expect(alternativesByModel().find((r) => r.model === p3.model)?.alternatives).toEqual([
      {
        itemId: p4item.id,
        sku: p4item.sku,
        model: p4item.model,
        name: p4item.name,
        brand: p4item.brand,
        note: 'Same footprint'
      }
    ]);

    // Lines carry the code of their item, worked out from the material or the model.
    expect(stampSkus([{ model: p3.model }, { model: 'NOPE', sku: 'OLD' }, { model: 'x', materialId: 'p-3' }])).toEqual([
      { model: p3.model, sku: p3.sku },
      { model: 'NOPE', sku: 'OLD' },
      { model: 'x', materialId: 'p-3', sku: p3.sku }
    ]);

    const mr: MaterialRequest = {
      id: 'mr-pre03',
      code: 'MR-PRE03',
      projectId: '',
      ticketId: 'tk-x',
      requestedBy: 'emp-12',
      neededBy: '2027-02-01',
      createdAt: '2026-12-01T08:00:00.000Z',
      status: 'pending',
      currency: 'AED',
      priority: 'normal',
      lines: [
        { id: 'ml-pre03', system: p3.system, name: p3.name, brand: p3.brand, model: p3.model, qty: 1, unitCost: 10 }
      ]
    };
    materialRequests.unshift(mr);
    proposeSubstitute(mr.id, 'ml-pre03', { model: p4item.model, reason: 'Approved alternative in stock' }, STOREKEEPER);
    expect(mr.lines[0].substitute?.approvedAlternative).toBe(true);

    const trace = traceItem(p3.sku!.toLowerCase());
    expect(trace).toMatchObject({ sku: p3.sku, materialId: 'p-3', itemId: p3.itemId });
    expect(trace.materialRequests).toContain('MR-PRE03');
    expect(() => traceItem('NOPE-1')).toThrow('common.notFound');
  });
});
