/**
 * Technical reports: failed tests and technical progress. Pure functions over the project, task and checklist lists,
 * so the page and the unit tests share one set of numbers.
 */
import type { Health, L, SystemId } from '../../types/domain';
import type {
  Checklist,
  DelayCause,
  Project,
  ProjectStatus,
  ProgressSubmission,
  TechTask
} from '../../types/operations';
import { projectProgress } from '../../utils/projects';
import { daysBetween, finishVariance, isDelayed, plannedFinishOf, startVariance } from '../projects/delays';
import { average } from '../presales/reports';

/* ---------- Failed tests ---------- */

/** `open`: the last result is still a fail · `retest`: reset to pending, waiting for a retest · `passed`: retested and passed. */
export type FailedTestStatus = 'open' | 'retest' | 'passed';

export interface FailedTestRow {
  id: string;
  /** `testing` and `qc` are checklist items; `review` is the Technical Manager's rejection of a project's QC results. */
  source: 'testing' | 'qc' | 'review';
  checklistId: string;
  checklistCode: string;
  projectId: string;
  system: SystemId;
  label?: L;
  /** The rejection reason, for a review row. */
  reason?: string;
  mandatory: boolean;
  failedAt: string;
  recordedBy: string;
  status: FailedTestStatus;
  /** When the retest passed. */
  passedAt?: string;
  /** Failed → passed, or failed → today while not passed. */
  daysOpen: number;
  /** A mandatory testing item that has not passed, or a QC rejection: either one stops completion and handover. */
  blocksCompletion: boolean;
}

export function failedTests(lists: Checklist[], now: Date = new Date()): FailedTestRow[] {
  const today = now.toISOString();
  const rows: FailedTestRow[] = lists.flatMap((list) =>
    list.items.flatMap((item): FailedTestRow[] => {
      const history = item.history ?? [];
      const lastFail = history.map((h) => h.state).lastIndexOf('fail');
      // Items recorded before results were logged only show their current state.
      if (lastFail === -1 && item.state !== 'fail') return [];
      const fail = lastFail === -1 ? { at: list.date, by: list.inspectorId } : history[lastFail];
      const status: FailedTestStatus = item.state === 'fail' ? 'open' : item.state === 'pass' ? 'passed' : 'retest';
      const passedAt =
        status === 'passed' ? history.slice(lastFail + 1).find((h) => h.state === 'pass')?.at : undefined;
      return [
        {
          id: `${list.id}:${item.id}`,
          source: list.kind,
          checklistId: list.id,
          checklistCode: list.code,
          projectId: list.projectId,
          system: list.system,
          label: item.label,
          mandatory: item.mandatory,
          failedAt: fail.at,
          recordedBy: fail.by ?? list.inspectorId,
          status,
          passedAt,
          daysOpen: Math.max(0, daysBetween(fail.at, passedAt ?? today)),
          blocksCompletion: list.kind === 'testing' && item.mandatory && item.state !== 'pass'
        }
      ];
    })
  );
  // A QC rejection covers all of a project's testing checklists: one row per project.
  const reviewed = new Set<string>();
  lists
    .filter((list) => list.kind === 'testing' && list.reviewStatus === 'rejected')
    .forEach((list) => {
      if (reviewed.has(list.projectId)) return;
      reviewed.add(list.projectId);
      const at = list.reviewedAt ?? list.date;
      rows.push({
        id: `review:${list.projectId}`,
        source: 'review',
        checklistId: list.id,
        checklistCode: list.code,
        projectId: list.projectId,
        system: list.system,
        reason: list.rejectionReason,
        mandatory: true,
        failedAt: at,
        recordedBy: list.reviewedBy ?? list.inspectorId,
        status: 'open',
        daysOpen: Math.max(0, daysBetween(at, today)),
        blocksCompletion: true
      });
    });
  return rows;
}

export interface FailedTestCount {
  key: string;
  total: number;
  open: number;
  blocking: number;
}

/** Failed tests grouped by project id or by system. `open` counts anything not yet passed. */
export function countFailedBy(rows: FailedTestRow[], by: 'projectId' | 'system'): FailedTestCount[] {
  const groups = new Map<string, FailedTestCount>();
  rows.forEach((r) => {
    const key = r[by];
    const g = groups.get(key) ?? { key, total: 0, open: 0, blocking: 0 };
    g.total += 1;
    if (r.status !== 'passed') g.open += 1;
    if (r.blocksCompletion) g.blocking += 1;
    groups.set(key, g);
  });
  return [...groups.values()].sort((a, b) => b.open - a.open || b.total - a.total);
}

/* ---------- Technical progress ---------- */

/** Latest submission for an area with the given status. */
function latest(subs: ProgressSubmission[], areaId: string, status: ProgressSubmission['status']) {
  return subs
    .filter((s) => s.areaId === areaId && s.status === status)
    .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0];
}

/**
 * Progress if every pending report were approved: each area takes its newest pending report when it is newer than
 * the approved one.
 */
