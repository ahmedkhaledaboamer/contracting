import { describe, expect, it } from 'vitest';
import {
  createMaterialRequest,
  cancelMaterialRequest,
  confirmMaterialIssue,
  decideMaterialRequest,
  decidePurchaseOrder,
  issueRequest,
  receiveStock,
  reservedQty,
  decidePurchaseRequest,
  decideStockReturn,
  registerProject,
  returnToStock,
  submitPurchaseRequest,
  warehouseFor
} from './operations/engine';
import {
  assignTicket,
  closeTicket,
  confirmTicketClosure,
  createTicket,
  createTicketFromCall,
  projectDevices,
  rateTicket
} from './backoffice/engine';
import { warrantyStatusOf } from './service/warranty';
import { decideMaterialApproval } from './operations/engine';
import { decideStockAdjustment, requestStockOut } from './store/engine';
import { procurementDecisionBlocker } from './procurement/approval';
import { seedCaseStudy } from '../mocks/caseStudy';
import { inventory } from '../data/inventory';
import { projects } from '../data/projects';
import { projectHandoffs } from '../data/chain';
import { purchaseOrders, purchaseRequests, stockSerials } from '../data/procurement';
import { tickets } from '../data/finance';
import { maintenanceTeam } from '../data/team';
import type { InventoryItem, Project } from '../types/operations';

const PROCUREMENT_OFFICER = 'emp-14';
const PROCUREMENT_MANAGER = 'emp-46';
const TECHNICAL_MANAGER = 'emp-11';
const STOREKEEPER = 'emp-43';
const GM = 'emp-2';
const MAINTENANCE_ENGINEER = 'emp-16';
const MAINTENANCE_MANAGER = 'emp-47';
const CUSTOMER_SERVICE = 'emp-48';

