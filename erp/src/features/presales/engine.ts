import type { CatalogPricingMode, CatalogProduct } from '../../types/domain';
import type { Submittal, SurveyAttachment } from '../../types/records';
import { catalog, catalogPriceHistory } from '../../data/catalog';
import { submittals } from '../../data/salesRecords';
import { systemById } from '../../config/systems';
import { isAllowedSubmittalFile, SUBMITTAL_FILE_MAX_BYTES } from '../../config/submittalFiles';
import { productImageError } from '../../utils/dataFile';
import { must, nextSerial } from '../engineUtils';
import { roleOfUser, seesCost } from '../../lib/permissions';
import { SKU_RULES } from '../../config/itemCodes';
import { assertItemSync, assertSkuFree, nextSku, normalizeSku, SKU_PATTERN, syncToItem } from '../items/itemCodes';
import {
  applyDuePrices,
  applyPrices,
  assertPricing,
  CATALOG_PRICE_KEYS,
  cancelScheduledPrice,
  currentPrices,
  type PriceChanges
} from './catalogPricing';
import { maySubmitSubmittal, revisionFiles, SUBMITTAL_REVIEWERS } from './submittalRules';
import type { SubmittalDecision } from '../../types/records';

/* Pre-Sales records outside the survey → BOQ chain: the materials catalog and submittal files. */

export interface MaterialChanges {
  name: string;
  system: CatalogProduct['system'];
  brand: string;
  model: string;
  /** Left out by roles that do not see costs; the stored cost is kept. */
  unitCost?: number;
  spec?: string;
  /** A data URL; '' takes the picture off and left out keeps it. */
  image?: string;
  /** PRE-02: the item's other prices (roles that see costs); null clears one, left out keeps it. */
  referencePrice?: number | null;
  sellingPrice?: number | null;
  pricingMode?: CatalogPricingMode | null;
  marginPercent?: number | null;
  installCost?: number | null;
  programmingCost?: number | null;
  /** The Dubai date the new prices apply from (today when left out) and why, for the price history. */
  effectiveDate?: string;
  priceNote?: string;
  /** PRE-03: a new item code; left out keeps it. A linked item's code is its store item's. */
  sku?: string;
}

/** PRE-03: an item code as typed (letters, digits, dot, dash, underscore), upper-cased; empty is none. */
function skuOf(sku: string | undefined): string | undefined {
  const code = normalizeSku(sku);
  if (code && (code.length > 40 || !SKU_PATTERN.test(code))) throw new Error('itemMaster.err.sku');
  return code;
}

/** PRE-02: the price fields of a request, kept only from roles that see costs. */
function priceChanges(input: Partial<MaterialChanges>, actorId: string | undefined, withCost: boolean): PriceChanges {
  const role = actorId ? roleOfUser(actorId) : undefined;
  if (!role || !seesCost(role)) return {};
  const out: PriceChanges = {};
  for (const key of CATALOG_PRICE_KEYS) if (key in input) out[key] = input[key] ?? null;
  if (withCost && input.unitCost !== undefined) out.unitCost = input.unitCost;
  return out;
}

/** A new catalog product; its other prices only from roles that see costs. */
export function createMaterial(input: Omit<CatalogProduct, 'id'>, actorId?: string): CatalogProduct {
  assertProductImage(input.image);
  const prices = priceChanges(input as unknown as Partial<MaterialChanges>, actorId, false);
  assertPricing({ ...prices, unitCost: input.unitCost });
  // PRE-03: its item code, if given (or generated when Settings ask for it); one item per code.
  const sku = skuOf(input.sku) ?? (SKU_RULES.generate ? nextSku() : undefined);
  if (sku) assertSkuFree(sku);
  const created: CatalogProduct = { ...input, id: `p-${catalog.length + 1}` };
  delete created.itemId;
  delete created.alternatives;
  delete created.sku;
  if (sku) created.sku = sku;
  for (const key of CATALOG_PRICE_KEYS) delete created[key];
  applyPrices(created, prices, actorId, 'manual', { isNew: true });
  catalog.unshift(created);
  return created;
}

/** PRE-02: the item's price changes, newest first, for roles that see costs. */
export function materialPriceHistory(id: string, actorId: string) {
  must(
    catalog.find((p) => p.id === id),
    'Material'
  );
  const role = roleOfUser(actorId);
  if (!role || !seesCost(role)) throw new Error('common.forbiddenAction');
  applyDuePrices(catalog, catalogPriceHistory, id);
  return catalogPriceHistory.filter((h) => h.materialId === id);
}

/** PRE-02: the catalog as read: scheduled prices whose Dubai date has come apply first. */
export function listMaterials() {
  applyDuePrices(catalog, catalogPriceHistory);
  return catalog;
}

/** PRE-02: cancels a scheduled price change before its date (roles that see costs); the history after it. */
export function cancelMaterialPriceChange(id: string, changeId: string, actorId: string) {
  must(
    catalog.find((p) => p.id === id),
    'Material'
  );
  const role = roleOfUser(actorId);
  if (!role || !seesCost(role)) throw new Error('common.forbiddenAction');
  cancelScheduledPrice(catalog, catalogPriceHistory, id, changeId, actorId);
  return catalogPriceHistory.filter((h) => h.materialId === id);
}

/**
 * Corrects a catalog product and its specification. New BOQ lines use it; saved BOQ lines keep their copy. Costs and
 * prices change only from roles that see them (when no actor is given, as in the older callers, the cost is kept as
 * given); PRE-02: every price change goes into the history.
 */
