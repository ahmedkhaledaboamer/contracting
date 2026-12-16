import type {
  Project,
  MemberAvailability,
  ScheduleChange,
  DelayCause,
  MilestoneChange
} from '../../../types/operations';
import { projects, techTasks } from '../../../data/projects';
import { movedSchedule, openScheduleChange, scheduleApprovals, scheduleReviewBlocker } from '../../projects/schedule';
import { healthOf } from '../../../utils/projects';
import { nextSerial, must } from '../../engineUtils';
import { leaveRequests } from '../../../data/hr';
import { employees } from '../../../data/employees';
import { teamBlocker, availabilityFor, type TeamInput, onLeave, teamMembers, teamInputOf } from '../../projects/team';
import { roleOfActor, now, projectOf, log, notify, projectLink } from './shared';
import { scheduleOpen } from '../../projects/baselineStatus';

/* ---------- project team: PM proposes, Technical Manager approves ---------- */

/** Execution waits for the Technical Manager to approve the team; planning (schedule, milestones, documents) does not. */
export function assertTeamApproved(p: Project) {
  const blocked = teamBlocker(p);
  if (blocked) throw new Error(blocked);
}

const TEAM_PROPOSERS = ['projectManager', 'ceo', 'gm'];

/** Read-only availability from HR leave and current load, for the dates of a project. */
export function teamAvailability(from: string, to: string, excludeProjectId?: string): MemberAvailability[] {
  return availabilityFor(
    employees.map((e) => e.id),
    from,
    to,
    { leave: leaveRequests, projects, tasks: techTasks, excludeProjectId }
  );
}

export function assertTeamProposal(team: TeamInput, from: string, to: string, actorId: string, note?: string) {
  if (!TEAM_PROPOSERS.includes(roleOfActor(actorId) ?? '')) throw new Error('projects.team.onlyPm');
  if (!team.engineerId || !team.supervisorId || team.technicianIds.length === 0)
    throw new Error('projects.team.incomplete');
  if (onLeave(teamAvailability(from, to), teamMembers(team)).length > 0 && (note ?? '').trim().length < 3)
    throw new Error('projects.team.leaveNoteRequired');
}

export function proposal(team: TeamInput, by: string, note?: string): NonNullable<Project['teamAssignment']> {
  const members = teamMembers(team);
  const at = now();
  const clean = note?.trim() || undefined;
  return {
    members,
    status: 'pending',
    proposedBy: by,
    proposedAt: at,
    note: clean,
    history: [{ action: 'proposed', by, at, members, note: clean }]
  };
}

/** The PM proposes a new team for a running project; the current team stays until the Technical Manager approves. */
export function proposeTeam(projectId: string, team: TeamInput, actorId: string, note?: string): Project {
  const p = projectOf(projectId);
  assertTeamProposal(team, p.startDate, p.endDate, actorId, note);
  const next = proposal(team, actorId, note);
  next.history = [...(p.teamAssignment?.history ?? []), ...next.history];
  p.teamAssignment = next;
  log(p, actorId, { en: 'proposed the project team', ar: 'اقترح فريق المشروع' }, p.code, 'projects');
  notify(
    'approval',
    'technical',
    { en: `Team for ${p.code} awaits approval`, ar: `فريق ${p.code} بانتظار الاعتماد` },
    p.title,
    projectLink(p.id, 'team')
  );
  return p;
}

/** Only the Technical Manager decides, never on their own proposal; a rejection needs a reason. */
export function decideTeam(projectId: string, approve: boolean, actorId: string, reason?: string): Project {
  const p = projectOf(projectId);
  const a = p.teamAssignment;
  if (!a || a.status !== 'pending') throw new Error('projects.team.notPending');
  if (roleOfActor(actorId) !== 'technicalManager') throw new Error('projects.team.onlyTechnicalManager');
  if (a.proposedBy === actorId) throw new Error('projects.team.ownProposal');
  if (!approve && (reason ?? '').trim().length < 3) throw new Error('projects.team.reasonRequired');
  const at = now();
  a.status = approve ? 'approved' : 'rejected';
  a.decidedBy = actorId;
  a.decidedAt = at;
  a.reason = reason?.trim() || undefined;
  a.history.push({ action: a.status, by: actorId, at, members: a.members, note: a.reason });
  if (approve) Object.assign(p, teamInputOf(a.members));
  log(
    p,
    actorId,
    approve
      ? { en: 'approved the project team', ar: 'اعتمد فريق المشروع' }
      : { en: 'rejected the project team', ar: 'رفض فريق المشروع' },
    p.code,
    'technical'
  );
  // The Project Manager hears the decision on the team they proposed.
  notify(
    'approval',
    'projects',
    approve
      ? { en: `Team for ${p.code} approved`, ar: `اعتُمد فريق ${p.code}` }
      : { en: `Team for ${p.code} rejected`, ar: `رُفض فريق ${p.code}` },
    a.reason ? { en: a.reason, ar: a.reason } : p.title,
    projectLink(p.id, 'team'),
    p.pmId
  );
  return p;
}

