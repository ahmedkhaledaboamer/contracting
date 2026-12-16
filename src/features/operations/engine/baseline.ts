import type { EarlyProcurement, MaterialLine, MaterialRequest, Project } from '../../../types/operations';
import type { RoleId } from '../../../types/domain';
import { nextSerial } from '../../engineUtils';
import { roleOfActor, now, projectOf, log, notify, projectLink } from './shared';
import { freezeSchedule } from './team';
import { baselineOf, baselineApproved } from '../../projects/baselineStatus';

export { baselineOf, baselineApproved, scheduleOpen } from '../../projects/baselineStatus';

/**
 * PRJ-02 (backend ProjectBaselineService): the planner submits the baseline, the Technical Manager approves it with a
 * note or rejects it with a reason, and only then is it frozen and material requested. Before that, an approved
 * early-procurement exception allows material within the items and value it states; it never releases site work.
 */
export const BASELINE_SUBMITTERS: RoleId[] = ['projectManager', 'ceo', 'gm'];
export const BASELINE_APPROVERS: RoleId[] = ['technicalManager', 'gm', 'ceo'];

function assertSubmitter(p: Project, actorId: string) {
  const role = roleOfActor(actorId);
  if (!role || !BASELINE_SUBMITTERS.includes(role) || (role === 'projectManager' && p.pmId !== actorId))
    throw new Error('projects.baseline.onlyPlanner');
}

function assertApprover(actorId: string) {
  const role = roleOfActor(actorId);
  if (!role || !BASELINE_APPROVERS.includes(role)) throw new Error('projects.baseline.onlyApprover');
}

export function submitBaseline(projectId: string, actorId: string, note?: string): Project {
  const p = projectOf(projectId);
  assertSubmitter(p, actorId);
  if (p.status === 'completed') throw new Error('opsForms.project.err.completed');
  const a = baselineOf(p);
  if (a.status !== 'draft' && a.status !== 'rejected')
    throw new Error(a.status === 'approved' ? 'projects.baseline.approved' : 'projects.baseline.submitted');
  if (p.phases.length === 0) throw new Error('projects.baseline.noPhases');
  const at = now();
  const text = note?.trim() || undefined;
  p.baselineApproval = {
    status: 'submitted',
    submittedBy: actorId,
    submittedAt: at,
    ...(text ? { note: text } : {}),
    history: [...a.history, { action: 'submitted', by: actorId, at, ...(text ? { note: text } : {}) }]
  };
  log(p, actorId, { en: 'submitted the baseline for approval', ar: 'قدّم خط الأساس للاعتماد' }, p.code, 'projects');
  notify(
    'approval',
    'technical',
    { en: `Baseline of ${p.code} needs approval`, ar: `خط أساس ${p.code} بانتظار الاعتماد` },
    p.title,
    projectLink(p.id, 'schedule')
  );
  return p;
}

/** The Technical Manager (or GM / CEO), never on what they submitted; approving freezes the schedule as planned. */
export function reviewBaseline(projectId: string, approve: boolean, actorId: string, comment?: string): Project {
  const p = projectOf(projectId);
  const a = baselineOf(p);
  if (a.status !== 'submitted') throw new Error('projects.baseline.notSubmitted');
  assertApprover(actorId);
  if (a.submittedBy === actorId) throw new Error('projects.baseline.ownSubmission');
  const note = comment?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('projects.baseline.reasonRequired');
  const at = now();
  const status = approve ? 'approved' : 'rejected';
  p.baselineApproval = {
    ...a,
    status,
    decidedBy: actorId,
    decidedAt: at,
    ...(note ? { decisionNote: note } : {}),
    history: [...a.history, { action: status, by: actorId, at, ...(note ? { note } : {}) }]
  };
  if (approve) freezeSchedule(p);
  log(
    p,
    actorId,
    approve
      ? { en: 'approved the baseline', ar: 'اعتمد خط الأساس' }
      : { en: 'rejected the baseline', ar: 'رفض خط الأساس' },
    p.code,
    'technical'
  );
  notify(
    'approval',
    'projects',
    approve
      ? { en: `Baseline of ${p.code} approved`, ar: `اعتُمد خط أساس ${p.code}` }
      : { en: `Baseline of ${p.code} rejected`, ar: `رُفض خط أساس ${p.code}` },
    note ? { en: note, ar: note } : p.title,
    projectLink(p.id, 'schedule'),
    a.submittedBy ?? p.pmId
  );
  return p;
}

export interface EarlyProcurementInput {
  reason: string;
  items: { model: string; qty: number }[];
  limit?: number;
}

