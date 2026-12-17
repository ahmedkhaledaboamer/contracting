import { scheduleOpen } from './baselineStatus';
import type { Project } from '../../types/operations';
import { projects } from '../../data/projects';
import { employeeById } from '../../data/employees';
import { must, nextSerial } from '../engineUtils';
import { changeMilestone } from '../operations/engine';

/* Editing a registered project's details and its milestones. */

const now = () => new Date().toISOString();
const isDate = (v: string | undefined) => /^\d{4}-\d{2}-\d{2}/.test(v ?? '');
const projectOf = (id: string) =>
  must(
    projects.find((p) => p.id === id),
    'Project'
  );

export interface ProjectDetailsInput {
  title: string;
  startDate: string;
  endDate: string;
  pmId: string;
}

/** Title, planned dates and Project Manager. Contract value and BOQ change only through a variation. */
export function updateProjectDetails(id: string, input: ProjectDetailsInput, actorId: string): Project {
  const p = projectOf(id);
  if (p.status === 'completed') throw new Error('opsForms.project.err.completed');
  if (!input.title?.trim()) throw new Error('validation.required');
  if (!isDate(input.startDate) || !isDate(input.endDate)) throw new Error('validation.date');
  if (input.endDate.slice(0, 10) <= input.startDate.slice(0, 10)) throw new Error('opsForms.project.err.dates');
  // The PM is picked from the projects department, as when the project was registered.
  if (input.pmId !== p.pmId && employeeById[input.pmId]?.dept !== 'projects')
    throw new Error('opsForms.project.err.pm');
  const title = input.title.trim();
  const changes: string[] = [];
  if (title !== p.title.en && title !== p.title.ar) {
    p.title = { en: title, ar: title };
    changes.push('title');
  }
  const start = new Date(input.startDate).toISOString();
  const end = new Date(input.endDate).toISOString();
  if (start.slice(0, 10) !== p.startDate.slice(0, 10) || end.slice(0, 10) !== p.endDate.slice(0, 10)) {
    // PRJ-03: once work started (PRJ-02: or the baseline went for approval) the dates move by a schedule change.
    if (!scheduleOpen(p)) throw new Error('projects.schedule.useChange');
    p.startDate = start;
    p.endDate = end;
    changes.push('dates');
  }
  if (input.pmId !== p.pmId) {
    p.pmId = input.pmId;
    changes.push('pm');
  }
  if (changes.length)
    p.events.unshift({
      id: `ev-${nextSerial()}`,
      actorId,
      action: { en: 'updated the project details', ar: 'عدّل بيانات المشروع' },
      target: p.code,
      time: now(),
      dept: 'projects'
    });
  return p;
}

export function updateMilestone(
  projectId: string,
  milestoneId: string,
  input: { name: string; date: string; reason?: string },
  actorId?: string
) {
  if (!input.name?.trim()) throw new Error('validation.required');
  if (!isDate(input.date)) throw new Error('validation.date');
  return changeMilestone(
    projectId,
    { op: 'move', id: milestoneId, name: input.name.trim(), date: new Date(input.date).toISOString() },
    input.reason,
    actorId
  );
}

/** Removes a milestone that is not done yet (a finished one stays as a record). */
export function removeMilestone(projectId: string, milestoneId: string, reason?: string, actorId?: string) {
  return changeMilestone(projectId, { op: 'remove', id: milestoneId }, reason, actorId);
}
