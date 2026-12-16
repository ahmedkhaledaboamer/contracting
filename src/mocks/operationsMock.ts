import {
  recordStockCount,
  scrapRemnant,
  startStockCount,
  stockCountView,
  submitStockCount
} from '../features/store/counts';
import { stampSkus } from '../features/items/itemCodes';
import { alternativesByModel, createItemFromMaterial } from '../features/items/engine';
import { ratedSupplier } from '../features/procurement/supplierRating';
import { listSrfForms, saveSrfForms, SrfFormError } from '../features/procurement/srfForms';
import { ownWastePercents } from '../features/procurement/waste';
import { withLineStatuses } from '../features/procurement/mrLines';
import {
  consolidateMaterialLines,
  decideSubstitute,
  listConsolidationLines,
  proposeSubstitute
} from '../features/operations/engine/materialLines';
import {
  addSupplierAccount,
  addSupplierDocument,
  decideSupplierAccount,
  makeSupplierAccountPrimary,
  removeSupplierAccount,
  removeSupplierDocument,
  setSupplierPrice
} from '../features/procurement/supplierRecords';
import type { MockImplementation } from '../lib/api';
import type { MaterialRequest } from '../types/operations';
import {
  allocations,
  costPostings,
  goodsReceipts,
  materialKits,
  materialRequests,
  purchaseOrders,
  purchaseRequests,
  reservationMoves,
  rfqs,
  stockAdjustments,
  supplierReturns,
  stockMovements,
  stockReturns,
  stockTransfers,
  stockCounts
} from '../data/procurement';
import { inventory } from '../data/inventory';
import { checklists, projects, siteReports, siteVisits, snags, techTasks } from '../data/projects';
import { suppliers, warehouses } from '../data/suppliers';
import {
  addDocument,
  addIssue,
  addLog,
  addMilestone,
  addSiteReport,
  reviewSiteReport,
  addSnag,
  addSupplier,
  allocatable,
  allocateToProject,
  awardRfq,
  orderDirect,
  splitAwardRfq,
  toIssue,
  checkIn,
  checkOut,
  correctSiteVisit,
  collectQuotes,
  confirmSiteReceipt,
  createMaterialRequest,
  createVariation,
  createRfq,
  createTask,
  decideMaterialApproval,
  decideTeam,
  submitBaseline,
  reviewBaseline,
  requestEarlyProcurement,
  reviewEarlyProcurement,
  cancelMaterialRequest,
  confirmMaterialIssue,
  decideMaterialRequest,
  issueRequest,
  siteIssues,
  decidePurchaseOrder,
  decidePurchaseRequest,
  decideStockReturn,
  moveTask,
  proposeTeam,
  receiveStock,
  registerProject,
  setDelayRecord,
  teamAvailability,
  reopenPurchaseRequest,
  reviseEstimate,
  reviewProgress,
  reviewQc,
  reviewVariation,
  updateVariation,
  reschedulePhase,
  reviewSchedule,
  setMaterialPlan,
  returnToStock,
  scoreQuotes,
  setAreaProgress,
  setDirectToSite,
  setCheckItem,
  setIssueStatus,
  setProjectStatus,
  setSnagStatus,
  submitPurchaseRequest,
  toggleMilestone,
  unregisteredHandoffs
} from '../features/operations/engine';
import { sendHandoverLink } from '../features/portal/engine';
import { bills, pettyCash } from '../data/finance';
import { laborCosts } from '../data/costing';
import { projectProfitabilityView } from '../features/projects/costing';
import { historyForProject } from '../features/projects/history';
import { materialReconciliation } from '../features/projects/reconciliation';
import { automationSettings } from '../data/settings';
import { laborRates, listLabor, reviewLabor, submitLabor } from '../features/labor/engine';
import type { procurementContract } from '../features/procurement/repository';
import type { projectsContract } from '../features/projects/repository';
import type { storeContract } from '../features/store/repository';
import type { technicalContract } from '../features/technical/repository';
import { MockHttpError } from './createHandlers';
import { removeMilestone, updateMilestone, updateProjectDetails } from '../features/projects/engine';
import { addCheckItem, updateSnag, updateTask } from '../features/technical/engine';
import {
  cancelPurchaseOrder,
  closePurchaseOrderShort,
  setPurchaseOrderAllocations,
  createManualPurchaseRequest,
  decideSupplier,
  decideSupplierBank,
  updatePurchaseOrder,
  updateSupplier
} from '../features/procurement/engine';
import {
  createInventoryItem,
  inventoryView,
  requestStockOut,
  saveWarehouse,
  decideStockAdjustment,
  decideSupplierReturn,
  requestStockAdjustment,
  requestSupplierReturn,
  transferStock,
  receiveTransfer,
  updateInventoryItem
} from '../features/store/engine';
import { itemLabels, lookupSerial } from '../features/store/barcodes';
import {
  decideReservationMove,
  pickRequest,
  requestReservationMove,
  reservationRows
} from '../features/store/reservationMoves';
import { nextSerial } from '../features/engineUtils';
import { roleOfUser } from '../lib/permissions';
import { seesStockBalances } from '../lib/accessPolicy';
import { procurementPdfMock, technicalPdfMock } from './documentPdfMock';

