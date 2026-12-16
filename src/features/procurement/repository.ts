import type {
  LineShareInput,
  MaterialRequest,
  PurchaseOrder,
  PurchaseRequest,
  QuoteInput,
  Rfq,
  Supplier,
  SupplierDocumentKind
} from '../../types/operations';
import type { ItemAlternative } from '../items/engine';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  accountingKeys,
  inventoryKeys,
  movementKeys,
  receiptKeys,
  billKeys,
  costKeys,
  materialRequestKeys,
  projectKeys,
  purchaseOrderKeys,
  purchaseRequestKeys,
  rfqKeys,
  summaryKeys,
  supplierKeys,
  workflowKeys
} from '../../lib/api/queryKeys';
import type { ManualPurchaseRequestInput, SupplierUpdate } from './engine';
import type { AwardLine, DirectOrderInput } from './quotes';
import type { IssuedPdf } from '../documents/issuedPdf';
import type { ConsolidationGroup } from './mrLines';

export type NewSupplier = Pick<
  Supplier,
  'name' | 'categories' | 'leadDays' | 'paymentTerms' | 'contact' | 'phone' | 'email' | 'country'
> &
  Partial<Pick<Supplier, 'currency' | 'bankName' | 'iban' | 'swift' | 'kind' | 'trn'>>;

const orderFlow = [
  inventoryKeys.all,
  movementKeys.all,
  receiptKeys.all,
  materialRequestKeys.all,
  purchaseRequestKeys.all,
  rfqKeys.all,
  purchaseOrderKeys.all,
  billKeys.all,
  projectKeys.all,
  workflowKeys.all,
  ...summaryKeys
];

