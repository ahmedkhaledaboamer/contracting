import type { TechTask } from '../../types/operations';

const DAY = 86_400_000;
const dayStart = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Whole calendar days from `a` to `b`: positive when `b` is later. */
export const daysBetween = (a: string, b: string) => Math.round((dayStart(b) - dayStart(a)) / DAY);

export const plannedFinishOf = (task: Pick<TechTask, 'plannedFinish' | 'due'>) => task.plannedFinish ?? task.due;

/** Days the start slipped (positive) or came early (negative); undefined until work starts. */
export function startVariance(task: Pick<TechTask, 'plannedStart' | 'actualStart'>): number | undefined {
  if (!task.plannedStart || !task.actualStart) return undefined;
  return daysBetween(task.plannedStart, task.actualStart);
}

/**
 * Days late (positive) or early (negative) against the planned finish. A finished task uses its actual finish;
 * an open task past its planned finish counts the days so far; an open task still on time has no variance.
 */
export function finishVariance(
  task: Pick<TechTask, 'plannedFinish' | 'due' | 'actualFinish' | 'status'>,
  now: Date = new Date()
): number | undefined {
  const planned = plannedFinishOf(task);
  if (task.actualFinish) return daysBetween(planned, task.actualFinish);
  if (task.status === 'done') return undefined;
  const late = daysBetween(planned, now.toISOString());
  return late > 0 ? late : undefined;
}

/** A task is delayed when it finished late or is still open past its planned finish. */
export const isDelayed = (task: Pick<TechTask, 'plannedFinish' | 'due' | 'actualFinish' | 'status'>, now?: Date) =>
  (finishVariance(task, now) ?? 0) > 0;
