import type { IssueStatus, Snag, TechTask } from '../../types/operations';
import type { TicketPriority } from '../../types/records';
import { checklists, projects, snags, techTasks } from '../../data/projects';
import { materialRequests, purchaseOrders, purchaseRequests } from '../../data/procurement';
import { employeeById } from '../../data/employees';
import { must, nextSerial } from '../engineUtils';

/* Editing technical records after they were created: tasks, snags and test checklist items. */

const now = () => new Date().toISOString();
const isDate = (v: string | undefined) => /^\d{4}-\d{2}-\d{2}/.test(v ?? '');
const priorities: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

export interface TaskUpdate {
  title: string;
  assigneeId: string;
  priority: TicketPriority;
  plannedStart: string;
  due: string;
  /** T-15: '' takes it off its phase; left out, it stays. */
  phaseId?: string;
  /** Links to the records the task waits for; '' clears a link. */
  materialRequestId?: string;
  purchaseRequestId?: string;
  purchaseOrderId?: string;
}

/**
 * Changes a task's title, assignee, priority, dates and links. The planned finish set when the task was created
 * stays as the baseline, so a later due date still shows as a delay in planned vs actual.
 */
export function updateTask(id: string, input: TaskUpdate): TechTask {
  const task = must(
    techTasks.find((x) => x.id === id),
    'Task'
  );
  if (!input.title?.trim()) throw new Error('validation.required');
  if (!employeeById[input.assigneeId]) throw new Error('validation.required');
  if (!priorities.includes(input.priority)) throw new Error('validation.required');
  if (!isDate(input.plannedStart) || !isDate(input.due)) throw new Error('validation.date');
  if (input.due.slice(0, 10) < input.plannedStart.slice(0, 10)) throw new Error('opsForms.task.err.dates');
  const phases = projects.find((p) => p.id === task.projectId)?.phases ?? [];
  if (input.phaseId && !phases.some((x) => x.id === input.phaseId)) throw new Error('opsForms.task.err.phase');
  const sameProject = (row: { projectId: string } | undefined) => row?.projectId === task.projectId;
  const link = <T extends { id: string; projectId: string }>(rows: T[], value?: string) => {
    if (!value) return undefined;
    if (!sameProject(rows.find((r) => r.id === value))) throw new Error('opsForms.task.err.link');
    return value;
  };
  const title = input.title.trim();
  Object.assign(task, {
    title: task.title.en === title || task.title.ar === title ? task.title : { en: title, ar: title },
    ...(input.phaseId === undefined ? {} : { phaseId: input.phaseId || undefined }),
    assigneeId: input.assigneeId,
    priority: input.priority,
    plannedStart: new Date(input.plannedStart).toISOString(),
    due: new Date(input.due).toISOString(),
    plannedFinish: task.plannedFinish ?? new Date(input.due).toISOString(),
    materialRequestId: link(materialRequests, input.materialRequestId),
    purchaseRequestId: link(purchaseRequests, input.purchaseRequestId),
    purchaseOrderId: link(purchaseOrders, input.purchaseOrderId)
  });
  return task;
}

export interface SnagUpdate {
  title: string;
  location: string;
  severity: TicketPriority;
  status: IssueStatus;
  assigneeId: string;
}

export function updateSnag(id: string, input: SnagUpdate): Snag {
  const snag = must(
    snags.find((s) => s.id === id),
    'Snag'
  );
  if (!input.title?.trim() || !input.location?.trim()) throw new Error('validation.required');
  if (!priorities.includes(input.severity)) throw new Error('validation.required');
  if (!['open', 'inProgress', 'resolved'].includes(input.status)) throw new Error('validation.required');
  if (!employeeById[input.assigneeId]) throw new Error('validation.required');
  const title = input.title.trim();
  const location = input.location.trim();
  Object.assign(snag, {
    title: snag.title.en === title || snag.title.ar === title ? snag.title : { en: title, ar: title },
    location:
      snag.location.en === location || snag.location.ar === location ? snag.location : { en: location, ar: location },
    severity: input.severity,
    status: input.status,
    assigneeId: input.assigneeId
  });
  return snag;
}

/**
 * Adds a test to a checklist. A new test has no result yet, so a testing approval the Technical Manager already
 * gave goes back to pending: it did not cover this test.
 */
export function addCheckItem(id: string, input: { label: string; mandatory: boolean }, actorId: string) {
  const list = must(
    checklists.find((c) => c.id === id),
    'Checklist'
  );
  const label = input.label?.trim() ?? '';
  if (label.length < 3) throw new Error('opsForms.check.err.label');
  if (list.items.some((i) => i.label.en.toLowerCase() === label.toLowerCase() || i.label.ar === label))
    throw new Error('opsForms.check.err.duplicate');
  const project = projects.find((p) => p.id === list.projectId);
  if (project?.status === 'completed') throw new Error('opsForms.check.err.completed');
  list.items.push({
    id: `ci-${nextSerial()}`,
    label: { en: label, ar: label },
    state: 'pending',
    mandatory: Boolean(input.mandatory),
    history: [{ state: 'pending', at: now(), by: actorId }]
  });
  if (list.reviewStatus && list.reviewStatus !== 'pending') {
    checklists
      .filter((c) => c.projectId === list.projectId && c.kind === list.kind)
      .forEach((c) => Object.assign(c, { reviewStatus: 'pending', reviewedBy: undefined, reviewedAt: undefined }));
  }
  return list;
}
