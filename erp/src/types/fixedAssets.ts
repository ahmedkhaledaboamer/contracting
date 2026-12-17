import type { AssetKind } from './backoffice';
import type { SystemAccountKey } from './accounting';

/** HR asset kinds (assignable to an employee) plus furniture and office equipment, which HR does not track. */
export type FixedAssetCategory = AssetKind | 'furniture' | 'officeEquipment';
export const fixedAssetCategories: FixedAssetCategory[] = [
  'laptop',
  'phone',
  'vehicle',
  'tool',
  'furniture',
  'officeEquipment'
];
export const assignableCategories: readonly FixedAssetCategory[] = ['laptop', 'phone', 'vehicle', 'tool'];

/** How the purchase was paid: from the bank or cash, on credit (a new supplier bill), or an existing supplier bill. */
export type AcquisitionSource = 'bank' | 'cash' | 'payables' | 'bill';
export const acquisitionSources: AcquisitionSource[] = ['bank', 'cash', 'payables', 'bill'];

interface FixedAssetAcquisition {
  source: AcquisitionSource;
  /** VAT paid on the purchase (recoverable input VAT), AED. */
  vat: number;
  reference?: string;
  /** The supplier bill raised or linked (sources payables and bill). */
  billId?: string;
  billCode?: string;
  /** The posted entry (sources bank and cash; bills post through the payables ledger). */
  entryCode?: string;
  by: string;
  at: string;
}

/** A sale or write-off: the cost and accumulated depreciation leave the books; the difference is a gain or loss. */
interface FixedAssetDisposal {
  date: string;
  /** Sale price before VAT; 0 for a write-off. */
  proceeds: number;
  vat: number;
  method: 'bank' | 'cash';
  reason: string;
  accumulated: number;
  bookValue: number;
  /** Positive: gain; negative: loss. */
  gainLoss: number;
  entryCode: string;
  by: string;
  at: string;
}

/**
 * A company asset (from HR › Company assets) carried in the books, with its straight-line depreciation settings.
 * Amounts are AED. `openingAccumulated` is depreciation charged before the books started (in the opening balances).
 */
export interface FixedAsset {
  /** The HR company asset. */
  assetId: string;
  code: string;
  name: string;
  kind: FixedAssetCategory;
  cost: number;
  residualValue: number;
  usefulLifeMonths: number;
  /** First day of the first month that is depreciated (yyyy-mm-dd). */
  startDate: string;
  openingAccumulated: number;
  /** Tag or serial number. */
  serial?: string;
  purchaseDate?: string;
  supplierId?: string;
  location?: string;
  /** Employee holding the asset (assignable assets, through HR › Company assets). */
  custodianId?: string;
  /** False for assets HR does not track (furniture, office equipment). Missing on seeded assets: true. */
  inHr?: boolean;
  /** The cost account; missing on assets from the opening balances (tools and equipment). */
  costAccount?: SystemAccountKey;
  acquisition?: FixedAssetAcquisition;
  disposal?: FixedAssetDisposal;
  /** ACC-05: what changed since it was bought, and who asked for and approved it. */
  changes?: FixedAssetChange[];
}

type AssetSettings = Pick<FixedAsset, 'residualValue' | 'usefulLifeMonths' | 'startDate'>;

export interface FixedAssetChange {
  id: string;
  kind: 'settings' | 'addition' | 'impairment';
  status: 'pendingApproval' | 'approved' | 'rejected';
  by: string;
  at: string;
  before?: AssetSettings;
  after?: AssetSettings;
  amount?: number;
  date?: string;
  method?: 'bank' | 'cash';
  reason?: string;
  entryCode?: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface AssetChangeInput {
  assetId: string;
  kind: 'addition' | 'impairment';
  amount: number;
  date: string;
  method?: 'bank' | 'cash';
  reason: string;
}

/** One asset's charge in a depreciation run. */
interface DepreciationLine {
  assetId: string;
  amount: number;
}

/** A monthly depreciation run by the Accountant: one posted journal entry, Dr depreciation / Cr accumulated. */
export interface DepreciationRun {
  id: string;
  /** yyyy-mm */
  month: string;
  entryId: string;
  entryCode: string;
  date: string;
  total: number;
  lines: DepreciationLine[];
  by: string;
  at: string;
}

/** A register row with its figures as of today. */
export interface FixedAssetRow extends FixedAsset {
  monthlyCharge: number;
  /** Opening plus every run so far. */
  accumulated: number;
  bookValue: number;
  /** The last month depreciated, if any. */
  lastMonth?: string;
  fullyDepreciated: boolean;
  disposed: boolean;
}

export interface FixedAssetRegister {
  assets: FixedAssetRow[];
  runs: DepreciationRun[];
  /** ACC-05: past months with depreciation due that were never run. */
  missed: string[];
  /** ACC-05: the register against the ledger. */
  reconciliation: {
    accountId: string;
    key: SystemAccountKey;
    register: number;
    ledger: number;
    difference: number;
  }[];
}

export interface FixedAssetInput {
  assetId: string;
  cost: number;
  residualValue: number;
  usefulLifeMonths: number;
  startDate: string;
}

/** A new asset registered by the Accountant. Cost is before VAT; with source 'bill' it comes from the bill. */
export interface NewFixedAssetInput {
  name: string;
  category: FixedAssetCategory;
  serial: string;
  purchaseDate: string;
  cost: number;
  vat: 'standard' | 'none';
  supplierId?: string;
  usefulLifeMonths: number;
  residualValue: number;
  startDate: string;
  location?: string;
  custodianId?: string;
  /** Also create the HR company asset so it can be assigned to an employee. */
  assignable: boolean;
  source: AcquisitionSource;
  billId?: string;
  /** Supplier invoice number (source payables) or payment reference. */
  reference?: string;
}

export interface DisposeFixedAssetInput {
  assetId: string;
  date: string;
  proceeds: number;
  vat: 'standard' | 'none';
  method: 'bank' | 'cash';
  reason: string;
}