export function updateMaterial(id: string, input: MaterialChanges, actorId?: string): CatalogProduct {
  const row = must(
    catalog.find((p) => p.id === id),
    'Material'
  );
  const name = input.name?.trim();
  if (!name || !input.brand?.trim() || !input.model?.trim()) throw new Error('crmForms.blocked.name');
  if (!systemById[input.system]) throw new Error('crmForms.blocked.system');
  if (input.unitCost !== undefined && !(input.unitCost > 0)) throw new Error('crmForms.blocked.unitCost');
  const duplicate = catalog.some(
    (p) =>
      p.id !== id &&
      p.brand.trim().toLowerCase() === input.brand.trim().toLowerCase() &&
      p.model.trim().toLowerCase() === input.model.trim().toLowerCase()
  );
  if (duplicate) throw new Error('crmForms.blocked.modelExists');
  assertProductImage(input.image);
  // PRE-03: the linked store item takes the shared fields; its model stays unique in the store.
  const sku = skuOf(input.sku) ?? row.sku;
  assertItemSync({ id: row.id, itemId: row.itemId, sku }, input.model.trim());
  const prices = actorId ? priceChanges(input, actorId, true) : {};
  assertPricing({ ...currentPrices(row), ...prices });
  if (name !== row.name.en && name !== row.name.ar) row.name = { en: name, ar: name };
  row.system = input.system;
  row.brand = input.brand.trim();
  row.model = input.model.trim();
  if (!actorId && input.unitCost !== undefined) row.unitCost = input.unitCost;
  row.spec = input.spec?.trim() || undefined;
  if (input.image !== undefined) row.image = input.image || undefined;
  applyPrices(row, prices, actorId, 'manual', {
    effectiveDate: input.effectiveDate,
    note: input.priceNote,
    history: catalogPriceHistory
  });
  if (sku) row.sku = sku;
  syncToItem(row);
  return row;
}

export function assertProductImage(image: string | undefined) {
  const error = image ? productImageError(image) : undefined;
  if (error) throw new Error(error);
}

export interface NewSubmittalFile {
  name: string;
  type: string;
  size: number;
  url: string;
}

/**
 * Moves submittals on: draft → submitted (by Pre-Sales, with at least one file), submitted → approved or rejected
 * (by the reviewer; a rejection needs the reason), rejected → draft as the next revision. Every step is kept in the
 * submittal's decision log. The whole batch is refused when one of them is refused.
 */
export function setSubmittalStatus(ids: string[], status: Submittal['status'], actorId: string, reason?: string): void {
  const role = roleOfUser(actorId);
  const note = reason?.trim() ?? '';
  const rows = ids.map((id) =>
    must(
      submittals.find((s) => s.id === id),
      'Submittal'
    )
  );
  rows.forEach((row) => {
    if (status === 'submitted') {
      if (row.status !== 'draft') throw new Error('submittals.blocked.notDraft');
      if (!maySubmitSubmittal(role)) throw new Error('common.forbiddenAction');
      if (!revisionFiles(row).length) throw new Error('submittals.blocked.noFile');
    } else if (status === 'approved' || status === 'rejected') {
      if (row.status !== 'submitted') throw new Error('submittals.blocked.notSubmitted');
      if (!role || !SUBMITTAL_REVIEWERS.includes(role)) throw new Error('submittals.blocked.reviewerOnly');
      if (row.engineerId === actorId) throw new Error('submittals.blocked.ownSubmittal');
      if (status === 'rejected' && note.length < 3) throw new Error('submittals.blocked.reason');
    } else if (status === 'draft') {
      if (row.status !== 'rejected') throw new Error('submittals.blocked.notRejected');
      if (!maySubmitSubmittal(role)) throw new Error('common.forbiddenAction');
    } else {
      throw new Error('submittals.blocked.status');
    }
  });
  const at = new Date().toISOString();
  rows.forEach((row) => {
    const decision: SubmittalDecision = {
      revision: row.revision,
      action: status === 'draft' ? 'revised' : (status as SubmittalDecision['action']),
      by: actorId,
      at,
      reason: status === 'rejected' ? note : undefined,
      fileIds: status === 'draft' ? [] : revisionFiles(row).map((f) => f.id)
    };
    if (status === 'draft') row.revision += 1;
    row.status = status;
    row.date = at;
    row.decisions = [...(row.decisions ?? []), decision];
  });
}

/** Uploads a drawing or document to a submittal still being prepared (draft) or under review. */
export function addSubmittalFile(id: string, file: NewSubmittalFile, actorId: string): SurveyAttachment {
  const row: Submittal = must(
    submittals.find((s) => s.id === id),
    'Submittal'
  );
  if (row.status === 'approved') throw new Error('crmForms.blocked.submittalApproved');
  if (!file.name?.trim() || !file.url) throw new Error('surveys.attachment.missing');
  if (!isAllowedSubmittalFile(file.name, file.type)) throw new Error('crmForms.submittalFiles.type');
  if (!(file.size > 0) || file.size > SUBMITTAL_FILE_MAX_BYTES) throw new Error('crmForms.submittalFiles.size');
  const stored: SurveyAttachment = {
    id: `sf-${nextSerial()}`,
    name: file.name.trim(),
    type: file.type,
    size: file.size,
    url: file.url,
    uploadedBy: actorId,
    uploadedAt: new Date().toISOString()
  };
  row.files = [...(row.files ?? []), stored];
  return stored;
}