/* ---------- planning, schedule, progress ---------- */

/** The schedule as execution started, kept once so every later change shows against it. */
export function freezeSchedule(p: Project) {
  p.scheduleBaseline ??= {
    setAt: now(),
    startDate: p.startDate,
    endDate: p.endDate,
    phases: p.phases.map(({ id, start, end }) => ({ id, start, end }))
  };
}

function applyScheduleChange(p: Project, c: ScheduleChange, actorId: string) {
  if (p.status !== 'planning') freezeSchedule(p);
  if (c.milestone) {
    applyMilestone(p, c.milestone);
    log(p, actorId, { en: 'changed a milestone', ar: 'عدّل مرحلة رئيسية' }, p.code, 'projects');
    return;
  }
  const next = movedSchedule(p, c.phaseId, c.days);
  p.phases = next.phases;
  p.endDate = next.endDate;
  p.health = healthOf(p);
  const phase = p.phases.find((x) => x.id === c.phaseId);
  log(
    p,
    actorId,
    {
      en: `rescheduled ${phase?.name.en ?? 'the project end'}`,
      ar: `أعاد جدولة ${phase?.name.ar ?? 'نهاية المشروع'}`
    },
    p.code,
    'projects'
  );
}

function askScheduleApproval(p: Project, stage: ScheduleChange['steps'][number]['stage']) {
  notify(
    'approval',
    stage === 'gm' ? 'management' : 'technical',
    { en: `Schedule change on ${p.code} needs approval`, ar: `تعديل جدول ${p.code} بانتظار الاعتماد` },
    p.title,
    projectLink(p.id, 'schedule')
  );
}

export interface ScheduleChangeInput {
  phaseId: string;
  days: number;
  reason: string;
  cause?: DelayCause;
}

/**
 * PRJ-03: moves a phase (or, with "project", the project's end) with the reason. While planning, or for a small move
 * that keeps the project's end, it applies at once; a bigger one waits for the Technical Manager, and one that moves
 * the end also for the GM with the customer's agreement. Installment dates never follow.
 */
export function reschedulePhase(projectId: string, input: ScheduleChangeInput, actorId: string): Project {
  const p = projectOf(projectId);
  if (p.status === 'completed') throw new Error('opsForms.project.err.completed');
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 3) throw new Error('projects.schedule.reasonRequired');
  if (!Number.isInteger(input.days) || input.days === 0) throw new Error('validation.required');
  if (openScheduleChange(p)) throw new Error('projects.schedule.openChange');
  const { endDate } = movedSchedule(p, input.phaseId, input.days);
  const stages = scheduleApprovals(p, input.days, endDate);
  const change: ScheduleChange = {
    id: `sch-${nextSerial()}`,
    phaseId: input.phaseId,
    days: input.days,
    reason,
    cause: input.cause || undefined,
    by: actorId,
    at: now(),
    endBefore: p.endDate,
    endAfter: endDate,
    status: stages.length ? `${stages[0]}Pending` : 'applied',
    steps: stages.map((stage) => ({ stage, status: 'pending' }))
  };
  p.scheduleChanges = [change, ...(p.scheduleChanges ?? [])];
  if (!stages.length) applyScheduleChange(p, change, actorId);
  else {
    log(p, actorId, { en: 'asked to change the schedule', ar: 'طلب تعديل الجدول' }, p.code, 'projects');
    askScheduleApproval(p, stages[0]);
  }
  return p;
}

/** The Technical Manager, then for the project's end the GM, who records how the customer agreed. Never one's own. */
export function reviewSchedule(
  projectId: string,
  changeId: string,
  approve: boolean,
  actorId: string,
  comment?: string
): Project {
  const p = projectOf(projectId);
  const c = must(
    p.scheduleChanges?.find((x) => x.id === changeId),
    'Schedule change'
  );
  const step = c.steps.find((x) => x.status === 'pending');
  if (!step || !c.status.endsWith('Pending')) throw new Error('projects.schedule.decided');
  const blocked = scheduleReviewBlocker(c, roleOfActor(actorId), actorId);
  if (blocked) throw new Error(blocked);
  const note = comment?.trim() ?? '';
  if (note.length < 3 && (!approve || step.stage === 'gm'))
    throw new Error(approve ? 'projects.schedule.evidenceRequired' : 'projects.schedule.reasonRequired');
  // Worked out again before anything is written: a variation may have moved the end since it was asked.
  const last = approve && !c.steps.some((x) => x !== step && x.status === 'pending');
  const end = last && !c.milestone ? movedSchedule(p, c.phaseId, c.days).endDate : c.endAfter;
  Object.assign(step, {
    status: approve ? 'approved' : 'rejected',
    by: actorId,
    at: now(),
    comment: note || undefined
  });
  const next = c.steps.find((x) => x.status === 'pending');
  c.status = !approve ? 'rejected' : next ? `${next.stage}Pending` : 'applied';
  if (last) {
    Object.assign(c, { endBefore: p.endDate, endAfter: end });
    applyScheduleChange(p, c, actorId);
  } else if (approve && next) askScheduleApproval(p, next.stage);
  else log(p, actorId, { en: 'rejected a schedule change', ar: 'رفض تعديل الجدول' }, p.code, 'projects');
  if (last || !approve)
    notify(
      'approval',
      'projects',
      approve
        ? { en: `Schedule change on ${p.code} approved`, ar: `اعتُمد تعديل جدول ${p.code}` }
        : { en: `Schedule change on ${p.code} rejected`, ar: `رُفض تعديل جدول ${p.code}` },
      { en: note || c.reason, ar: note || c.reason },
      projectLink(p.id, 'schedule'),
      c.by
    );
  return p;
}

