import { beforeEach, describe, expect, it } from 'vitest';
import { createTask, decideTeam, moveTask, proposeTeam, setDelayRecord, teamAvailability } from '../operations/engine';
import { computeAutomaticAlerts, delayReports, resetAutomaticAlertsForTests } from '../alerts/engine';
import { projects, techTasks } from '../../data/projects';
import { leaveRequests } from '../../data/hr';
import { mayCall } from '../../lib/accessPolicy';
import { seedCaseStudy } from '../../mocks/caseStudy';
import { availabilityFor, overlappingLeave } from './team';
import { finishVariance, startVariance } from './delays';
import type { AppNotification } from '../../types/domain';
import type { LeaveRequest } from '../../types/backoffice';
import type { Project } from '../../types/operations';

const PM = 'emp-12';
const TM = 'emp-11';
const TECHNICIAN = 'emp-24';
const DAY = 86_400_000;

/** A live project and a team with nobody on leave during its dates. */
function setup(): { p: Project; team: { engineerId: string; supervisorId: string; technicianIds: string[] } } {
  const p = projects.find((x) => x.status === 'execution') as Project;
  const free = new Set(
    teamAvailability(p.startDate, p.endDate)
      .filter((a) => a.leave.length === 0)
      .map((a) => a.employeeId)
  );
  const pick = (ids: string[]) => ids.filter((id) => free.has(id));
  const [engineerId, supervisorId, technician] = pick(['emp-19', 'emp-20', 'emp-21', 'emp-22', 'emp-23', 'emp-26']);
  return { p, team: { engineerId, supervisorId, technicianIds: [technician] } };
}

describe('project team assignment', () => {
  beforeEach(() => {
    projects.forEach((x) => {
      if (x.teamAssignment?.status === 'pending') x.teamAssignment.status = 'approved';
    });
  });

  it('lets the PM propose and the Technical Manager approve', () => {
    const { p, team } = setup();
    proposeTeam(p.id, team, PM);
    expect(p.teamAssignment).toMatchObject({ status: 'pending', proposedBy: PM });
    // The current team stays until the approval.
    expect(p.engineerId).not.toBe(team.engineerId);
    decideTeam(p.id, true, TM);
    expect(p.teamAssignment).toMatchObject({ status: 'approved', decidedBy: TM });
    expect(p.engineerId).toBe(team.engineerId);
    expect(p.technicianIds).toEqual(team.technicianIds);
    expect(p.teamAssignment?.history.map((h) => h.action).slice(-2)).toEqual(['proposed', 'approved']);
  });

  it('needs a reason to reject', () => {
    const { p, team } = setup();
    proposeTeam(p.id, team, PM);
    expect(() => decideTeam(p.id, false, TM)).toThrow('projects.team.reasonRequired');
    decideTeam(p.id, false, TM, 'Supervisor is needed on another site');
    expect(p.teamAssignment).toMatchObject({ status: 'rejected', reason: 'Supervisor is needed on another site' });
  });

  it('never lets the PM approve, nor anyone approve their own proposal', () => {
    const { p, team } = setup();
    proposeTeam(p.id, team, PM);
    expect(mayCall('projectManager', 'projects', 'decideTeam', false)).toBe(false);
    expect(() => decideTeam(p.id, true, PM)).toThrow('projects.team.onlyTechnicalManager');
    p.teamAssignment!.proposedBy = TM;
    expect(() => decideTeam(p.id, true, TM)).toThrow('projects.team.ownProposal');
  });

  it('does not let a technician or HR propose a team', () => {
    const { p, team } = setup();
    expect(mayCall('technician', 'projects', 'proposeTeam', false)).toBe(false);
    expect(mayCall('hrManager', 'projects', 'proposeTeam', false)).toBe(false);
    expect(mayCall('hrManager', 'projects', 'decideTeam', false)).toBe(false);
    expect(mayCall('projectManager', 'projects', 'proposeTeam', false)).toBe(true);
    expect(() => proposeTeam(p.id, team, TECHNICIAN)).toThrow('projects.team.onlyPm');
  });

  it('detects approved leave in the project dates and requires a note', () => {
    const leave: LeaveRequest[] = [
      {
        id: 'a',
        code: 'LV-A',
        employeeId: 'emp-1',
        type: 'annual',
        from: '2026-11-18',
        to: '2026-11-22',
        days: 5,
        status: 'approved'
      },
      {
        id: 'b',
        code: 'LV-B',
        employeeId: 'emp-1',
        type: 'annual',
        from: '2026-12-01',
        to: '2026-12-02',
        days: 2,
        status: 'approved'
      },
      {
        id: 'c',
        code: 'LV-C',
        employeeId: 'emp-1',
        type: 'sick',
        from: '2026-11-19',
        to: '2026-11-19',
        days: 1,
        status: 'pending'
      }
    ];
    expect(overlappingLeave(leave, 'emp-1', '2026-11-20', '2026-11-25').map((l) => l.code)).toEqual(['LV-A']);
    expect(overlappingLeave(leave, 'emp-1', '2026-11-23', '2026-11-30')).toEqual([]);
    const [row] = availabilityFor(['emp-1'], '2026-11-01', '2026-11-30', { leave, projects: [], tasks: [] });
    expect(row.leave).toHaveLength(1);

    const { p, team } = setup();
    leaveRequests.push({
      id: 'lv-test',
      code: 'LV-TEST',
      employeeId: team.technicianIds[0],
      type: 'annual',
      from: p.startDate,
      to: p.endDate,
      days: 3,
      status: 'approved'
    });
    try {
      expect(() => proposeTeam(p.id, team, PM)).toThrow('projects.team.leaveNoteRequired');
      proposeTeam(p.id, team, PM, 'Covers the second half only');
      expect(p.teamAssignment?.note).toBe('Covers the second half only');
    } finally {
      leaveRequests.splice(
        leaveRequests.findIndex((l) => l.id === 'lv-test'),
        1
      );
    }
  });
});