/** SRF-03: a form or its answers that do not pass come back as the API's 422, field by field. */
const srfFormCall = <T>(run: () => T): T => {
  try {
    return run();
  } catch (error) {
    if (error instanceof SrfFormError) throw new MockHttpError(422, error.message, error.fieldErrors);
    throw error;
  }
};

const done = <T>(run: () => T) => {
  run();
  return null;
};

export const projectsMock: MockImplementation<typeof projectsContract> = {
  list: () => projects,
  get: ({ id }) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw new MockHttpError(404, 'Project not found');
    return project;
  },
  listUnregistered: () => unregisteredHandoffs(),
  availability: ({ from, to, projectId }) => teamAvailability(from, to, projectId),
  profitability: ({ id }) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw new MockHttpError(404, 'Project not found');
    return projectProfitabilityView(project, {
      costPostings,
      stockMovements,
      inventory,
      laborCosts,
      pettyCash,
      bills,
      purchaseOrders
    });
  },
  materialReconciliation: ({ id }) => {
    const project = projects.find((p) => p.id === id);
    if (!project) throw new MockHttpError(404, 'Project not found');
    return materialReconciliation(project, {
      inventory,
      stockMovements,
      purchaseOrders,
      stockReturns,
      materialRequests,
      wastePercent: automationSettings.boqWastePercent
    });
  },
  history: ({ id }) => historyForProject(id),
  listLabor: ({ projectId }) => listLabor(projectId || undefined),
  laborRates: () => laborRates(),
  submitLabor: ({ id, ...input }, { actorId }) =>
    submitLabor(
      {
        ...input,
        projectId: id,
        hours: Number(input.hours),
        rate: input.rate === undefined ? undefined : Number(input.rate)
      },
      actorId
    ),
  reviewLabor: ({ laborId, approve, reason }, { actorId }) => reviewLabor(laborId, approve, actorId, reason),

  register: (input, { actorId }) => registerProject(input, actorId),
  reschedulePhase: ({ id, days, ...input }, { actorId }) =>
    done(() => reschedulePhase(id, { ...input, days: Number(days) }, actorId)),
  reviewSchedule: ({ id, changeId, approve, comment }, { actorId }) =>
    done(() => reviewSchedule(id, changeId, approve, actorId, comment)),
  setMaterialPlan: ({ id, items }, { actorId }) => done(() => setMaterialPlan(id, items, actorId)),
  addMilestone: ({ id, name, date, reason }, { actorId }) => done(() => addMilestone(id, name, date, reason, actorId)),
  toggleMilestone: ({ id, milestoneId }) => done(() => toggleMilestone(id, milestoneId)),
  updateMilestone: ({ id, milestoneId, name, date, reason }, { actorId }) =>
    updateMilestone(id, milestoneId, { name, date, reason }, actorId),
  removeMilestone: ({ id, milestoneId, reason }, { actorId }) => removeMilestone(id, milestoneId, reason, actorId),
  updateDetails: ({ id, ...input }, { actorId }) => updateProjectDetails(id, input, actorId),
  setAreaProgress: ({ id, areaId, percent, boqItemId, executedQty }, { actorId }) =>
    done(() =>
      setAreaProgress(
        id,
        areaId,
        percent,
        actorId,
        boqItemId && executedQty ? { boqItemId, qty: executedQty } : undefined
      )
    ),
  reviewProgress: ({ id, submissionId, approve, comment }, { actorId }) =>
    done(() => reviewProgress(id, submissionId, approve, actorId, comment)),
  reviewQc: ({ id, approve, reason }, { actorId }) => done(() => reviewQc(id, approve, actorId, reason)),
  createVariation: ({ id, ...input }, { actorId }) => createVariation({ projectId: id, ...input }, actorId),
  updateVariation: ({ id, variationId, ...input }, { actorId }) =>
    done(() => updateVariation(id, variationId, { projectId: id, ...input }, actorId)),
  reviewVariation: ({ id, variationId, stage, approve, comment }, { actorId }) =>
    done(() => reviewVariation(id, variationId, stage, approve, actorId, comment)),
  reviseEstimate: ({ id, material, labor, subcontract, other, reason }, { actorId }) =>
    done(() =>
      reviseEstimate(
        id,
        {
          material: Number(material),
          labor: Number(labor),
          subcontract: Number(subcontract),
          other: Number(other),
          reason: String(reason ?? '')
        },
        actorId
      )
    ),
  setStatus: ({ id, status, reason }, { actorId }) => done(() => setProjectStatus(id, status, actorId, reason)),
  addLog: ({ id, entry }, { actorId }) => done(() => addLog(id, { ...entry, by: actorId })),
  addIssue: ({ id, entry }) => done(() => addIssue(id, entry)),
  setIssueStatus: ({ id, issueId, status }) => done(() => setIssueStatus(id, issueId, status)),
  addDocument: ({ id, ...input }, { actorId }) => addDocument(id, input, actorId),
  proposeTeam: ({ id, note, ...team }, { actorId }) => done(() => proposeTeam(id, team, actorId, note)),
  decideTeam: ({ id, approve, reason }, { actorId }) => done(() => decideTeam(id, approve, actorId, reason)),
  submitBaseline: ({ id, note }, { actorId }) => submitBaseline(id, actorId, note),
  reviewBaseline: ({ id, approve, comment }, { actorId }) => reviewBaseline(id, approve, actorId, comment),
  requestEarlyProcurement: ({ id, reason, items, limit }, { actorId }) =>
    requestEarlyProcurement(
      id,
      {
        reason,
        items: items.map((i) => ({ model: i.model, qty: Number(i.qty) })),
        limit: limit === undefined ? undefined : Number(limit)
      },
      actorId
    ),
  reviewEarlyProcurement: ({ id, exceptionId, approve, comment }, { actorId }) =>
    reviewEarlyProcurement(id, exceptionId, approve, actorId, comment),
  setDelayRecord: ({ taskId, ...input }, { actorId }) => setDelayRecord(taskId, input, actorId),

  sendHandoverLink: ({ id }, { actorId }) => sendHandoverLink(id, actorId)
};