/** PRJ-04: which phase needs each BOQ item, and how long its supplier takes. */
export function setMaterialPlan(
  projectId: string,
  items: { boqItemId: string; phaseId: string; leadDays: number }[],
  actorId: string
): Project {
  const p = projectOf(projectId);
  if (p.status === 'completed') throw new Error('opsForms.project.err.completed');
  items.forEach((item) => {
    must(
      p.boqItems.find((x) => x.id === item.boqItemId),
      'BOQ item'
    );
    must(
      p.phases.find((x) => x.id === item.phaseId),
      'Phase'
    );
    if (!Number.isInteger(item.leadDays) || item.leadDays < 0 || item.leadDays > 365)
      throw new Error('validation.invalid');
  });
  p.materialPlan = {
    ...p.materialPlan,
    ...Object.fromEntries(items.map((x) => [x.boqItemId, { phaseId: x.phaseId, leadDays: x.leadDays }]))
  };
  log(p, actorId, { en: 'updated the material plan', ar: 'حدّث خطة المواد' }, p.code, 'projects');
  return p;
}

export function addMilestone(projectId: string, name: string, date: string, reason?: string, actorId?: string) {
  changeMilestone(projectId, { op: 'add', id: `ms-${nextSerial()}`, name: name.trim(), date }, reason, actorId);
}

/**
 * PRJ-03: milestones change at once while planning; after work started a change (add, move, remove) waits for the
 * Technical Manager like any other schedule change, with its reason, and stays in the history.
 */
export function changeMilestone(projectId: string, m: MilestoneChange, reason?: string, actorId?: string): Project {
  const p = projectOf(projectId);
  if (m.op !== 'add') {
    const at = must(
      p.milestones.find((x) => x.id === m.id),
      'Milestone'
    );
    if (m.op === 'remove' && at.done) throw new Error('opsForms.milestone.err.done');
  }
  if (scheduleOpen(p) || !actorId) {
    applyMilestone(p, m);
    return p;
  }
  if (p.status === 'completed') throw new Error('opsForms.project.err.completed');
  const why = reason?.trim() ?? '';
  if (why.length < 3) throw new Error('projects.schedule.reasonRequired');
  if (openScheduleChange(p)) throw new Error('projects.schedule.openChange');
  const change: ScheduleChange = {
    id: `sch-${nextSerial()}`,
    phaseId: 'milestone',
    days: 0,
    milestone: m,
    reason: why,
    by: actorId,
    at: now(),
    endBefore: p.endDate,
    endAfter: p.endDate,
    status: 'technicalPending',
    steps: [{ stage: 'technical', status: 'pending' }]
  };
  p.scheduleChanges = [change, ...(p.scheduleChanges ?? [])];
  log(p, actorId, { en: 'asked to change a milestone', ar: 'طلب تعديل مرحلة رئيسية' }, p.code, 'projects');
  askScheduleApproval(p, 'technical');
  return p;
}

function applyMilestone(p: Project, m: MilestoneChange) {
  if (m.op === 'add') {
    p.milestones.push({ id: m.id, name: { en: m.name ?? '', ar: m.name ?? '' }, date: m.date ?? now(), done: false });
  } else if (m.op === 'remove') {
    p.milestones = p.milestones.filter((x) => x.id !== m.id);
  } else {
    const x = must(
      p.milestones.find((y) => y.id === m.id),
      'Milestone'
    );
    if (m.name && m.name !== x.name.en && m.name !== x.name.ar) x.name = { en: m.name, ar: m.name };
    if (m.date) x.date = m.date;
  }
  p.milestones.sort((a, b) => a.date.localeCompare(b.date));
}

export function toggleMilestone(projectId: string, id: string) {
  const m = must(
    projectOf(projectId).milestones.find((x) => x.id === id),
    'Milestone'
  );
  m.done = !m.done;
}
