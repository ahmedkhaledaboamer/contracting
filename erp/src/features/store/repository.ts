import type {
  Allocation,
  CostPosting,
  GoodsReceipt,
  InventoryItem,
  ItemLabel,
  LotQty,
  MaterialRequest,
  PurchaseOrder,
  ReservationMove,
  ReservationRow,
  SerialLookup,
  StockAdjustment,
  StockCount,
  StockCountKind,
  StockMovement,
  StockTransfer,
  StockReturn,
  SupplierReturn,
  Warehouse,
  WarehouseId
} from '../../types/operations';
import { apiClient, createRepository, read, write } from '../../lib/api';
import {
  allocationKeys,
  billKeys,
  costKeys,
  inventoryKeys,
  itemLinkKeys,
  materialKeys,
  movementKeys,
  projectKeys,
  purchaseOrderKeys,
  purchaseRequestKeys,
  reservationKeys,
  receiptKeys,
  stockAdjustmentKeys,
  stockReturnKeys,
  serviceCostKeys,
  servicePartKeys,
  summaryKeys,
  supplierReturnKeys,
  accountingKeys,
  materialRequestKeys,
  warehouseKeys,
  workflowKeys,
  wastePercentKeys
} from '../../lib/api/queryKeys';
import type { IssueLots, IssueQtys, IssueSerials, ReceiveInput } from '../operations/engine';
import type { InventoryItemInput, SupplierReturnInput, WarehouseInput } from './engine';
import type { ReservationMoveInput } from './reservationMoves';

const stockFlow = [
  inventoryKeys.all,
  wastePercentKeys.all,
  materialRequestKeys.all,
  movementKeys.all,
  allocationKeys.all,
  receiptKeys.all,
  costKeys.all,
  stockReturnKeys.all,
  stockAdjustmentKeys.all,
  purchaseOrderKeys.all,
  billKeys.all,
  projectKeys.all,
  workflowKeys.all,
  supplierReturnKeys.all,
  servicePartKeys.all,
  serviceCostKeys.all,
  accountingKeys.all,
  reservationKeys.all,
  purchaseRequestKeys.all,
  ...summaryKeys
];

