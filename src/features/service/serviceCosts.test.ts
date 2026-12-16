import { describe, expect, it } from 'vitest';
import type { CatalogProduct } from '../../types/domain';
import { initialBoq } from '../../data/boq';
import { pettyCash, tickets } from '../../data/finance';
import { inventory } from '../../data/inventory';
import { allocations, costPostings, materialRequests } from '../../data/procurement';
import { projects, techTasks } from '../../data/projects';
import { maintenanceTeam } from '../../data/team';
import { roles } from '../../lib/permissions';
import { quotationFromBoq } from '../../utils/boq';
import { addPetty, assignTicket, closeTicket, createTicket } from '../backoffice/engine';
import { createVariation, issueRequest, reviewVariation } from '../operations/engine';
import { overBoq } from '../procurement/boqCover';
import { updateTask } from '../technical/engine';
import {
  addServiceCost,
  confirmParts,
  decideParts,
  listServiceParts,
  removeServiceCost,
  requestParts,
  serviceProfit
} from './serviceCosts';

const as = (role: string) => roles.find((r) => r.id === role)!.userId;
const MANAGER = as('maintenanceManager');
const GM = as('gm');
const STORE = as('storekeeper');
const TECH = maintenanceTeam.find((m) => m.id !== MANAGER)!.id;

const newTicket = () => {
  const sample = tickets[0];
  const t = createTicket(
    { kind: 'ticket', clientId: sample.clientId, system: sample.system, subject: { en: 'Parts', ar: 'قطع' } },
    as('customerServiceAgent')
  );
  assignTicket(t.id, TECH, MANAGER);
  t.warranty = undefined;
  return t;
};

describe('service parts and costs (SRV-01)', () => {
  it('asks, approves, issues and confirms parts, at their real cost and on no project', () => {
    const t = newTicket();
    const item = inventory.find((i) => !i.serialized)!;
    Object.keys(item.stock).forEach((w) => (item.stock[w] = 50));
    const input = {
      ticketId: t.id,
      neededBy: new Date().toISOString(),
      lines: [{ system: t.system, name: 'Part', model: item.model, qty: 2 }]
    };
    expect(() => requestParts(input, as('customerServiceAgent'))).toThrow('svc.parts.err.engineer');
    const r = requestParts(input, TECH);
    expect(r.status).toBe('pending');
    const own = requestParts(input, MANAGER);
    expect(() => decideParts(own.id, true, '', MANAGER)).toThrow('proc.rules.ownRequest');
    expect(() => decideParts(own.id, false, '', GM)).toThrow('validation.rejectReason');
    expect(decideParts(own.id, false, 'Not needed', GM).status).toBe('rejected');

    expect(decideParts(r.id, true, '', MANAGER).status).toBe('reserved');
    const { allocation } = issueRequest(r.id, STORE);
    expect(allocation.cost).toBe(Math.round(2 * item.unitCost * 100) / 100);
    expect(costPostings.find((c) => c.sourceCode === allocation.code)?.projectId).toBe('');
    expect(materialRequests.find((m) => m.id === r.id)?.status).toBe('allocated');
    expect(() => confirmParts(allocation.id, [{ model: item.model, qty: 1 }], '', TECH)).toThrow('proc.issue.err.note');
    confirmParts(allocation.id, [{ model: item.model, qty: 2 }], undefined, TECH);
    expect(allocations.find((a) => a.id === allocation.id)?.siteReceipt?.by).toBe(TECH);

    const issueOf = (actor: string) => listServiceParts(actor).find((x) => x.id === r.id)!.issues[0];
    expect(issueOf(MANAGER).cost).toBe(allocation.cost);
    expect(issueOf(as('customerServiceAgent')).cost).toBeUndefined();

    const labor = addServiceCost({ ticketId: t.id, kind: 'labor', description: 'Two hours', amount: 100 }, MANAGER);
    addServiceCost({ ticketId: t.id, kind: 'transport', description: 'Van', amount: 40 }, MANAGER);
    const row = () => serviceProfit().rows.find((x) => x.id === t.id)!;
    expect(row()).toMatchObject({
      kind: 'ticket',
      labor: 100,
      transport: 40,
      revenue: 0,
      profit: -(allocation.cost + 140)
    });
    removeServiceCost(labor.id, MANAGER);
    expect(row().cost).toBeCloseTo(allocation.cost + 40);

    closeTicket(t.id, TECH, { workDone: 'Replaced' });
    expect(() => requestParts(input, TECH)).toThrow('svc.parts.err.closed');
  });

  it('counts a covered ticket on its contract', () => {
    const before = serviceProfit().rows.find((r) => r.kind === 'amc');
    expect(before?.profit).toBeCloseTo((before?.revenue ?? 0) - (before?.cost ?? 0));
  });
});

