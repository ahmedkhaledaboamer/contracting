import { describe, expect, it } from 'vitest';
import type { MaterialRequest, PurchaseOrder, PurchaseRequest } from '../../types/operations';
import { materialShortages, type ShortageTask } from './shortage';

const NOW = new Date('2026-11-16T09:00:00Z').getTime();

// Case study: PRJ-2026-001 needs 8 water heaters, the store has 5, so 3 are bought on a PO.
const mr: MaterialRequest = {
  id: 'mr-1',
  code: 'MR-001',
  projectId: 'prj-1',
  requestedBy: 'emp-19',
  neededBy: '2026-11-25T00:00:00Z',
  createdAt: '2026-11-10T00:00:00Z',
  status: 'inProcurement',
  currency: 'AED',
  lines: [
    {
      id: 'l-1',
      system: 'plumbing',
      name: { en: 'Electric water heater 50 L', ar: 'سخان مياه كهربائي 50 لتر' },
      brand: 'Ferroli',
      model: 'WH-50',
      qty: 8,
      unitCost: 900,
      inStock: 5
    },
    {
      id: 'l-2',
      system: 'plumbing',
      name: { en: 'Booster pump', ar: 'مضخة تعزيز الضغط' },
      brand: 'Grundfos',
      model: 'BP-1',
      qty: 1,
      unitCost: 3000,
      inStock: 1
    }
  ]
};
const pr: PurchaseRequest = {
  id: 'pr-1',
  code: 'PR-001',
  mrId: 'mr-1',
  projectId: 'prj-1',
  status: 'ordered',
  createdAt: '2026-11-10T00:00:00Z',
  currency: 'AED',
  value: 2700
};
const po = (eta: string, received = 0): PurchaseOrder => ({
  id: 'po-1',
  code: 'PO-801',
  rfqId: 'rfq-1',
  prId: 'pr-1',
  mrId: 'mr-1',
  projectId: 'prj-1',
  supplierId: 'sup-1',
  status: 'approved',
  delivery: received ? 'partial' : 'ordered',
  materialApproval: 'approved',
  lines: [{ ...mr.lines[0], qty: 3, unitPrice: 880, received }],
  currency: 'AED',
  total: 2640,
  paymentTerms: { en: 'Net 30', ar: '30 يومًا' },
  createdAt: '2026-11-11T00:00:00Z',
  eta
});
const task = (over: Partial<ShortageTask>): ShortageTask => ({
  id: 'tk-1',
  code: 'TASK-001',
  title: { en: 'Install water heaters', ar: 'تركيب سخانات المياه' },
  projectId: 'prj-1',
  system: 'plumbing',
  status: 'todo',
  due: '2026-11-22T00:00:00Z',
  ...over
});
const projects = [{ id: 'prj-1', endDate: '2026-12-31T00:00:00Z', status: 'execution' }];
const run = (orders: PurchaseOrder[], tasks: ShortageTask[], list = projects) =>
  materialShortages({
    requests: [mr],
    purchaseRequests: [pr],
    purchaseOrders: orders,
    tasks,
    projects: list,
    nowMs: NOW
  });

describe('material shortage report', () => {
  it('shows required, issued from stock and the shortage bought on the PO (8 / 5 / 3)', () => {
    const rows = run([po('2026-11-20T00:00:00Z')], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      required: 8,
      fromStock: 5,
      shortage: 3,
      prCode: 'PR-001',
      poCode: 'PO-801',
      supplierId: 'sup-1',
      status: 'ordered',
      late: false,
      delayedTasks: [],
      delaysProject: false
    });
  });

  it('flags the task and project the PO date delays', () => {
    const rows = run(
      [po('2026-12-01T00:00:00Z')],
      [task({ plannedFinish: '2026-11-24T00:00:00Z' })],
      [{ id: 'prj-1', endDate: '2026-11-30T00:00:00Z', status: 'execution' }]
    );
    expect(rows[0].late).toBe(true);
    expect(rows[0].plannedDate).toBe('2026-11-24T00:00:00Z');
    expect(rows[0].delayedTasks).toEqual([
      expect.objectContaining({ code: 'TASK-001', finish: '2026-11-24T00:00:00Z', lateDays: 7 })
    ]);
    expect(rows[0].delaysProject).toBe(true);
  });

  it('uses the due date when there is no planned finish, and prefers tasks linked to the request', () => {
    const linked = task({
      id: 'tk-2',
      code: 'TASK-002',
      system: 'electrical',
      materialRequestId: 'mr-1',
      due: '2026-11-21T00:00:00Z'
    });
    const unrelated = task({ id: 'tk-3', code: 'TASK-003', due: '2026-11-18T00:00:00Z' });
    const rows = run([po('2026-11-23T00:00:00Z')], [linked, unrelated]);
    expect(rows[0].delayedTasks.map((t) => t.code)).toEqual(['TASK-002']);
  });

  it('marks delivered and partial orders, and requests without a PO', () => {
    expect(run([po('2026-12-01T00:00:00Z', 3)], [task({})])[0]).toMatchObject({
      status: 'delivered',
      delayedTasks: []
    });
    expect(run([po('2026-12-01T00:00:00Z', 1)], [])[0]).toMatchObject({ status: 'partial', received: 1 });
    const noPo = materialShortages({
      requests: [mr],
      purchaseRequests: [{ ...pr, status: 'pending' }],
      purchaseOrders: [],
      tasks: [],
      projects,
      nowMs: NOW
    });
    expect(noPo[0]).toMatchObject({ status: 'requested', eta: undefined, late: false });
  });
});
