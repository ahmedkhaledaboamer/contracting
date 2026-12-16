import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '../types/operations';
import { valuationRows, valuationTotals } from './stock';

const item = (id: string, over: Partial<InventoryItem>): InventoryItem => ({
  id,
  sku: id.toUpperCase(),
  system: 'concrete',
  name: { en: id, ar: id },
  brand: 'Brand',
  model: id,
  unitCost: 100,
  minStock: 5,
  stock: { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
  serialized: false,
  serials: [],
  lastMovement: '2026-11-01',
  ...over
});

describe('inventory valuation', () => {
  const items = [
    item('rebar', { unitCost: 250, stock: { 'wh-dubai': 10, 'wh-abudhabi': 4, 'wh-sharjah': 0 } }),
    item('fan', {
      system: 'hvac',
      unitCost: 1_200,
      minStock: 3,
      stock: { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 2 }
    }),
    item('block', { system: 'masonry', unitCost: 80, minStock: 1 })
  ];
  const rows = valuationRows(items);

  it('values each item in each warehouse it is held in as qty × unit cost', () => {
    expect(rows.map((r) => r.id)).toEqual(['rebar-wh-dubai', 'rebar-wh-abudhabi', 'fan-wh-sharjah', 'block-wh-dubai']);
    expect(rows[0]).toMatchObject({ qty: 10, value: 2_500, low: false });
    expect(rows[2]).toMatchObject({ qty: 2, value: 2_400, low: true });
    expect(rows[3]).toMatchObject({ qty: 0, value: 0, low: true });
  });

  it('totals per warehouse, per system and for the company', () => {
    const totals = valuationTotals(rows);
    expect(totals.total).toBe(5_900);
    expect(totals.qty).toBe(16);
    expect(totals.byWarehouse).toEqual({ 'wh-dubai': 2_500, 'wh-abudhabi': 1_000, 'wh-sharjah': 2_400 });
    expect(totals.bySystem).toEqual({ concrete: 3_500, hvac: 2_400, masonry: 0 });
    expect(totals.lowItems).toBe(2);
  });
});