describe('planned vs actual and delay records', () => {
  it('computes the variance in days', () => {
    const task = {
      status: 'done' as const,
      due: '2026-11-20T12:00:00.000Z',
      plannedStart: '2026-11-16T12:00:00.000Z',
      plannedFinish: '2026-11-20T12:00:00.000Z',
      actualStart: '2026-11-17T08:00:00.000Z',
      actualFinish: '2026-11-23T12:00:00.000Z'
    };
    expect(finishVariance(task)).toBe(3);
    expect(startVariance(task)).toBe(1);
    expect(finishVariance({ ...task, actualFinish: '2026-11-19T12:00:00.000Z' })).toBe(-1);
    const open = { ...task, status: 'inProgress' as const, actualFinish: undefined };
    expect(finishVariance(open, new Date('2026-11-22T09:00:00.000Z'))).toBe(2);
    expect(finishVariance(open, new Date('2026-11-18T09:00:00.000Z'))).toBeUndefined();
  });

  it('records the actual start and finish when the task moves', () => {
    const p = projects.find((x) => x.status === 'execution') as Project;
    const task = createTask({
      title: { en: 'Move', ar: 'نقل' },
      projectId: p.id,
      system: p.systems[0],
      assigneeId: TECHNICIAN,
      priority: 'low',
      status: 'todo',
      due: new Date(Date.now() + 5 * DAY).toISOString()
    });
    expect(task.plannedFinish).toBe(task.due);
    moveTask(task.id, 'inProgress');
    expect(task.actualStart).toBeTruthy();
    expect(task.actualFinish).toBeUndefined();
    moveTask(task.id, 'done');
    expect(task.actualFinish).toBeTruthy();
  });

  it('reads the delay record instead of fixed text and escalates after 3 days', () => {
    resetAutomaticAlertsForTests();
    const p = projects.find((x) => x.status === 'execution') as Project;
    const now = new Date();
    const late = (days: number) =>
      createTask({
        title: { en: 'Late', ar: 'متأخرة' },
        projectId: p.id,
        system: p.systems[0],
        assigneeId: TECHNICIAN,
        priority: 'high',
        status: 'inProgress',
        due: new Date(now.getTime() - days * DAY).toISOString()
      });
    const four = late(4);
    const one = late(1);
    const input = {
      cause: 'supplierDelay' as const,
      detail: 'Cables held at customs',
      ownerId: PM,
      correctiveAction: 'Buy locally and add a second crew',
      targetDate: new Date(now.getTime() + 2 * DAY).toISOString(),
      status: 'inProgress' as const
    };
    expect(() => setDelayRecord(four.id, input, TECHNICIAN)).toThrow('projects.delay.onlyPm');
    const record = setDelayRecord(four.id, input, PM);
    const early = setDelayRecord(one.id, { ...input, detail: 'Client changed the room' }, TM);
    const notifications: AppNotification[] = [];
    computeAutomaticAlerts({ now, tasks: techTasks, projects, invoices: [], amcs: [], notifications, leads: [] });

    const row = delayReports.find((r) => r.taskId === four.id);
    expect(row).toMatchObject({
      recordId: record.id,
      cause: 'supplierDelay',
      reason: { en: 'Cables held at customs' },
      correctiveAction: { en: 'Buy locally and add a second crew' },
      ownerId: PM,
      escalation: 'technicalManager',
      lateDays: 4
    });
    expect(record.escalation).toBe('technicalManager');
    expect(record.history.map((h) => h.action)).toEqual(['created', 'escalated']);
    expect(notifications.some((n) => n.recipientId === TM && n.title.en.includes(four.code))).toBe(true);
    // One day late: on the report with its record, still with the Project Manager.
    expect(early.escalation).toBe('projectManager');
    expect(delayReports.find((r) => r.taskId === one.id)).toMatchObject({ escalation: 'projectManager' });
  });

  it('tells the case study: Install water heaters 3 days late, linked to MR-005 and its PO', () => {
    const cs = seedCaseStudy();
    expect(cs.project.code).toBe('PRJ-2026-001');
    expect(cs.project.teamAssignment).toMatchObject({ status: 'approved', proposedBy: PM, decidedBy: TM });
    expect(cs.delayedTask.title.en).toBe('Install water heaters');
    expect(finishVariance(cs.delayedTask)).toBe(3);
    expect(cs.delayedTask.materialRequestId).toBe(cs.materialRequest.id);
    expect(cs.delayedTask.purchaseOrderId).toBe(cs.purchaseOrder.id);
    expect(cs.materialRequest.code).toBe('MR-005');
    expect(cs.purchaseOrder.code).toBe('PO-018');
    expect(cs.delayRecord).toMatchObject({
      cause: 'supplierDelay',
      purchaseOrderId: cs.purchaseOrder.id,
      materialRequestId: cs.materialRequest.id,
      escalation: 'technicalManager'
    });
    expect(cs.delayRecord.detail.en).toContain('3 water heaters arrived late');
    expect(cs.delayRecord.correctiveAction.en).toMatch(/Expedite.*reschedule/);
    expect(cs.delayRecord.history.map((h) => h.level)).toEqual([
      'projectManager',
      'technicalManager',
      'technicalManager'
    ]);
  });
});