export const storeContract = {
  listInventory: read<InventoryItem[]>('/store/inventory'),
  /** STR-04: labels to print (barcode / QR) of the items named (ids comma-separated; all when left out). */
  itemLabels: read<ItemLabel[], { ids?: string; serials?: boolean; copies?: number }>('/store/labels'),
  /** STR-04: where a scanned serial number is. */
  lookupSerial: read<SerialLookup[], { serial: string }>('/store/serials/:serial'),
  listMovements: read<StockMovement[]>('/store/movements'),
  listReceipts: read<GoodsReceipt[]>('/store/receipts'),
  listAllocations: read<Allocation[]>('/store/allocations'),
  listCostPostings: read<CostPosting[]>('/store/cost-postings'),
  /** With what one issue note can take now. */
  listAllocatable:
    read<(PurchaseOrder & { toIssue: { model: string; qty: number; warehouseId?: WarehouseId }[] })[]>(
      '/store/allocatable'
    ),
  listWarehouses: read<Warehouse[]>('/store/warehouses'),
  listReturns: read<StockReturn[]>('/store/returns'),
  /** Stock counts that differ from the books, pending or decided. */
  listAdjustments: read<StockAdjustment[]>('/store/adjustments'),
  /** STR-03: transfers, in transit until received; counts (a blind one without the books while open). */
  listTransfers: read<StockTransfer[]>('/store/transfers'),
  listCounts: read<StockCount[]>('/store/counts'),
  /** Goods sent back to suppliers, pending or decided. */
  listSupplierReturns: read<SupplierReturn[]>('/store/supplier-returns'),

  /** What is set aside for projects now, with the requests that could take it. */
  listReservations: read<ReservationRow[]>('/store/reservations'),
  listReservationMoves: read<ReservationMove[]>('/store/reservation-moves'),
  /** Reserved stock to another project; the Procurement Manager approves, and the giver's part is bought again. */
  requestReservationMove: write<ReservationMove, ReservationMoveInput>('POST', '/store/reservation-moves', stockFlow),
  decideReservationMove: write<ReservationMove, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/store/reservation-moves/:id/decide',
    stockFlow
  ),
  /** The reserved material of a request is put together, ready to hand over. */
  pick: write<MaterialRequest | null, { id: string }>('POST', '/store/requests/:id/pick', stockFlow),

  receive: write<GoodsReceipt, Omit<ReceiveInput, 'by'>>('POST', '/store/receipts', stockFlow),
  /**
   * The actual issue: what was received on an order, or reserved for a material request, whole or the quantities given;
   * tracked items with their serial numbers.
   */
  allocate: write<
    { allocation: Allocation; posting: CostPosting },
    { poId?: string; mrId?: string; serials?: IssueSerials; qtys?: IssueQtys; lots?: IssueLots }
  >('POST', '/store/allocations', stockFlow),
  /** Stock leaving for anything but a project: waits for the Procurement Manager like a count. */
  stockOut: write<
    StockAdjustment,
    { itemId: string; warehouseId: WarehouseId; qty: number; reason: string; serials?: string[]; remnantId?: string }
  >('POST', '/store/stock-out', stockFlow),
  /** Creates a pending return; stock moves only when the Procurement Manager approves it. */
  returnToStock: write<
    StockReturn,
    { allocationId: string; model: string; qty: number; serials?: string[]; lots?: LotQty[] }
  >('POST', '/store/returns', stockFlow),
  decideStockReturn: write<StockReturn, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/store/returns/:id/decide',
    stockFlow
  ),
  /** Catalogue item with no stock yet: SKU, unit cost, minimum stock. */
  createItem: write<InventoryItem, InventoryItemInput>('POST', '/store/inventory', stockFlow),
  updateItem: write<InventoryItem, InventoryItemInput & { id: string }>('PATCH', '/store/inventory/:id', [
    ...stockFlow,
    materialKeys.all,
    itemLinkKeys.all
  ]),
  /** PRE-03: the store item of an unlinked catalog material, with its code and shared fields. */
  createItemFromMaterial: write<
    InventoryItem,
    { materialId: string; sku?: string; minStock?: number; serialized?: boolean; unit?: string }
  >('POST', '/store/inventory/from-material', [...stockFlow, materialKeys.all, itemLinkKeys.all]),
  createWarehouse: write<Warehouse, WarehouseInput>('POST', '/store/warehouses', [warehouseKeys.all]),
  /** Renames or closes one; only an empty warehouse closes. */
  updateWarehouse: write<Warehouse, WarehouseInput & { id: string }>('PATCH', '/store/warehouses/:id', [
    warehouseKeys.all
  ]),
  /** STR-03: dispatches stock to another warehouse; it is in transit until received there. */
  transfer: write<
    { code: string; id: string },
    {
      itemId: string;
      from: WarehouseId;
      to: WarehouseId;
      qty: number;
      note?: string;
      serials?: string[];
      remnantId?: string;
      lots?: LotQty[];
    }
  >('POST', '/store/transfers', stockFlow),
  /** What arrived; a shortfall needs a note and waits for approval as a count. */
  receiveTransfer: write<StockTransfer, { id: string; receivedQty: number; note?: string; serials?: string[] }>(
    'POST',
    '/store/transfers/:id/receive',
    stockFlow
  ),
  startCount: write<StockCount, { warehouseId: WarehouseId; kind: StockCountKind; itemIds?: string[] }>(
    'POST',
    '/store/counts',
    stockFlow
  ),
  recordCount: write<StockCount, { id: string; lines: { itemId: string; countedQty: number; serials?: string[] }[] }>(
    'POST',
    '/store/counts/:id/lines',
    stockFlow
  ),
  submitCount: write<StockCount, { id: string }>('POST', '/store/counts/:id/submit', stockFlow),
  /** STR-05: a remnant too short to use, written off once approved. */
  scrapRemnant: write<StockAdjustment, { id: string; remnantId: string; reason: string }>(
    'POST',
    '/store/inventory/:id/remnants/:remnantId/scrap',
    stockFlow
  ),
  /** A count that differs from the books; the balance changes only when the Procurement Manager approves it. */
  requestAdjustment: write<
    StockAdjustment,
    { itemId: string; warehouseId: WarehouseId; countedQty: number; reason: string; serials?: string[] }
  >('POST', '/store/adjustments', stockFlow),
  /** Received goods going back to the supplier; stock leaves only when the Procurement Manager approves. */
  requestSupplierReturn: write<SupplierReturn, Omit<SupplierReturnInput, 'warehouseId'> & { warehouseId: WarehouseId }>(
    'POST',
    '/store/supplier-returns',
    stockFlow
  ),
  /** Approval reduces stock and the order, and raises a debit note on the supplier bill when there is one. */
  decideSupplierReturn: write<SupplierReturn, { id: string; approve: boolean; comment?: string }>(
    'POST',
    '/store/supplier-returns/:id/decide',
    stockFlow
  ),
  decideAdjustment: write<StockAdjustment, { id: string; approve: boolean }>(
    'POST',
    '/store/adjustments/:id/decide',
    stockFlow
  )
};

export const storeRepository = createRepository(storeContract, apiClient, 'store');