/** Material needed before the baseline is approved: BOQ items and quantities, an optional value limit, and why. */
export function requestEarlyProcurement(projectId: string, input: EarlyProcurementInput, actorId: string): Project {
  const p = projectOf(projectId);
  assertSubmitter(p, actorId);
  if (p.status === 'completed' || p.status === 'onHold') throw new Error('proc.mr.err.projectInactive');
  if (baselineApproved(p)) throw new Error('projects.early.notNeeded');
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 3) throw new Error('projects.early.reasonRequired');
  if (!input.items?.length) throw new Error('projects.early.notOnBoq');
  const items = new Map<string, { model: string; qty: number }>();
  for (const item of input.items) {
    const key = item.model.trim().toLowerCase();
    const boq = p.boqItems.find((b) => b.model.toLowerCase() === key);
    if (!boq) throw new Error('projects.early.notOnBoq');
    if (!Number.isInteger(item.qty) || item.qty < 1) throw new Error('validation.min');
    items.set(key, { model: boq.model, qty: (items.get(key)?.qty ?? 0) + item.qty });
  }
  const limit = Number(input.limit ?? 0);
  const exception: EarlyProcurement = {
    id: `epx-${nextSerial()}`,
    reason,
    items: [...items.values()],
    ...(limit > 0 ? { limit: Math.round(limit * 100) / 100 } : {}),
    status: 'pending',
    requestedBy: actorId,
    requestedAt: now()
  };
  p.earlyProcurement = [exception, ...(p.earlyProcurement ?? [])];
  log(p, actorId, { en: 'asked for early procurement', ar: 'طلب شراءً مبكرًا' }, p.code, 'projects');
  notify(
    'approval',
    'technical',
    { en: `Early procurement on ${p.code} needs approval`, ar: `الشراء المبكر في ${p.code} بانتظار الاعتماد` },
    { en: reason, ar: reason },
    projectLink(p.id, 'schedule')
  );
  return p;
}

export function reviewEarlyProcurement(
  projectId: string,
  exceptionId: string,
  approve: boolean,
  actorId: string,
  comment?: string
): Project {
  const p = projectOf(projectId);
  const e = p.earlyProcurement?.find((x) => x.id === exceptionId);
  if (!e) throw new Error('common.notFound');
  if (e.status !== 'pending') throw new Error('projects.early.decided');
  assertApprover(actorId);
  if (e.requestedBy === actorId) throw new Error('projects.baseline.ownSubmission');
  const note = comment?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('projects.baseline.reasonRequired');
  Object.assign(e, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: now(),
    ...(note ? { note } : {})
  });
  log(
    p,
    actorId,
    approve
      ? { en: 'approved early procurement', ar: 'اعتمد الشراء المبكر' }
      : { en: 'rejected early procurement', ar: 'رفض الشراء المبكر' },
    p.code,
    'technical'
  );
  notify(
    'approval',
    'projects',
    approve
      ? { en: `Early procurement on ${p.code} approved`, ar: `اعتُمد الشراء المبكر في ${p.code}` }
      : { en: `Early procurement on ${p.code} rejected`, ar: `رُفض الشراء المبكر في ${p.code}` },
    { en: note || e.reason, ar: note || e.reason },
    projectLink(p.id, 'schedule'),
    e.requestedBy
  );
  return p;
}

/**
 * Before a material request: none until the baseline is approved, except within one approved early-procurement
 * exception (every line one of its items; quantities and value, with the requests already under it, within what it
 * allows). Returns the exception the request falls under; undefined once the baseline is approved.
 */
export function assertMaterialAllowed(
  p: Project,
  lines: Pick<MaterialLine, 'model' | 'qty' | 'unitCost'>[],
  requests: MaterialRequest[]
): string | undefined {
  if (baselineApproved(p)) return undefined;
  const approved = (p.earlyProcurement ?? []).filter((e) => e.status === 'approved');
  if (approved.length === 0) throw new Error('proc.mr.err.baselinePending');
  const key = (m: string) => m.trim().toLowerCase();
  for (const e of approved) {
    const earlier = requests
      .filter((m) => m.earlyExceptionId === e.id && m.status !== 'rejected' && m.status !== 'cancelled')
      .flatMap((m) => m.lines);
    const all = [...earlier, ...lines];
    const allowed = new Map(e.items.map((i) => [key(i.model), i.qty]));
    const asked = new Map<string, number>();
    all.forEach((l) => asked.set(key(l.model), (asked.get(key(l.model)) ?? 0) + l.qty));
    const fits =
      lines.every((l) => allowed.has(key(l.model))) &&
      [...asked].every(([model, qty]) => !allowed.has(model) || qty <= (allowed.get(model) ?? 0));
    const value = all.reduce((s, l) => s + l.qty * (l.unitCost ?? 0), 0);
    if (fits && (e.limit === undefined || value <= e.limit + 0.005)) return e.id;
  }
  throw new Error('proc.mr.err.outsideException');
}