export const technicalMock: MockImplementation<typeof technicalContract> = {
  ...technicalPdfMock,
  listTasks: () => techTasks,
  listReports: () => siteReports,
  listChecklists: () => checklists,
  listSnags: () => snags,
  listVisits: () => siteVisits,
  listMaterialKits: () => materialKits,
  listWastePercents: () => ownWastePercents(inventory),
  saveMaterialKits: ({ kits }) => {
    materialKits.splice(0, materialKits.length, ...kits.map((k) => ({ ...k, id: k.id ?? `kit-${nextSerial()}` })));
    return materialKits;
  },

  createTask: (input) => createTask(input),
  moveTask: ({ id, status }) => done(() => moveTask(id, status)),
  updateTask: ({ id, ...input }) => updateTask(id, input),
  addReport: (input) => addSiteReport(input),
  reviewReport: ({ id, approve, reason }, { actorId }) => reviewSiteReport(id, approve, actorId, reason),
  setCheckItem: ({ id, itemId, state }, { actorId }) => done(() => setCheckItem(id, itemId, state, actorId)),
  addSnag: (input) => addSnag(input),
  updateSnag: ({ id, ...input }) => updateSnag(id, input),
  addCheckItem: ({ id, label, mandatory }, { actorId }) => addCheckItem(id, { label, mandatory }, actorId),
  setSnagStatus: ({ id, status }) => done(() => setSnagStatus(id, status)),
  checkIn: ({ employeeId, projectId }, { actorId }) => done(() => checkIn(employeeId, projectId, actorId)),
  checkOut: ({ employeeId }, { actorId }) => done(() => checkOut(employeeId, actorId)),
  correctVisit: (input, { actorId }) => correctSiteVisit(input, actorId),
  // Engineers get the request only: what was covered from stock stays with Procurement.
  listSrfForms: () => listSrfForms(),
  saveSrfForms: ({ forms }) => srfFormCall(() => saveSrfForms(forms)),
  createMaterialRequest: (input, { actorId }) => {
    const { mr } = srfFormCall(() => createMaterialRequest({ ...input, requestedBy: actorId }));
    return { mr: { ...mr, lines: mr.lines.map((line) => ({ ...line, inStock: undefined })) } };
  },
  listMaterialIssues: (_, { actorId }) => siteIssues(actorId),
  confirmMaterialIssue: ({ id, lines, note }, { actorId }) => confirmMaterialIssue(id, lines ?? [], note, actorId)
};

