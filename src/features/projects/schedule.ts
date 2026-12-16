import { scheduleOpen } from './baselineStatus';
import type { Project, ScheduleChange } from '../../types/operations';

const DAY = 86_400_000;
/** A phase moves up to this many days without approval while the project's end stays. */
const MINOR_CHANGE_DAYS = 3;

const reviewers: Record<ScheduleChange['steps'][number]['stage'], string[]> = {
  technical: ['technicalManager', 'gm', 'ceo'],
  gm: ['gm', 'ceo']
};

const shift = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * DAY).toISOString();

/** The phases and end after the move: a phase never starts before one it waits for ends. The project is not changed. */
export function movedSchedule(
  p: Pick<Project, 'phases' | 'startDate' | 'endDate'>,
  phaseId: string,
  days: number
): Pick<Project, 'phases' | 'endDate'> {
  const phases = p.phases.map((x) => ({ ...x }));
  const latest = () => phases.reduce((max, x) => (x.end > max ? x.end : max), '');
  if (phaseId === 'project') {
    const endDate = shift(p.endDate, days);
    const day = endDate.slice(0, 10);
    if (day <= p.startDate.slice(0, 10) || day < latest().slice(0, 10)) throw new Error('opsForms.project.err.dates');
    return { phases, endDate };
  }
  const phase = phases.find((x) => x.id === phaseId);
  if (!phase) throw new Error('common.notFound');
  phase.start = shift(phase.start, days);
  phase.end = shift(phase.end, days);
  phases.forEach((next) =>
    next.dependsOn.forEach((dep) => {
      const pre = phases.find((x) => x.id === dep);
      if (!pre) return;
      const gap = (new Date(pre.end).getTime() - new Date(next.start).getTime()) / DAY;
      if (gap > 0) {
        next.start = shift(next.start, gap);
        next.end = shift(next.end, gap);
      }
    })
  );
  return { phases, endDate: latest() > p.endDate ? latest() : p.endDate };
}

/** Who approves a move: nobody while planning or for a small one; the GM too when the project's end moves. */
export function scheduleApprovals(
  p: Pick<Project, 'status' | 'endDate' | 'baselineApproval'>,
  days: number,
  endDate: string
): ScheduleChange['steps'][number]['stage'][] {
  // PRJ-02: once the baseline went for approval, changes are reviewed as after work started.
  if (scheduleOpen(p)) return [];
  if (endDate.slice(0, 10) !== p.endDate.slice(0, 10)) return ['technical', 'gm'];
  return Math.abs(days) > MINOR_CHANGE_DAYS ? ['technical'] : [];
}

export const openScheduleChange = (p: Pick<Project, 'scheduleChanges'>): ScheduleChange | undefined =>
  p.scheduleChanges?.find((c) => c.status.endsWith('Pending'));

/** Why this person may not decide the waiting step, as a translation key. */
export function scheduleReviewBlocker(c: ScheduleChange, role: string | undefined, userId: string): string | undefined {
  const step = c.steps.find((x) => x.status === 'pending');
  if (!step) return 'projects.schedule.decided';
  if (!role || !reviewers[step.stage].includes(role)) return 'projects.schedule.wrongApprover';
  return c.by === userId ? 'projects.schedule.ownChange' : undefined;
}
