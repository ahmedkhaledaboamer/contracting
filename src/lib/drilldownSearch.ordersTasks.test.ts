import { describe, expect, it } from 'vitest';
import {
  isLatePurchaseOrder,
  isTaskDelayed,
  isTaskOverdue,
  matchesPurchaseOrderSearch,
  matchesTaskSearch,
  parseLaborSearch,
  parsePurchaseOrdersSearch,
  parseTasksSearch
} from './drilldownSearch';

const NOW = '2026-11-17T09:00:00.000Z';
const nowMs = new Date(NOW).getTime();

const po = (over: Partial<Parameters<typeof matchesPurchaseOrderSearch>[0]> = {}) => ({
  id: 'po-1',
  code: 'PO-018',
  status: 'approved',
  delivery: 'ordered',
  supplierId: 'sup-1',
  projectId: 'prj-1',
  eta: '2026-11-10T00:00:00.000Z',
  ...over
});

const task = (over: Partial<Parameters<typeof matchesTaskSearch>[0]> = {}) => ({
  id: 't-1',
  code: 'TASK-001',
  status: 'inProgress',
  projectId: 'prj-1',
  assigneeId: 'emp-24',
  due: '2026-11-10T00:00:00.000Z',
  ...over
});

describe('purchase order drill-down params', () => {
  it('parses status, supplier, project, late and the order, dropping unknown values', () => {
    expect(
      parsePurchaseOrdersSearch({ status: 'pendingApproval', supplier: 'sup-1', project: 'prj-1', late: 'true', x: 1 })
    ).toEqual({ status: 'pendingApproval', supplier: 'sup-1', project: 'prj-1', late: true });
    expect(parsePurchaseOrdersSearch({ late: true, po: 'PO-018' })).toEqual({ late: true, po: 'PO-018' });
    expect(parsePurchaseOrdersSearch({ status: 'lost', late: 'no', supplier: ' ' })).toEqual({});
  });

  it('matches approval status, delivery status, open, late and the order code', () => {
    expect(matchesPurchaseOrderSearch(po(), { status: 'approved' }, NOW)).toBe(true);
    expect(matchesPurchaseOrderSearch(po(), { status: 'pendingApproval' }, NOW)).toBe(false);
    expect(matchesPurchaseOrderSearch(po({ delivery: 'partial' }), { status: 'partial' }, NOW)).toBe(true);
    expect(matchesPurchaseOrderSearch(po({ delivery: 'delivered' }), { status: 'open' }, NOW)).toBe(false);
    expect(matchesPurchaseOrderSearch(po(), { supplier: 'sup-2' }, NOW)).toBe(false);
    expect(matchesPurchaseOrderSearch(po(), { project: 'prj-1', late: true }, NOW)).toBe(true);
    expect(matchesPurchaseOrderSearch(po({ eta: '2026-11-20' }), { late: true }, NOW)).toBe(false);
    expect(matchesPurchaseOrderSearch(po(), { po: 'PO-018' }, NOW)).toBe(true);
    expect(matchesPurchaseOrderSearch(po(), { po: 'PO-019' }, NOW)).toBe(false);
    expect(isLatePurchaseOrder(po({ status: 'rejected' }), NOW)).toBe(false);
    expect(isLatePurchaseOrder(po({ delivery: 'delivered' }), NOW)).toBe(false);
  });
});

describe('task drill-down params', () => {
  it('parses status, project, assignee, overdue, delayed and the task', () => {
    expect(
      parseTasksSearch({ status: 'review', project: 'prj-1', assignee: 'emp-24', overdue: 'true', delayed: '1' })
    ).toEqual({ status: 'review', project: 'prj-1', assignee: 'emp-24', overdue: true, delayed: true });
    expect(parseTasksSearch({ status: 'delayed' })).toEqual({ delayed: true });
    expect(parseTasksSearch({ status: 'overdue', task: 'TASK-001' })).toEqual({ overdue: true, task: 'TASK-001' });
    expect(parseTasksSearch({ status: 'nope', overdue: 'maybe' })).toEqual({});
  });

  it('matches open, overdue and delayed tasks the way the board and delay report count them', () => {
    expect(matchesTaskSearch(task(), { status: 'open', overdue: true }, nowMs)).toBe(true);
    expect(matchesTaskSearch(task({ status: 'done' }), { status: 'open' }, nowMs)).toBe(false);
    expect(matchesTaskSearch(task(), { assignee: 'emp-25' }, nowMs)).toBe(false);
    expect(matchesTaskSearch(task(), { task: 'TASK-001', project: 'prj-1' }, nowMs)).toBe(true);
    expect(isTaskOverdue(task({ due: '2026-11-17T00:00:00.000Z' }), nowMs)).toBe(false);
    expect(isTaskDelayed(task({ status: 'done', actualFinish: '2026-11-12T00:00:00.000Z' }), nowMs)).toBe(true);
    expect(isTaskDelayed(task({ status: 'done', actualFinish: '2026-11-09T00:00:00.000Z' }), nowMs)).toBe(false);
    expect(matchesTaskSearch(task({ plannedFinish: '2026-11-30T00:00:00.000Z' }), { delayed: true }, nowMs)).toBe(
      false
    );
  });

  it('parses the labour page filters', () => {
    expect(parseLaborSearch({ project: 'prj-1', status: 'submitted' })).toEqual({
      project: 'prj-1',
      status: 'submitted'
    });
    expect(parseLaborSearch({ status: 'approved' })).toEqual({});
  });
});
