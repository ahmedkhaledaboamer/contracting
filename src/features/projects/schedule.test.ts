import { describe, expect, it } from 'vitest';
import { defaultProjectTemplates } from '../../config/settingsDefaults';
import { projects } from '../../data/projects';
import { opsSettingsMock } from '../../mocks/opsSettingsMock';
import type { MaterialRequest, Project } from '../../types/operations';
import { buildMilestones, buildPhases } from '../../utils/projects';
import { reschedulePhase, reviewSchedule, setMaterialPlan, setProjectStatus } from '../operations/engine';
import { removeMilestone, updateMilestone, updateProjectDetails } from './engine';
import { materialPlanRows } from './materialPlan';

const PM = 'emp-12';
const TECH = 'emp-11';
const GM = 'emp-2';
const DAY = 86_400_000;

function running(): Project {
  const p = projects.find((x) => x.status === 'execution' && !x.scheduleChanges);
  if (!p) throw new Error('No running project');
  // The end of the project is the end of its last phase.
  p.endDate = p.phases[p.phases.length - 1].end;
  return p;
}

describe('PRJ-01 project templates', () => {
  const ctx = {} as Parameters<typeof opsSettingsMock.setProjectTemplates>[1];

  it('runs phases side by side and ends with the project', () => {
    const name = { en: 'x', ar: 'x' };
    const template = {
      id: 'side',
      name,
      phases: [
        { name, share: 60, after: [] },
        { name, share: 30, after: [] },
        { name, share: 10, after: [0, 1], milestone: name }
      ]
    };
    const phases = buildPhases('p', '2026-01-01T00:00:00.000Z', '2026-03-12T00:00:00.000Z', 0, template);
    expect(phases[0].start).toBe(phases[1].start);
    expect(phases[2].start).toBe(phases[0].end);
    expect(phases[2].end).toBe('2026-03-12T00:00:00.000Z');
    expect(buildMilestones('p', phases, template)).toHaveLength(1);
  });

  it('refuses shares that do not total 100 and phases that wait for later ones', () => {
    const [first] = structuredClone(defaultProjectTemplates);
    first.phases[0].share = 9;
    expect(() => opsSettingsMock.setProjectTemplates({ templates: [first] }, ctx)).toThrow('settings.phases.err.total');
    first.phases[0] = { ...first.phases[0], share: 8, after: [1] };
    expect(() => opsSettingsMock.setProjectTemplates({ templates: [first] }, ctx)).toThrow('settings.phases.err.after');
  });
});

describe('PRJ-03 schedule changes', () => {
  it('needs a reason, then the Technical Manager and the GM when the end moves', () => {
    const p = running();
    const end = p.endDate;
    const last = p.phases[p.phases.length - 1].id;
    expect(() => reschedulePhase(p.id, { phaseId: last, days: 10, reason: '' }, PM)).toThrow(
      'projects.schedule.reasonRequired'
    );
    reschedulePhase(p.id, { phaseId: last, days: 10, reason: 'Client asked', cause: 'client' }, PM);
    const id = p.scheduleChanges![0].id;
    expect(p.scheduleChanges![0].status).toBe('technicalPending');
    expect(p.endDate).toBe(end);
    expect(() => reschedulePhase(p.id, { phaseId: last, days: 1, reason: 'Again' }, PM)).toThrow(
      'projects.schedule.openChange'
    );
    expect(() => reviewSchedule(p.id, id, true, PM)).toThrow('projects.schedule.wrongApprover');
    reviewSchedule(p.id, id, true, TECH);
    expect(() => reviewSchedule(p.id, id, true, TECH)).toThrow('projects.schedule.wrongApprover');
    expect(() => reviewSchedule(p.id, id, true, GM)).toThrow('projects.schedule.evidenceRequired');
    reviewSchedule(p.id, id, true, GM, 'Customer email');
    expect(new Date(p.endDate).getTime() - new Date(end).getTime()).toBe(10 * DAY);
    expect(p.scheduleBaseline?.endDate).toBe(end);
    expect(() =>
      updateProjectDetails(p.id, { title: 'Any', startDate: p.startDate, endDate: end, pmId: p.pmId }, PM)
    ).toThrow('projects.schedule.useChange');
    // A small move that keeps the end is the Project Manager's own.
    reschedulePhase(p.id, { phaseId: last, days: -2, reason: 'Faster crew' }, PM);
    expect(p.scheduleChanges![0].status).toBe('applied');
  });

  it('stops and resumes with a reason, back at the same step, never back to planning (B3)', () => {
    const p = running();
    expect(() => setProjectStatus(p.id, 'onHold', PM)).toThrow('projects.blocked.holdReason');
    setProjectStatus(p.id, 'onHold', PM, 'Client asked to pause');
    expect(p.hold).toMatchObject({ from: 'execution', reason: 'Client asked to pause', by: PM });
    const baseline = p.scheduleBaseline;
    expect(() => setProjectStatus(p.id, 'planning', PM, 'Replan')).toThrow('projects.blocked.backToPlanning');
    expect(() => setProjectStatus(p.id, 'testing', PM, 'Go on')).toThrow('projects.blocked.skipStep');
    expect(() => setProjectStatus(p.id, 'execution', PM)).toThrow('projects.blocked.holdReason');
    setProjectStatus(p.id, 'execution', PM, 'Client confirmed');
    expect(p.hold).toMatchObject({ resumedBy: PM, resumeReason: 'Client confirmed' });
    expect(p.scheduleBaseline).toBe(baseline);
  });

  it('changes a milestone after work started only through the Technical Manager, with history (B3)', () => {
    const p = running();
    const open = p.milestones.find((m) => !m.done)!;
    const date = new Date(Date.now() + 40 * DAY).toISOString();
    expect(() => updateMilestone(p.id, open.id, { name: 'Moved', date }, PM)).toThrow(
      'projects.schedule.reasonRequired'
    );
    updateMilestone(p.id, open.id, { name: 'Moved', date, reason: 'Supplier late' }, PM);
    expect(open.date).not.toBe(date);
    const change = p.scheduleChanges![0];
    expect(change).toMatchObject({ status: 'technicalPending', milestone: { op: 'move', id: open.id } });
    expect(() => removeMilestone(p.id, open.id, 'Not needed', PM)).toThrow('projects.schedule.openChange');
    reviewSchedule(p.id, change.id, true, TECH);
    expect(change.status).toBe('applied');
    expect(p.milestones.find((m) => m.id === open.id)?.date).toBe(date);
  });
});

describe('PRJ-04 material plan', () => {
  it('shows what is left to request and when to order it', () => {
    const p = running();
    const [item] = p.boqItems;
    const start = new Date(Date.now() + 30 * DAY).toISOString();
    p.phases[0].start = start;
    setMaterialPlan(p.id, [{ boqItemId: item.id, phaseId: p.phases[0].id, leadDays: 20 }], PM);
    const request = {
      projectId: p.id,
      status: 'pending',
      lines: [{ model: item.model, qty: 1 }]
    } as unknown as MaterialRequest;
    const only = { ...p, boqItems: [{ ...item, qty: 3 }] };
    expect(materialPlanRows(only, [request], Date.now())[0]).toMatchObject({
      requested: 1,
      remaining: 2,
      neededBy: start,
      orderBy: new Date(new Date(start).getTime() - 23 * DAY).toISOString()
    });
    expect(materialPlanRows(only, [], Date.now() + 10 * DAY)[0].state).toBe('late');
    expect(() => setMaterialPlan(p.id, [{ boqItemId: 'x', phaseId: p.phases[0].id, leadDays: 1 }], PM)).toThrow();
  });
});
