import { useQuery } from '@tanstack/react-query';
import { useList } from '../../lib/api/useCommand';
import {
  allocationKeys,
  checklistKeys,
  costKeys,
  handoffKeys,
  inventoryKeys,
  materialIssueKeys,
  materialKitKeys,
  srfFormKeys,
  materialRequestKeys,
  movementKeys,
  projectKeys,
  purchaseOrderKeys,
  purchaseRequestKeys,
  receiptKeys,
  reservationKeys,
  rfqKeys,
  siteReportKeys,
  siteVisitKeys,
  snagKeys,
  stockAdjustmentKeys,
  supplierReturnKeys,
  stockReturnKeys,
  supplierKeys,
  taskKeys,
  wastePercentKeys
} from '../../lib/api/queryKeys';
import { procurementRepository } from '../procurement/repository';
import { projectsRepository } from '../projects/repository';
import { storeRepository } from '../store/repository';
import { technicalRepository } from '../technical/repository';

export const useProjects = () => useList(projectKeys.list(), projectsRepository.list);
export const useUnregistered = () =>
  useList(handoffKeys.list({ unregistered: true }), projectsRepository.listUnregistered);
export const useTasks = () => useList(taskKeys.list(), technicalRepository.listTasks);
export const useSiteReports = () => useList(siteReportKeys.list(), technicalRepository.listReports);
export const useChecklists = () => useList(checklistKeys.list(), technicalRepository.listChecklists);
export const useSnags = () => useList(snagKeys.list(), technicalRepository.listSnags);
export const useSiteVisits = () => useList(siteVisitKeys.list(), technicalRepository.listVisits);
export const useSuppliers = () => useList(supplierKeys.list(), procurementRepository.listSuppliers);
export const useMaterialRequests = () =>
  useList(materialRequestKeys.list(), procurementRepository.listMaterialRequests);
export const useMaterialIssues = ({ enabled = true } = {}) =>
  useList(materialIssueKeys.list(), technicalRepository.listMaterialIssues, { enabled });
export const usePurchaseRequests = () =>
  useList(purchaseRequestKeys.list(), procurementRepository.listPurchaseRequests);
export const useRfqs = () => useList(rfqKeys.list(), procurementRepository.listRfqs);
export const usePurchaseOrders = () => useList(purchaseOrderKeys.list(), procurementRepository.listPurchaseOrders);
export const useGoodsReceipts = () => useList(receiptKeys.list(), storeRepository.listReceipts);
export const useAllocations = () => useList(allocationKeys.list(), storeRepository.listAllocations);
export const useAllocatable = () => useList(allocationKeys.list({ ready: true }), storeRepository.listAllocatable);
export const useReservations = ({ enabled = true } = {}) =>
  useList(reservationKeys.list(), storeRepository.listReservations, { enabled });
export const useReservationMoves = () =>
  useList(reservationKeys.list({ moves: true }), storeRepository.listReservationMoves);
/** PRJ-06: each model's own waste percent (no stock), for the over-BOQ preview. */
export const useWastePercents = ({ enabled = true } = {}) =>
  useList(wastePercentKeys.list(), technicalRepository.listWastePercents, { enabled });
export const useMaterialKits = ({ enabled = true } = {}) =>
  useList(materialKitKeys.list(), technicalRepository.listMaterialKits, { enabled });
/** SRF-03: each system's request form. */
export const useSrfForms = ({ enabled = true } = {}) =>
  useList(srfFormKeys.list(), technicalRepository.listSrfForms, { enabled });
export const useMovements = () => useList(movementKeys.list(), storeRepository.listMovements);
export const useStockReturns = () => useList(stockReturnKeys.list(), storeRepository.listReturns);
export const useStockAdjustments = () => useList(stockAdjustmentKeys.list(), storeRepository.listAdjustments);
/** STR-03: transfers in transit and received; counts. */
export const useStockTransfers = () =>
  useList(stockAdjustmentKeys.list({ transfers: true }), storeRepository.listTransfers);
export const useStockCounts = () => useList(stockAdjustmentKeys.list({ counts: true }), storeRepository.listCounts);
export const useSupplierReturns = () => useList(supplierReturnKeys.list(), storeRepository.listSupplierReturns);
/** Stock balances are for Procurement only; pass `enabled: false` for roles that must not load them. */
export const useInventory = ({ enabled = true } = {}) =>
  useList(inventoryKeys.list(), storeRepository.listInventory, { enabled });
export const useCostPostings = () => useList(costKeys.list(), storeRepository.listCostPostings);

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: projectKeys.detail(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => projectsRepository.get({ id: id ?? '' }, signal)
  });
}

export function useRfqScores(id: string) {
  return useQuery({
    queryKey: rfqKeys.detail(id),
    queryFn: ({ signal }) => procurementRepository.rfqScores({ id }, signal)
  });
}