export function projectedProgress(p: Pick<Project, 'areas' | 'progressSubmissions'>): number {
  if (!p.areas.length) return 0;
  const values = p.areas.map((area) => {
    const approved = latest(p.progressSubmissions, area.id, 'approved');
    const pending = latest(p.progressSubmissions, area.id, 'pending');
    if (pending && (!approved || pending.reportedAt >= approved.reportedAt)) return pending.reportedPercent;
    return approved?.reportedPercent ?? 0;
  });
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}

export interface QtyProgress {
  boqQty: number;
  executedQty: number;
  pendingQty: number;
}

/** BOQ quantities against approved (and pending) executed quantities, optionally for one system. */
export function executedQuantities(
  p: Pick<Project, 'boqItems' | 'progressSubmissions'>,
  system?: SystemId
): QtyProgress {
  const items = p.boqItems.filter((b) => !system || b.system === system);
  const ids = new Set(items.map((b) => b.id));
  const sum = (status: ProgressSubmission['status']) =>
    p.progressSubmissions
      .filter((s) => s.status === status && s.boqItemId && ids.has(s.boqItemId))
      .reduce((total, s) => total + (s.executedQty ?? 0), 0);
  return { boqQty: items.reduce((s, b) => s + b.qty, 0), executedQty: sum('approved'), pendingQty: sum('pending') };
}

export interface ProgressRow extends QtyProgress {
  projectId: string;
  code: string;
  title: L;
  clientId: string;
  pmId: string;
  engineerId: string;
  status: ProjectStatus;
  health: Health;
  systems: SystemId[];
  approvedPercent: number;
  /** Percentage points that the reports waiting for the PM would add. */
  pendingPercent: number;
  pendingReports: number;
  executedPct?: number;
  tasksTotal: number;
  tasksDone: number;
  tasksOpen: number;
  /** Open and past the planned finish. */
  tasksOverdue: number;
  /** Finished late or open past the planned finish. */
  tasksLate: number;
  /** Average days late (+) or early (−) against the planned finish, for tasks with a variance. */
  avgFinishVariance?: number;
  avgStartVariance?: number;
  openDelays: number;
  delayCauses: DelayCause[];
  failedMandatory: number;
}

export function technicalProgress(
  projects: Project[],
  tasks: TechTask[],
  lists: Checklist[],
  now: Date = new Date()
): ProgressRow[] {
  const today = now.toISOString();
  return projects.map((p) => {
    const own = tasks.filter((x) => x.projectId === p.id);
    const open = own.filter((x) => x.status !== 'done');
    const delays = (p.delayRecords ?? []).filter((d) => d.status !== 'resolved');
    const qty = executedQuantities(p);
    const approvedPercent = projectProgress(p);
    return {
      projectId: p.id,
      code: p.code,
      title: p.title,
      clientId: p.clientId,
      pmId: p.pmId,
      engineerId: p.engineerId,
      status: p.status,
      health: p.health,
      systems: p.systems,
      approvedPercent,
      pendingPercent: Math.max(0, projectedProgress(p) - approvedPercent),
      pendingReports: p.progressSubmissions.filter((s) => s.status === 'pending').length,
      ...qty,
      executedPct: qty.boqQty > 0 ? (qty.executedQty / qty.boqQty) * 100 : undefined,
      tasksTotal: own.length,
      tasksDone: own.length - open.length,
      tasksOpen: open.length,
      tasksOverdue: open.filter((x) => daysBetween(plannedFinishOf(x), today) > 0).length,
      tasksLate: own.filter((x) => isDelayed(x, now)).length,
      avgFinishVariance: average(own.map((x) => finishVariance(x, now)).filter((v): v is number => v !== undefined)),
      avgStartVariance: average(own.map((x) => startVariance(x)).filter((v): v is number => v !== undefined)),
      openDelays: delays.length,
      delayCauses: [...new Set(delays.map((d) => d.cause))],
      failedMandatory: lists
        .filter((c) => c.projectId === p.id && c.kind === 'testing')
        .flatMap((c) => c.items)
        .filter((i) => i.mandatory && i.state === 'fail').length
    };
  });
}

export interface SystemProgressRow extends QtyProgress {
  id: string;
  projectId: string;
  code: string;
  system: SystemId;
  areas: number;
  approvedPercent: number;
  executedPct?: number;
}

/** One row per project and system: approved area progress and executed quantities. */
export function progressBySystem(projects: Project[]): SystemProgressRow[] {
  return projects.flatMap((p) =>
    p.systems.map((system) => {
      const areas = p.areas.filter((a) => a.system === system);
      const qty = executedQuantities(p, system);
      return {
        id: `${p.id}:${system}`,
        projectId: p.id,
        code: p.code,
        system,
        areas: areas.length,
        approvedPercent: areas.length ? projectProgress({ ...p, areas }) : 0,
        ...qty,
        executedPct: qty.boqQty > 0 ? (qty.executedQty / qty.boqQty) * 100 : undefined
      };
    })
  );
}
