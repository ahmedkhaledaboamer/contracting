import type { DepreciationRun, FixedAsset } from '../types/fixedAssets';
import { companyAssets } from './hr';

/**
 * Book cost, useful life and depreciation before the books started, by model. The register adds up to the opening
 * balances (fixed assets 240,000, accumulated depreciation 60,000 AED on 2025-01-01).
 */
const bookValues: Record<string, { cost: number; lifeMonths: number; residual: number }> = {
  'Dell Latitude 5540': { cost: 4_000, lifeMonths: 36, residual: 0 },
  'Lenovo ThinkPad T14': { cost: 4_000, lifeMonths: 36, residual: 0 },
  'Samsung Galaxy A55': { cost: 2_000, lifeMonths: 24, residual: 0 },
  'Toyota Hilux 2023 Pickup': { cost: 23_000, lifeMonths: 60, residual: 3_000 },
  'Hyundai H1 Crew Van': { cost: 16_000, lifeMonths: 60, residual: 2_000 },
  'Diesel Concrete Mixer 1-Bag': { cost: 12_000, lifeMonths: 48, residual: 0 },
  'Bosch GBH 2-26 Rotary Hammer': { cost: 1_000, lifeMonths: 24, residual: 0 },
  'Wacker Neuson VP1550 Plate Compactor': { cost: 7_000, lifeMonths: 48, residual: 0 }
};

/** Fixed asset register: every HR company asset, carried at cost, depreciated straight-line each month. */
export const fixedAssets: FixedAsset[] = companyAssets.map((a) => {
  const book = bookValues[a.name] ?? { cost: 1_000, lifeMonths: 36, residual: 0 };
  return {
    assetId: a.id,
    code: a.code,
    name: a.name,
    kind: a.kind,
    cost: book.cost,
    residualValue: book.residual,
    usefulLifeMonths: book.lifeMonths,
    startDate: '2025-01-01',
    openingAccumulated: book.cost / 4
  };
});

/** Monthly depreciation runs, newest first. */
export const depreciationRuns: DepreciationRun[] = [];