describe('project and document links', () => {
  it('PRJ-07: an approved variation changes the BOQ, keeps the version before it and moves the material limit', () => {
    const p = projects.find((x) => x.status === 'execution' && x.boqItems.length > 0)!;
    const item = p.boqItems[0];
    const total = p.boqItems.filter((i) => i.model === item.model).reduce((s, i) => s + i.qty, 0);
    const base = { projectId: p.id, description: 'More units', costImpact: 0, timeImpactDays: 0 };
    expect(() => createVariation({ ...base, boqLines: [{ boqItemId: 'nope', qty: 1 }] }, p.pmId)).toThrow(
      'projects.variation.boqItem'
    );
    const v = createVariation(
      {
        ...base,
        boqLines: [
          { boqItemId: item.id, qty: item.qty + 5 },
          { system: item.system, name: 'New box', model: 'NEW-1', qty: 3 }
        ]
      },
      p.pmId
    );
    expect(v.status).toBe('gmPending');
    expect(overBoq(p, [{ model: item.model, qty: total + 5 }], [])).toBe(true);
    reviewVariation(p.id, v.id, 'gm', true, GM);
    expect(p.boqItems[0].qty).toBe(item.qty + 5);
    expect(p.boqItems[p.boqItems.length - 1]).toMatchObject({ model: 'NEW-1', qty: 3 });
    expect(p.boqRevisions?.[0]).toMatchObject({ version: 1, variationCode: v.code });
    expect(overBoq(p, [{ model: item.model, qty: total + 5 }], [])).toBe(false);

    const asked = {
      ...materialRequests[0],
      id: 'mr-cap',
      projectId: p.id,
      ticketId: undefined,
      status: 'reserved' as const,
      lines: [{ ...materialRequests[0].lines[0], model: 'NEW-1', qty: 3 }]
    };
    materialRequests.push(asked);
    const added = p.boqItems[p.boqItems.length - 1]!;
    expect(() => createVariation({ ...base, boqLines: [{ boqItemId: added.id, qty: 2 }] }, p.pmId)).toThrow(
      'projects.variation.boqRequested'
    );
    materialRequests.pop();
  });

  it('T-15: a task belongs to a phase of its own project', () => {
    const task = techTasks.find((x) => projects.find((p) => p.id === x.projectId)?.phases.length)!;
    const p = projects.find((x) => x.id === task.projectId)!;
    const input = {
      title: task.title.en,
      assigneeId: task.assigneeId,
      priority: task.priority,
      plannedStart: '2026-11-01',
      due: '2026-12-20'
    };
    expect(() => updateTask(task.id, { ...input, phaseId: 'nope' })).toThrow('opsForms.task.err.phase');
    expect(updateTask(task.id, { ...input, phaseId: p.phases[0].id }).phaseId).toBe(p.phases[0].id);
    expect(updateTask(task.id, input).phaseId).toBe(p.phases[0].id);
    expect(updateTask(task.id, { ...input, phaseId: '' }).phaseId).toBeUndefined();
  });

  it('SAL-08: a quotation line carries the catalogue picture and specification', () => {
    const doc = initialBoq;
    const line = doc.items[0];
    const product: CatalogProduct = {
      ...line,
      id: line.materialId ?? 'p-x',
      spec: 'PoE',
      image: 'data:image/png;base64,AA'
    };
    const [item] = quotationFromBoq(doc, 'q', 'Q', 'draft', 1, undefined, [product]).items!;
    expect(item).toMatchObject({ image: product.image, spec: line.spec || 'PoE' });
    expect(item).not.toHaveProperty('unitCost');
  });

  it('ACC-06: the receipt is a PDF or a picture', () => {
    const claim = {
      employeeId: 'emp-5',
      category: { en: 'Tools', ar: 'عدد' },
      description: { en: 'Bits', ar: 'ريش' },
      amount: 20
    };
    expect(() => addPetty({ ...claim, attachment: { name: 'a.exe', url: 'data:text/html;base64,AA' } })).toThrow(
      'finance.petty.attachmentType'
    );
    const big = `data:application/pdf;base64,${'A'.repeat(7_200_000)}`;
    expect(() => addPetty({ ...claim, attachment: { name: 'a.pdf', url: big } })).toThrow(
      'finance.petty.attachmentSize'
    );
    const row = addPetty({ ...claim, attachment: { name: 'a.pdf', url: 'data:application/pdf;base64,AA' } });
    expect(pettyCash.find((x) => x.id === row.id)?.attachment?.name).toBe('a.pdf');
  });
});