/** PRJ-05: one request as the list shows it, after a change to its lines. */
/** PRE-03: each line with the code of its item, as the backend stamps them on save. */
const withSkus = <T extends { lines: MaterialRequest['lines'] }>(row: T): T => ({
  ...row,
  lines: stampSkus(row.lines)
});

const linesView = (mr: MaterialRequest, actorId: string) => {
  const [listed] = withLineStatuses([mr], materialRequests, allocations).map(withSkus);
  const role = roleOfUser(actorId);
  return role && seesStockBalances(role)
    ? listed
    : { ...listed, lines: listed.lines.map((line) => ({ ...line, inStock: undefined })) };
};

export const procurementMock: MockImplementation<typeof procurementContract> = {
  ...procurementPdfMock,
  listSuppliers: () => suppliers.map(ratedSupplier),
  listMaterialRequests: (_, { actorId }) => {
    // PRJ-05: each line with its status and what the store issued of it.
    const listed = withLineStatuses(materialRequests, materialRequests, allocations).map(withSkus);
    const role = roleOfUser(actorId);
    if (role && seesStockBalances(role)) return listed;
    return listed.map((mr) => ({ ...mr, lines: mr.lines.map((line) => ({ ...line, inStock: undefined })) }));
  },
  listPurchaseRequests: () => purchaseRequests,
  listRfqs: () => rfqs,
  listPurchaseOrders: () => purchaseOrders.map(withSkus),
  listItemAlternatives: () => alternativesByModel(),
  rfqScores: ({ id }) => {
    const rfq = rfqs.find((r) => r.id === id);
    if (!rfq) throw new MockHttpError(404, 'RFQ not found');
    return scoreQuotes(rfq);
  },

  decideOperations: ({ items, approve }, { actorId }) =>
    done(() =>
      items.forEach(({ kind, id }) => {
        if (kind === 'pr') decidePurchaseRequest(id, actorId, approve);
        if (kind === 'po') decidePurchaseOrder(id, actorId, approve);
        if (kind === 'material') decideMaterialApproval(id, approve, actorId);
      })
    ),
  decidePurchaseRequests: ({ ids, approve }, { actorId }) =>
    done(() => ids.forEach((id) => decidePurchaseRequest(id, actorId, approve))),
  submitPurchaseRequest: ({ id }, { actorId }) => done(() => submitPurchaseRequest(id, actorId)),
  reopenPurchaseRequest: ({ id }) => done(() => reopenPurchaseRequest(id)),
  addSupplier: (input, { actorId }) => addSupplier(input, actorId),
  updateSupplier: ({ id, ...input }, { actorId }) => updateSupplier(id, input, actorId),
  decideSupplier: ({ id, approve, note }, { actorId }) => decideSupplier(id, Boolean(approve), note ?? '', actorId),
  decideSupplierBank: ({ id, approve, note }, { actorId }) => decideSupplierBank(id, Boolean(approve), note, actorId),
  addSupplierAccount: ({ id, ...input }, { actorId }) => addSupplierAccount(id, input, actorId),
  decideSupplierAccount: ({ id, accountId, approve, note }, { actorId }) =>
    decideSupplierAccount(id, accountId, Boolean(approve), note, actorId),
  makeSupplierAccountPrimary: ({ id, accountId }, { actorId }) => makeSupplierAccountPrimary(id, accountId, actorId),
  removeSupplierAccount: ({ id, accountId }) => removeSupplierAccount(id, accountId),
  addSupplierDocument: ({ id, ...input }, { actorId }) => addSupplierDocument(id, input, actorId),
  removeSupplierDocument: ({ id, documentId }) => removeSupplierDocument(id, documentId),
  setSupplierPrice: ({ id, ...input }, { actorId }) => setSupplierPrice(id, input, actorId),
  createPurchaseRequest: (input, { actorId }) => createManualPurchaseRequest(input, actorId),
  updatePurchaseOrder: ({ id, eta }) => updatePurchaseOrder(id, { eta }),
  cancelPurchaseOrder: ({ id, reason }, { actorId }) => cancelPurchaseOrder(id, reason, actorId),
  closePurchaseOrderShort: ({ id, reason }, { actorId }) => closePurchaseOrderShort(id, reason, actorId),
  setPurchaseOrderAllocations: ({ id, lines }, { actorId }) => setPurchaseOrderAllocations(id, lines, actorId),
  createRfq: ({ id, supplierIds, due }) => createRfq(id, supplierIds, due),
  collectQuotes: ({ id, quotes }) => done(() => collectQuotes(id, quotes)),
  awardRfq: ({ id, supplierId, advancePercent }, { actorId }) => awardRfq(id, supplierId, actorId, advancePercent),
  splitAwardRfq: ({ id, lines, advancePercent }, { actorId }) => splitAwardRfq(id, lines, actorId, advancePercent),
  orderDirect: ({ id, ...input }, { actorId }) => orderDirect(id, input, actorId),
  setDirectToSite: ({ id, direct }) => setDirectToSite(id, direct),
  confirmSiteReceipt: ({ id, lines }, { actorId }) => done(() => confirmSiteReceipt(id, lines, actorId)),
  decidePurchaseOrders: ({ ids, approve }, { actorId }) =>
    done(() => ids.forEach((id) => decidePurchaseOrder(id, actorId, approve))),
  decideMaterialApprovals: ({ ids, approve }, { actorId }) =>
    done(() => ids.forEach((id) => decideMaterialApproval(id, approve, actorId))),
  decideMaterialRequests: ({ ids, approve, comment }, { actorId }) =>
    done(() => ids.forEach((id) => decideMaterialRequest(id, approve, actorId, comment))),
  cancelMaterialRequest: ({ id, reason }, { actorId }) => cancelMaterialRequest(id, reason, actorId),
  proposeMaterialSubstitute: ({ id, lineId, model, reason }, { actorId }) =>
    linesView(proposeSubstitute(id, lineId, { model, reason }, actorId), actorId),
  decideMaterialSubstitute: ({ id, lineId, approve, comment }, { actorId }) =>
    linesView(decideSubstitute(id, lineId, approve, actorId, comment), actorId),
  listConsolidationLines: () => listConsolidationLines(),
  consolidateMaterialLines: ({ lines, note }, { actorId }) => consolidateMaterialLines(lines, actorId, note)
};