let serial = 0;
/** A stock item only these tests use, holding `qty` units in the project's main store. */
function stockItem(project: Project, qty: number): InventoryItem {
  serial += 1;
  const model = `RULES-${serial}-${Date.now()}`;
  const item: InventoryItem = {
    id: `inv-${model}`,
    sku: model,
    system: project.systems[0],
    name: { en: 'Rules fitting', ar: 'قطعة اختبار' },
    brand: 'Test',
    model,
    unitCost: 100,
    minStock: 0,
    stock: { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
    serialized: false,
    serials: [],
    lastMovement: new Date().toISOString()
  };
  item.stock[warehouseFor(project)] = qty;
  inventory.push(item);
  return item;
}

function requestEight(project: Project, item: InventoryItem, requestedBy = 'emp-19') {
  return createMaterialRequest({
    projectId: project.id,
    requestedBy,
    neededBy: new Date().toISOString(),
    note: 'Not in the BOQ: a test item',
    lines: [
      {
        id: `ml-${item.model}`,
        system: item.system,
        name: item.name,
        brand: 'Test',
        model: item.model,
        qty: 8,
        unitCost: 100
      }
    ]
  });
}

/** Requested, approved by Technical, and what the store holds issued. */
function approveEight(project: Project, item: InventoryItem) {
  const { mr } = requestEight(project, item);
  decideMaterialRequest(mr.id, true, TECHNICAL_MANAGER);
  const pr = purchaseRequests.find((r) => r.mrId === mr.id);
  return { mr, pr };
}

const liveProject = () => projects.find((p) => p.status === 'execution')!;

describe('stock: issue what is in stock, buy only the shortage', () => {
  it('reserves the 5 in stock on approval, buys the 3 short, and stock drops only at the issue', () => {
    const project = liveProject();
    const item = stockItem(project, 5);
    const warehouse = warehouseFor(project);
    const { mr } = requestEight(project, item);
    // Nothing moves before approval; more than the BOQ is not the Project Manager's to approve, nor anyone's own.
    expect(mr).toMatchObject({ status: 'pending', overBoq: true });
    expect(item.stock[warehouse]).toBe(5);
    expect(() => decideMaterialRequest(mr.id, true, project.pmId)).toThrow();
    expect(() => decideMaterialRequest(mr.id, true, 'emp-19')).toThrow('common.forbiddenAction');
    expect(() => decideMaterialRequest(mr.id, false, TECHNICAL_MANAGER)).toThrow('validation.rejectReason');
    decideMaterialRequest(mr.id, true, TECHNICAL_MANAGER);
    const pr = purchaseRequests.find((r) => r.mrId === mr.id);
    expect(mr.status).toBe('inProcurement');
    expect(mr.lines[0]).toMatchObject({ qty: 8, inStock: 5 });
    expect(pr?.value).toBe(3 * 100);
    expect(item.stock[warehouse]).toBe(5);
    expect(reservedQty(item.id, warehouse)).toBe(5);
    // Reserved stock is nobody else's.
    expect(() =>
      requestStockOut({ itemId: item.id, warehouseId: warehouse, qty: 1, reason: 'Sample' }, STOREKEEPER)
    ).toThrow('proc.stock.notEnough');
    const { allocation } = issueRequest(mr.id, STOREKEEPER);
    expect(allocation.lines[0]).toMatchObject({ model: item.model, qty: 5 });
    expect(item.stock[warehouse]).toBe(0);
    expect(() => confirmMaterialIssue(allocation.id, [], undefined, STOREKEEPER)).toThrow(
      'proc.directSite.siteTeamOnly'
    );
    expect(() =>
      confirmMaterialIssue(allocation.id, [{ model: item.model, qty: 4 }], undefined, project.engineerId)
    ).toThrow('proc.issue.err.note');
    expect(
      confirmMaterialIssue(allocation.id, [{ model: item.model, qty: 4 }], 'One broken', project.engineerId).siteReceipt
        ?.lines
    ).toEqual([{ model: item.model, qty: 4 }]);
    // The requester's own price is ignored: the store's unit cost is what the project is charged.
    const cheap = createMaterialRequest({
      projectId: project.id,
      requestedBy: 'emp-19',
      neededBy: new Date().toISOString(),
      note: 'Not in the BOQ',
      lines: [{ ...mr.lines[0], id: 'ml-cheap', qty: 2, unitCost: 1 }]
    });
    expect(cheap.mr.lines[0].unitCost).toBe(100);
    expect(() =>
      createMaterialRequest({
        projectId: project.id,
        requestedBy: 'emp-19',
        neededBy: new Date().toISOString(),
        lines: [{ ...mr.lines[0], id: 'ml-over', qty: 2 }]
      })
    ).toThrow('proc.mr.err.overBoq');
  });

  it('frees the reserved stock when the request is cancelled', () => {
    const project = liveProject();
    const item = stockItem(project, 5);
    const { mr, pr } = approveEight(project, item);
    cancelMaterialRequest(mr.id, 'Design changed', TECHNICAL_MANAGER);
    expect(mr.status).toBe('cancelled');
    expect(pr?.status).toBe('rejected');
    expect(reservedQty(item.id, warehouseFor(project))).toBe(0);
  });

  it('keeps received goods in quarantine until Technical approves, with the serial numbers of tracked items', () => {
    const project = liveProject();
    const item = stockItem(project, 0);
    item.serialized = true;
    const { mr } = approveEight(project, item);
    const warehouse = warehouseFor(project);
    const po = {
      ...structuredClone(purchaseOrders[0]),
      id: `po-${item.model}`,
      code: `PO-${item.model}`,
      mrId: mr.id,
      projectId: project.id,
      status: 'approved' as const,
      delivery: 'ordered' as const,
      materialApproval: 'pending' as const,
      directToSite: false,
      requestedBy: PROCUREMENT_OFFICER,
      decidedBy: GM,
      total: 210,
      lines: [{ ...mr.lines[0], qty: 2, unitPrice: 105, received: 0 }]
    };
    purchaseOrders.push(po);
    const receive = (serials?: string[]) =>
      receiveStock({
        poId: po.id,
        warehouseId: warehouse,
        by: STOREKEEPER,
        lines: [{ lineId: po.lines[0].id, qty: 2, serials }]
      });
    expect(() => receive(['A1'])).toThrow('proc.serial.count');
    receive([`${item.model}-1`, `${item.model}-2`]);
    expect(item.stock[warehouse]).toBe(0);
    expect(item.quarantine?.[warehouse]).toBe(2);
    decideMaterialApproval(po.id, true, TECHNICAL_MANAGER);
    expect(item.stock[warehouse]).toBe(2);
    expect(item.quarantine?.[warehouse]).toBe(0);
    expect(reservedQty(item.id, warehouse, po.id)).toBe(2);
    expect(() => decideMaterialApproval(po.id, false, TECHNICAL_MANAGER)).toThrow('proc.rules.alreadyDecided');
    expect(stockSerials.filter((s) => s.itemId === item.id && s.status === 'inStock')).toHaveLength(2);
  });

  it('keeps the case study at 8 required, 5 from stock and 3 on the purchase order', () => {
    const cs = seedCaseStudy();
    expect(cs.materialRequest.lines[0]).toMatchObject({ qty: 8, inStock: 5 });
    expect(cs.purchaseOrder.lines[0].qty).toBe(3);
  });

  it('refuses to issue more than the store holds instead of clamping', () => {
    const project = liveProject();
    const item = stockItem(project, 4);
    const warehouse = warehouseFor(project);
    const out = (qty: number) =>
      requestStockOut({ itemId: item.id, warehouseId: warehouse, qty, reason: 'Damaged in store' }, STOREKEEPER);
    expect(() => out(5)).toThrow('proc.stock.notEnough');
    expect(() => out(0)).toThrow('proc.stock.invalidQty');
    const request = out(4);
    // It waits for approval like a count.
    expect(item.stock[warehouse]).toBe(4);
    decideStockAdjustment(request.id, true, PROCUREMENT_MANAGER);
    expect(item.stock[warehouse]).toBe(0);
  });

  it('moves returned stock only after the Procurement Manager approves, never above what was issued', () => {
    const project = liveProject();
    const item = stockItem(project, 5);
    const warehouse = warehouseFor(project);
    const { mr } = approveEight(project, item);
    const issued = issueRequest(mr.id, STOREKEEPER).allocation;
    expect(() => returnToStock(issued.id, item.model, 6, PROCUREMENT_OFFICER)).toThrow(
      'proc.stock.returnExceedsIssued'
    );
    const request = returnToStock(issued.id, item.model, 2, PROCUREMENT_OFFICER);
    expect(request.status).toBe('pending');
    expect(item.stock[warehouse]).toBe(0);
    // Pending returns count against what is left to return.
    expect(() => returnToStock(issued.id, item.model, 4, PROCUREMENT_OFFICER)).toThrow(
      'proc.stock.returnExceedsIssued'
    );
    expect(() => decideStockReturn(request.id, PROCUREMENT_OFFICER, true)).toThrow('proc.rules.approverOnly');
    expect(decideStockReturn(request.id, PROCUREMENT_MANAGER, true).status).toBe('approved');
    expect(item.stock[warehouse]).toBe(2);
    expect(issued.lines[0].qty).toBe(3);

    const rejected = returnToStock(issued.id, item.model, 3, PROCUREMENT_OFFICER);
    decideStockReturn(rejected.id, PROCUREMENT_MANAGER, false);
    expect(item.stock[warehouse]).toBe(2);
  });
});

describe('procurement segregation of duties', () => {
  it('refuses approval of your own request and by roles without approval rights', () => {
    const project = liveProject();
    const item = stockItem(project, 0);
    const { mr } = requestEight(project, item, PROCUREMENT_MANAGER);
    decideMaterialRequest(mr.id, true, TECHNICAL_MANAGER);
    const pr = purchaseRequests.find((r) => r.mrId === mr.id);
    expect(() => decidePurchaseRequest(pr!.id, PROCUREMENT_MANAGER, true)).toThrow('proc.rules.ownRequest');
    expect(() => decidePurchaseRequest(pr!.id, PROCUREMENT_OFFICER, true)).toThrow('proc.rules.approverOnly');
    expect(pr!.status).toBe('pending');
    expect(decidePurchaseRequest(pr!.id, GM, true).status).toBe('approved');
    expect(procurementDecisionBlocker('procurementOfficer', PROCUREMENT_OFFICER)).toBe('proc.rules.approverOnly');
    expect(procurementDecisionBlocker('procurementManager', PROCUREMENT_MANAGER, 'emp-19')).toBeUndefined();
  });

  it('refuses a PO decision by whoever awarded it', () => {
    const po = purchaseOrders.find((o) => o.status === 'pendingApproval');
    if (!po) return;
    const before = po.requestedBy;
    po.requestedBy = PROCUREMENT_MANAGER;
    expect(() => decidePurchaseOrder(po.id, PROCUREMENT_MANAGER, true)).toThrow('proc.rules.ownRequest');
    expect(po.status).toBe('pendingApproval');
    po.requestedBy = before;
  });

  it('sends a minimum-stock draft for approval; the submitter cannot approve it', () => {
    const draft = purchaseRequests.find((r) => r.status === 'draft');
    if (!draft) throw new Error('expected a minimum-stock draft');
    submitPurchaseRequest(draft.id, PROCUREMENT_MANAGER);
    expect(draft.status).toBe('pending');
    expect(() => submitPurchaseRequest(draft.id, PROCUREMENT_MANAGER)).toThrow('proc.rules.notDraft');
    expect(() => decidePurchaseRequest(draft.id, PROCUREMENT_MANAGER, true)).toThrow('proc.rules.ownRequest');
  });
});

describe('project registration and completion', () => {
  it('refuses to register a project when the hand-off has no contract', () => {
    const handoff = {
      ...structuredClone(projectHandoffs[0]),
      id: `ho-nocontract-${Date.now()}`,
      contractCode: 'CTR-NONE'
    };
    projectHandoffs.push(handoff);
    expect(() =>
      registerProject({
        handoffId: handoff.id,
        title: handoff.title,
        pmId: 'emp-12',
        engineerId: 'emp-19',
        supervisorId: 'emp-17',
        technicianIds: ['emp-24'],
        consultantId: handoff.consultantId,
        contractorId: handoff.contractorId,
        startDate: new Date().toISOString(),
        endDate: new Date().toISOString()
      })
    ).toThrow('projects.blocked.noContract');
    projectHandoffs.pop();
  });
});

describe('tickets: technician resolves, Customer Service closes', () => {
  const project = projects.find((p) => p.status === 'completed' && projectDevices(p.id).length > 0)!;
  const device = projectDevices(project.id)[0];

  const openTicket = () =>
    createTicket(
      {
        kind: 'ticket',
        clientId: project.clientId,
        system: project.systems[0],
        subject: { en: 'Rules ticket', ar: 'تذكرة اختبار' },
        priority: 'critical',
        serial: device.serial
      },
      CUSTOMER_SERVICE
    );

  it('links the device and its warranty; priority stays default for anyone but the manager', () => {
    const ticket = openTicket();
    expect(ticket.projectId).toBe(project.id);
    expect(ticket.serial).toBe(device.serial);
    expect(ticket.priority).toBe('medium');
    expect(['inWarranty', 'expired', 'amc']).toContain(ticket.warranty);
    expect(() =>
      createTicket(
        { kind: 'ticket', clientId: 'someone-else', system: 'hvac', subject: ticket.subject, serial: device.serial },
        CUSTOMER_SERVICE
      )
    ).toThrow('svc.rules.deviceClient');
  });

  it('lets only the Maintenance Manager assign and set priority', () => {
    const ticket = openTicket();
    const tech = maintenanceTeam[0].id;
    expect(() => assignTicket(ticket.id, tech, MAINTENANCE_ENGINEER, 'high')).toThrow('svc.rules.managerOnly');
    expect(() => assignTicket(ticket.id, tech, CUSTOMER_SERVICE)).toThrow('svc.rules.managerOnly');
    const assigned = assignTicket(ticket.id, tech, MAINTENANCE_MANAGER, 'high');
    expect(assigned).toMatchObject({ status: 'assigned', techId: tech, priority: 'high' });
  });

  it('never lets the technician close: Customer Service confirms with the customer', () => {
    const ticket = openTicket();
    assignTicket(ticket.id, maintenanceTeam[0].id, MAINTENANCE_MANAGER);
    ticket.warranty = 'inWarranty';
    expect(closeTicket(ticket.id, MAINTENANCE_ENGINEER, { workDone: 'Fixed' }).status).toBe('resolved');
    expect(() => confirmTicketClosure(ticket.id, MAINTENANCE_ENGINEER, 'ok')).toThrow('svc.rules.customerServiceOnly');
    expect(() => rateTicket(ticket.id, 5)).toThrow('svc.rules.rateAfterClosure');
    expect(() => confirmTicketClosure(ticket.id, CUSTOMER_SERVICE, '  ')).toThrow('svc.rules.noteRequired');
    const closed = confirmTicketClosure(ticket.id, CUSTOMER_SERVICE, 'Customer confirmed it works.');
    expect(closed.status).toBe('closed');
    expect(closed.closure).toMatchObject({
      confirmedBy: CUSTOMER_SERVICE,
      customerNote: 'Customer confirmed it works.'
    });
    expect(rateTicket(ticket.id, 5).csat).toBe(5);
  });

  it('creates a real ticket from an approved call review, once per call', () => {
    const callId = `CALL-T-${Date.now()}`;
    const input = {
      callId,
      clientId: project.clientId,
      projectId: project.id,
      system: project.systems[0],
      subject: { en: 'Water leak in the ceiling', ar: 'تسريب مياه في السقف' }
    };
    const ticket = createTicketFromCall(input, CUSTOMER_SERVICE);
    expect(tickets.find((x) => x.callId === callId)).toBe(ticket);
    expect(ticket.status).toBe('open');
    expect(createTicketFromCall(input, CUSTOMER_SERVICE).id).toBe(ticket.id);
  });

  it('reports AMC cover before the device warranty', () => {
    const at = '2026-06-01T00:00:00.000Z';
    const amc = {
      projectId: 'p1',
      clientId: 'c1',
      coverage: ['hvac' as const],
      terms: [{ startDate: '2026-01-01', endDate: '2026-12-31' }]
    };
    expect(warrantyStatusOf({ projectId: 'p1', system: 'hvac', amcs: [amc], at })).toBe('amc');
    expect(warrantyStatusOf({ projectId: 'p1', device: { warrantyEnd: '2026-12-01' }, amcs: [], at })).toBe(
      'inWarranty'
    );
    expect(warrantyStatusOf({ projectId: 'p1', device: { warrantyEnd: '2026-01-01' }, amcs: [], at })).toBe('expired');
    expect(warrantyStatusOf({ amcs: [], at })).toBeUndefined();
  });
});
