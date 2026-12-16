import type { CatalogPriceChange, CatalogProduct } from '../../types/domain';
import type { SiteSurvey, Submittal, SurveyAttachment } from '../../types/records';
import type { BoqDocument } from '../../data/boq';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  boqKeys,
  clientKeys,
  followUpKeys,
  inventoryKeys,
  itemAlternativeKeys,
  itemLinkKeys,
  materialKeys,
  salesChainKeys,
  submittalKeys,
  surveyKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type { completeSurvey, NewSurveyAttachment, SurveyRequest, SurveyResult } from '../handoff/engine';
import type { MaterialChanges, NewSubmittalFile } from './engine';
import type { ItemLinkReview, ItemTrace } from '../items/engine';

/** PRE-03: what a change of the item master refreshes. */
const itemFlow = [materialKeys.all, inventoryKeys.all, itemLinkKeys.all, itemAlternativeKeys.all];

export type NewSubmittal = Omit<Submittal, 'id' | 'code' | 'revision' | 'status' | 'date'>;
export type NewMaterial = Omit<CatalogProduct, 'id'>;

export const presalesContract = {
  listSurveys: read<SiteSurvey[]>('/presales/surveys'),
  listBoqs: read<BoqDocument[]>('/presales/boqs'),
  getBoq: read<BoqDocument, { code: string }>('/presales/boqs/:code'),
  listSubmittals: read<Submittal[]>('/presales/submittals'),
  listMaterials: read<CatalogProduct[]>('/presales/materials'),
  /** PRE-02: every price change of a catalog item, newest first (roles that see costs). */
  materialPriceHistory: read<CatalogPriceChange[], { id: string }>('/presales/materials/:id/price-history'),
  /** PRE-03: catalog materials and store items not linked yet, with the pairs of the same model. */
  listItemLinks: read<ItemLinkReview>('/presales/item-links'),
  /** PRE-03: one item code end to end: BOQs, quotations, projects, material requests and purchase orders. */
  traceItem: read<ItemTrace, { sku: string }>('/presales/items/:sku/trace'),
  /** PRE-02: cancels a scheduled (future-dated) price change before its date; the item's history after it. */
  cancelMaterialPriceChange: write<CatalogPriceChange[], { id: string; changeId: string }>(
    'POST',
    '/presales/materials/:id/price-changes/:changeId/cancel',
    [materialKeys.all]
  ),

  /** Quick New: schedules the survey of a deal (converting its lead first when Sales may), with the site address. */
  requestSurvey: write<SiteSurvey, SurveyRequest>('POST', '/presales/surveys', [...salesChainKeys, followUpKeys.all]),
  scheduleSurvey: write<null, { id: string; date: string; engineerId: string }>(
    'POST',
    '/presales/surveys/:id/schedule',
    [surveyKeys.all, workflowKeys.all, followUpKeys.all]
  ),
  /** Cancels a scheduled visit with a reason; the survey can be scheduled again. */
  cancelSurveyVisit: write<SiteSurvey, { id: string; reason: string }>('POST', '/presales/surveys/:id/cancel', [
    surveyKeys.all,
    workflowKeys.all,
    followUpKeys.all
  ]),
  /** A site photo or document (image or PDF, up to 5 MB). */
  addSurveyAttachment: write<SurveyAttachment, { id: string } & NewSurveyAttachment>(
    'POST',
    '/presales/surveys/:id/attachments',
    [surveyKeys.all, followUpKeys.all]
  ),
  completeSurvey: write<ReturnType<typeof completeSurvey>, { id: string; result: SurveyResult }>(
    'POST',
    '/presales/surveys/:id/complete',
    [...salesChainKeys, followUpKeys.all]
  ),
  /** Starts the BOQ of a completed survey that has none yet. */
  startBoq: write<BoqDocument, { surveyId: string }>('POST', '/presales/boqs', salesChainKeys),
  saveBoq: write<null, { code: string; doc: BoqDocument }>('PUT', '/presales/boqs/:code', [boqKeys.all]),
  submitBoq: write<null, { code: string; doc: BoqDocument }>('POST', '/presales/boqs/:code/submit', [
    ...salesChainKeys,
    followUpKeys.all
  ]),
  approveBoq: write<null, { code: string }>('POST', '/presales/boqs/:code/approve', salesChainKeys),
  rejectBoq: write<null, { code: string; reason: string }>('POST', '/presales/boqs/:code/reject', salesChainKeys),
  /** Reopens the BOQ of a quotation being revised; it is approved and priced again. */
  reopenBoq: write<null, { code: string }>('POST', '/presales/boqs/:code/reopen', salesChainKeys),
  generateQuotation: write<{ code: string }, { code: string }>(
    'POST',
    '/presales/boqs/:code/quotation',
    salesChainKeys
  ),
  createSubmittal: write<Submittal, NewSubmittal>('POST', '/presales/submittals', [submittalKeys.all]),
  /** `reason` is required to reject. Submitting needs a file; deciding is the Technical Manager's. */
  setSubmittalStatus: write<null, { ids: string[]; status: Submittal['status']; reason?: string }>(
    'PATCH',
    '/presales/submittals/status',
    [submittalKeys.all]
  ),
  createMaterial: write<CatalogProduct, NewMaterial>('POST', '/presales/materials', [materialKeys.all]),
  updateMaterial: write<CatalogProduct, { id: string } & MaterialChanges>('PATCH', '/presales/materials/:id', itemFlow),
  /** PRE-03: links a material to a store item (it takes the item's code and shared fields); itemId null unlinks it. */
  linkItem: write<CatalogProduct, { materialId: string; itemId: string | null }>(
    'POST',
    '/presales/item-links',
    itemFlow
  ),
  /** PRE-03: the catalog material of an unlinked store item, with its code and shared fields. */
  createMaterialFromItem: write<CatalogProduct, { itemId: string; unitCost?: number; spec?: string }>(
    'POST',
    '/presales/item-links/from-item',
    itemFlow
  ),
  /** PRE-03: the approved alternatives of a catalog item (the whole list); the Technical Manager approves them. */
  saveMaterialAlternatives: write<
    CatalogProduct,
    { id: string; alternatives: { materialId: string; note?: string }[] }
  >('PUT', '/presales/materials/:id/alternatives', itemFlow),
  /** A drawing or document for a submittal: PDF, image or DWG / DXF, up to 10 MB. */
  addSubmittalFile: write<SurveyAttachment, { id: string } & NewSubmittalFile>(
    'POST',
    '/presales/submittals/:id/files',
    [submittalKeys.all, clientKeys.all]
  )
};

export const presalesRepository = createRepository(presalesContract, apiClient, 'presales');