export const storeMock: MockImplementation<typeof storeContract> = {
  listInventory: () => inventoryView(),
  itemLabels: ({ ids, serials, copies }) =>
    itemLabels(
      (ids ?? '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
      Boolean(serials),
      copies
    ),
  lookupSerial: ({ serial }) => lookupSerial(serial),
  listMovements: () => stockMovements,
  listReceipts: () => goodsReceipts,
  listAllocations: () => allocations,
  listCostPostings: () => costPostings,
  listAllocatable: () =>
    purchaseOrders.filter((po) => allocatable(po).length > 0).map((po) => ({ ...po, toIssue: toIssue(po) })),
  listWarehouses: () => warehouses,
  listReturns: () => stockReturns,
  listAdjustments: () => stockAdjustments,
  listSupplierReturns: () => supplierReturns,
  listReservations: () => reservationRows(),
  listReservationMoves: () => reservationMoves,
  requestReservationMove: (input, { actorId }) => requestReservationMove(input, actorId),
  decideReservationMove: ({ id, approve, comment }, { actorId }) =>
    decideReservationMove(id, Boolean(approve), actorId, comment),
  pick: ({ id }, { actorId }) => pickRequest(id, actorId),

  receive: (input, { actorId }) => receiveStock({ ...input, by: actorId }),
  allocate: ({ poId, mrId, serials, qtys, lots }, { actorId }) =>
    mrId
      ? issueRequest(mrId, actorId, serials, qtys, lots)
      : allocateToProject(poId ?? '', actorId, serials, qtys, lots),
  stockOut: (input, { actorId }) => requestStockOut(input, actorId),
  createWarehouse: (input) => saveWarehouse(undefined, input),
  updateWarehouse: ({ id, ...input }) => saveWarehouse(id, input),
  returnToStock: ({ allocationId, model, qty, serials, lots }, { actorId }) =>
    returnToStock(allocationId, model, qty, actorId, serials, lots),
  decideStockReturn: ({ id, approve, comment }, { actorId }) => decideStockReturn(id, actorId, approve, comment),
  createItem: (input) => createInventoryItem(input),
  updateItem: ({ id, ...input }) => updateInventoryItem(id, input),
  createItemFromMaterial: ({ materialId, ...input }, { actorId }) => createItemFromMaterial(materialId, input, actorId),
  transfer: (input, { actorId }) => transferStock(input, actorId),
  listTransfers: () => stockTransfers,
  receiveTransfer: ({ id, ...input }, { actorId }) => receiveTransfer(id, input, actorId),
  listCounts: () => stockCounts.map(stockCountView),
  startCount: (input, { actorId }) => stockCountView(startStockCount(input, actorId)),
  recordCount: ({ id, lines }) => stockCountView(recordStockCount(id, lines)),
  submitCount: ({ id }, { actorId }) => submitStockCount(id, actorId),
  scrapRemnant: ({ id, remnantId, reason }, { actorId }) => scrapRemnant(id, remnantId, reason, actorId),
  requestAdjustment: (input, { actorId }) => requestStockAdjustment(input, actorId),
  decideAdjustment: ({ id, approve }, { actorId }) => decideStockAdjustment(id, approve, actorId),
  requestSupplierReturn: (input, { actorId }) =>
    requestSupplierReturn({ ...input, lines: (input.lines ?? []).map((l) => ({ ...l, qty: Number(l.qty) })) }, actorId),
  decideSupplierReturn: ({ id, approve, comment }, { actorId }) => decideSupplierReturn(id, approve, actorId, comment)
};