export const procurementContract = {
  listSuppliers: read<Supplier[]>('/procurement/suppliers'),
  listMaterialRequests: read<MaterialRequest[]>('/procurement/material-requests'),
  listPurchaseRequests: read<PurchaseRequest[]>('/procurement/purchase-requests'),
  listRfqs: read<Rfq[]>('/procurement/rfqs'),
  listPurchaseOrders: read<PurchaseOrder[]>('/procurement/purchase-orders'),
  /** PRE-03: the approved alternatives the store keeps, by model, suggested first for a substitute. */
  listItemAlternatives: read<{ model: string; alternatives: ItemAlternative[] }[]>('/procurement/item-alternatives'),
  /** INT-03: an approved purchase order as a server PDF, with the PO terms of its template; not for the site team. */
  purchaseOrderPdf: read<IssuedPdf, { id: string }>('/procurement/purchase-orders/:id/pdf'),
  /** SRF-03: the material request as raised, with its form answers; quantities only. */
  materialRequestPdf: read<IssuedPdf, { id: string }>('/procurement/material-requests/:id/pdf'),
  /** The RFQ as one invited supplier receives it: quantities only, with the RFQ terms of its template. */
  rfqPdf: read<IssuedPdf, { id: string; supplierId: string }>('/procurement/rfqs/:id/suppliers/:supplierId/pdf'),
  rfqScores: read<{ supplierId: string; score: number }[], { id: string }>('/procurement/rfqs/:id/scores'),

  /** The Project Manager (his projects), Technical or management; never the requester. A rejection needs a comment. */
  decideMaterialRequests: write<null, { ids: string[]; approve: boolean; comment?: string }>(
    'POST',
    '/procurement/material-requests/decide',
    orderFlow
  ),
  /** Before the shortage is ordered: frees what was reserved. */
  cancelMaterialRequest: write<MaterialRequest, { id: string; reason: string }>(
    'POST',
    '/procurement/material-requests/:id/cancel',
    orderFlow
  ),
  /** PRJ-05: whoever raised the request, or the store, proposes another item for a line, with the reason. */
  proposeMaterialSubstitute: write<MaterialRequest, { id: string; lineId: string; model: string; reason: string }>(
    'POST',
    '/procurement/material-requests/:id/lines/:lineId/substitute',
    orderFlow
  ),
  /** PRJ-05: whoever decides the request decides the substitute; never the requester or the proposer. */
  decideMaterialSubstitute: write<MaterialRequest, { id: string; lineId: string; approve: boolean; comment?: string }>(
    'POST',
    '/procurement/material-requests/:id/lines/:lineId/substitute/decide',
    orderFlow
  ),
  /** PRJ-05: approved lines still to buy, by item, ready to consolidate. */
  listConsolidationLines: read<ConsolidationGroup[]>('/procurement/consolidation'),
  /** PRJ-05: lines of one item from several requests into one purchase request, split by project. */
  consolidateMaterialLines: write<PurchaseRequest, { lines: { mrId: string; lineId: string }[]; note?: string }>(
    'POST',
    '/procurement/consolidations',
    orderFlow
  ),

  decideOperations: write<null, { items: { kind: 'pr' | 'po' | 'material'; id: string }[]; approve: boolean }>(
    'POST',
    '/procurement/decisions',
    orderFlow
  ),
  decidePurchaseRequests: write<null, { ids: string[]; approve: boolean }>(
    'POST',
    '/procurement/purchase-requests/decide',
    orderFlow
  ),
  /** Sends a draft (for example a minimum-stock request) to the approver. */
  submitPurchaseRequest: write<null, { id: string }>('POST', '/procurement/purchase-requests/:id/submit', orderFlow),
  reopenPurchaseRequest: write<null, { id: string }>('POST', '/procurement/purchase-requests/:id/reopen', orderFlow),
  addSupplier: write<Supplier, NewSupplier>('POST', '/procurement/suppliers', [supplierKeys.all]),
  updateSupplier: write<Supplier, SupplierUpdate & { id: string }>('PATCH', '/procurement/suppliers/:id', [
    supplierKeys.all,
    rfqKeys.all
  ]),
  /** The Procurement Manager or management approve a new supplier, never whoever added it; refusing needs a note. */
  decideSupplier: write<Supplier, { id: string; approve: boolean; note?: string }>(
    'POST',
    '/procurement/suppliers/:id/decide',
    [supplierKeys.all]
  ),
  /** Accounts (or the GM / CEO) verify or refuse a supplier's new bank details; never whoever entered them. */
  decideSupplierBank: write<Supplier, { id: string; approve: boolean; note: string }>(
    'POST',
    '/procurement/suppliers/:id/bank/decide',
    [supplierKeys.all]
  ),
  /** PRE-04: another bank account of the supplier; paid only once Accounts verify it. */
  addSupplierAccount: write<Supplier, { id: string; bankName?: string; iban: string; swift?: string }>(
    'POST',
    '/procurement/suppliers/:id/accounts',
    [supplierKeys.all]
  ),
  decideSupplierAccount: write<Supplier, { id: string; accountId: string; approve: boolean; note: string }>(
    'POST',
    '/procurement/suppliers/:id/accounts/:accountId/decide',
    [supplierKeys.all]
  ),
  makeSupplierAccountPrimary: write<Supplier, { id: string; accountId: string }>(
    'POST',
    '/procurement/suppliers/:id/accounts/:accountId/primary',
    [supplierKeys.all]
  ),
  removeSupplierAccount: write<Supplier, { id: string; accountId: string }>(
    'DELETE',
    '/procurement/suppliers/:id/accounts/:accountId',
    [supplierKeys.all]
  ),
  addSupplierDocument: write<
    Supplier,
    { id: string; kind: SupplierDocumentKind; name: string; number?: string; expiresAt?: string }
  >('POST', '/procurement/suppliers/:id/documents', [supplierKeys.all]),
  removeSupplierDocument: write<Supplier, { id: string; documentId: string }>(
    'DELETE',
    '/procurement/suppliers/:id/documents/:documentId',
    [supplierKeys.all]
  ),
  /** PRE-01: the supplier's price for an item; the one it replaces stays in the history. */
  setSupplierPrice: write<Supplier, { id: string; model: string; price: number; currency?: string; from?: string }>(
    'POST',
    '/procurement/suppliers/:id/prices',
    [supplierKeys.all]
  ),
  /** A purchase request raised by hand (project optional); it goes to the Procurement Manager as pending. */
  createPurchaseRequest: write<PurchaseRequest, ManualPurchaseRequestInput>(
    'POST',
    '/procurement/purchase-requests',
    orderFlow
  ),
  /** A new expected delivery date from the supplier. */
  updatePurchaseOrder: write<PurchaseOrder, { id: string; eta: string }>(
    'PATCH',
    '/procurement/purchase-orders/:id',
    orderFlow
  ),
  /** Only before anything is received or billed; the RFQ goes back to its comparison. */
  cancelPurchaseOrder: write<PurchaseOrder, { id: string; reason: string }>(
    'POST',
    '/procurement/purchase-orders/:id/cancel',
    orderFlow
  ),
  /** Cancels the quantity not received on a partly delivered order; refused while more than what arrived is billed. */
  closePurchaseOrderShort: write<PurchaseOrder, { id: string; reason: string }>(
    'POST',
    '/procurement/purchase-orders/:id/close-short',
    [...orderFlow, accountingKeys.all]
  ),
  /** PRC-01: splits order lines across projects, cost centres and stock, adding up to each line. */
  setPurchaseOrderAllocations: write<
    PurchaseOrder,
    { id: string; lines: { lineId: string; allocations: LineShareInput[] }[] }
  >('PUT', '/procurement/purchase-orders/:id/allocations', [...orderFlow, projectKeys.all]),
  createRfq: write<Rfq, { id: string; supplierIds: string[]; due: string }>(
    'POST',
    '/procurement/purchase-requests/:id/rfq',
    orderFlow
  ),
  /** The suppliers' replies; the backend requires them outside development (PROCUREMENT_SIMULATE_QUOTES). */
  collectQuotes: write<null, { id: string; quotes?: QuoteInput[] }>('POST', '/procurement/rfqs/:id/collect', [
    rfqKeys.all
  ]),
  awardRfq: write<PurchaseOrder, { id: string; supplierId: string; advancePercent?: number }>(
    'POST',
    '/procurement/rfqs/:id/award',
    orderFlow
  ),
  /** One RFQ awarded to several suppliers, an order each; together exactly what is still to buy. */
  splitAwardRfq: write<PurchaseOrder[], { id: string; lines: AwardLine[]; advancePercent?: number }>(
    'POST',
    '/procurement/rfqs/:id/award-split',
    orderFlow
  ),
  /** An order without an RFQ: direct up to the limit of Settings › Automation, or an emergency. */
  orderDirect: write<PurchaseOrder, { id: string } & DirectOrderInput>(
    'POST',
    '/procurement/purchase-requests/:id/order',
    orderFlow
  ),
  setDirectToSite: write<PurchaseOrder, { id: string; direct: boolean }>(
    'PATCH',
    '/procurement/orders/:id/direct-to-site',
    orderFlow
  ),
  confirmSiteReceipt: write<null, { id: string; lines: { lineId: string; qty: number; serials?: string[] }[] }>(
    'POST',
    '/procurement/orders/:id/site-receipt',
    [...orderFlow, costKeys.all]
  ),
  decidePurchaseOrders: write<null, { ids: string[]; approve: boolean }>(
    'POST',
    '/procurement/purchase-orders/decide',
    orderFlow
  ),
  decideMaterialApprovals: write<null, { ids: string[]; approve: boolean }>(
    'POST',
    '/procurement/material-approvals/decide',
    orderFlow
  )
};

export const procurementRepository = createRepository(procurementContract, apiClient, 'procurement');
