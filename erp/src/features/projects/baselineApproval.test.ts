import { describe, expect, it } from 'vitest';
import type { Project } from '../../types/operations';
import { projects } from '../../data/projects';
import { materialRequests } from '../../data/procurement';
import {
  createMaterialRequest,
  requestEarlyProcurement,
  reviewBaseline,
  reviewEarlyProcurement,
  setProjectStatus,
  submitBaseline
} from '../operations/engine';
import { scopeRows } from '../../mocks/rowScope';
import { mayCall } from '../../lib/accessPolicy';
import { scheduleOpen } from './baselineStatus';
import { updateProjectDetails } from './engine';

const PM = 'emp-12';
const TECH = 'emp-11';

/** A seeded project put back to planning with its team approved and no baseline submitted. */
function planned(): Project {
  const p = projects.find(
    (x) => x.status === 'execution' && x.pmId === PM && x.boqItems.length > 0 && !x.earlyProcurement
  )!;
  Object.assign(p, { status: 'planning', baselineApproval: undefined, scheduleBaseline: undefined, hold: undefined });
  p.teamAssignment = undefined;
  return p;
}

const ask = (p: Project, qty: number, model = p.boqItems[0].model) =>
  createMaterialRequest({
    projectId: p.id,
    requestedBy: p.engineerId,
    neededBy: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    note: 'Needed before the baseline',
    lines: [{ ...p.boqItems[0], id: `t-${Math.random()}`, model, qty }]
  });

describe('PRJ-02 baseline approval', () => {
  it('is submitted by the planner, approved by the Technical Manager, then frozen and work released', () => {
    const p = planned();
    expect(() => setProjectStatus(p.id, 'execution', PM)).toThrow('projects.blocked.baselinePending');
    expect(() => submitBaseline(p.id, TECH)).toThrow('projects.baseline.onlyPlanner');
    expect(() => reviewBaseline(p.id, true, TECH)).toThrow('projects.baseline.notSubmitted');

    submitBaseline(p.id, PM, 'Ready');
    expect(p.baselineApproval?.status).toBe('submitted');
    expect(scheduleOpen(p)).toBe(false);
    expect(() =>
      updateProjectDetails(
        p.id,
        {
          title: p.title.en,
          pmId: p.pmId,
          startDate: p.startDate,
          endDate: new Date(Date.now() + 400 * 86_400_000).toISOString()
        },
        PM
      )
    ).toThrow('projects.schedule.useChange');
    expect(() => submitBaseline(p.id, PM)).toThrow('projects.baseline.submitted');
    expect(() => reviewBaseline(p.id, true, PM)).toThrow('projects.baseline.onlyApprover');
    expect(() => reviewBaseline(p.id, false, TECH)).toThrow('projects.baseline.reasonRequired');
    reviewBaseline(p.id, false, TECH, 'Testing phase too short');
    expect(p.baselineApproval?.status).toBe('rejected');
    expect(p.scheduleBaseline).toBeUndefined();

    submitBaseline(p.id, PM);
    reviewBaseline(p.id, true, TECH, 'Agreed');
    expect(p.baselineApproval?.history.map((h) => h.action)).toEqual([
      'submitted',
      'rejected',
      'submitted',
      'approved'
    ]);
    expect(p.scheduleBaseline).toBeDefined();
    setProjectStatus(p.id, 'execution', PM);
    expect(p.status).toBe('execution');
  });

  it('blocks material until approval, except within an approved early-procurement exception', () => {
    const p = planned();
    const model = p.boqItems[0].model;
    expect(() => ask(p, 1)).toThrow('proc.mr.err.baselinePending');
    expect(() =>
      requestEarlyProcurement(p.id, { reason: 'Long lead', items: [{ model: 'NOT-ON-BOQ', qty: 1 }] }, PM)
    ).toThrow('projects.early.notOnBoq');
    requestEarlyProcurement(p.id, { reason: 'Long lead item', items: [{ model: model.toLowerCase(), qty: 3 }] }, PM);
    const e = p.earlyProcurement![0];
    expect(e.items).toEqual([{ model, qty: 3 }]);
    expect(() => ask(p, 1)).toThrow('proc.mr.err.baselinePending');
    expect(() => reviewEarlyProcurement(p.id, e.id, true, PM)).toThrow('projects.baseline.onlyApprover');
    reviewEarlyProcurement(p.id, e.id, true, TECH);
    expect(() => reviewEarlyProcurement(p.id, e.id, true, TECH)).toThrow('projects.early.decided');

    const { mr } = ask(p, 2);
    expect(mr.earlyExceptionId).toBe(e.id);
    expect(() => ask(p, 2)).toThrow('proc.mr.err.outsideException');
    ask(p, 1);
    expect(() => ask(p, 1)).toThrow('proc.mr.err.outsideException');
    // It buys material; it never releases work.
    expect(() => setProjectStatus(p.id, 'execution', PM)).toThrow('projects.blocked.baselinePending');

    submitBaseline(p.id, PM);
    reviewBaseline(p.id, true, TECH);
    expect(ask(p, 1).mr.earlyExceptionId).toBeUndefined();
    expect(() => requestEarlyProcurement(p.id, { reason: 'Late', items: [{ model, qty: 1 }] }, PM)).toThrow(
      'projects.early.notNeeded'
    );
    materialRequests.splice(0, materialRequests.length, ...materialRequests.filter((m) => m.projectId !== p.id));
  });

  it('caps the value asked under an exception at its limit', () => {
    const p = planned();
    const model = p.boqItems[0].model;
    requestEarlyProcurement(p.id, { reason: 'Long lead item', items: [{ model, qty: 50 }], limit: 1 }, PM);
    reviewEarlyProcurement(p.id, p.earlyProcurement![0].id, true, TECH);
    expect(() => ask(p, 1)).toThrow('proc.mr.err.outsideException');
  });

  it('lets only the planner and the approver roles call the endpoints', () => {
    expect(mayCall('projectManager', 'projects', 'submitBaseline', false)).toBe(true);
    expect(mayCall('technicalManager', 'projects', 'reviewBaseline', false)).toBe(true);
    expect(mayCall('projectManager', 'projects', 'reviewBaseline', false)).toBe(false);
    expect(mayCall('technicalEngineer', 'projects', 'requestEarlyProcurement', false)).toBe(false);
  });
});

describe('preventive visits row scope', () => {
  it('shows an engineer only the visits assigned to him; managers see all', () => {
    const visits = [
      { id: 'v1', engineerId: 'emp-16' },
      { id: 'v2', engineerId: 'emp-other' }
    ];
    const as = (role: 'maintenanceEngineer' | 'maintenanceManager' | 'customerServiceAgent', userId: string) =>
      scopeRows('service', 'listPreventive', { role, userId }, visits).map((v) => v.id);
    expect(as('maintenanceEngineer', 'emp-16')).toEqual(['v1']);
    expect(as('maintenanceManager', 'emp-15')).toEqual(['v1', 'v2']);
    expect(as('customerServiceAgent', 'emp-9')).toEqual(['v1', 'v2']);
  });
});
