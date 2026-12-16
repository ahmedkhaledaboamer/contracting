import type { L } from '../../../types/domain';
import {
  type ProjectDocumentType,
  isProjectDocumentType,
  PROJECT_DOCUMENT_MAX_BYTES,
  sameDocumentTitle
} from '../../../config/projectDocuments';
import type {
  ProjectStatus,
  Project,
  CoordinationLog,
  ProjectIssue,
  IssueStatus,
  ProjectDocument,
  TechTask,
  TaskStatus,
  DelayCause,
  DelayStatus,
  DelayRecord,
  SiteReport,
  Checklist,
  Snag,
  SiteVisit
} from '../../../types/operations';
import { techTasks, siteReports, checklists, snags, siteVisits } from '../../../data/projects';
import { nextCode } from '../../../data/settings';
import { reviewed } from '../../service/visitRules';
import { testingTemplates } from '../../../data/team';
import { nextSerial, must } from '../../engineUtils';
import { roles } from '../../../lib/permissions';
import { projectOf, now, log, statusNames, moveCase, STEP, roleOfActor, notify, enc } from './shared';
import { assertTeamApproved } from './team';
import { baselineApproved } from '../../projects/baselineStatus';
import { assertTestsPassed } from './progress';

const statusSteps: ProjectStatus[] = ['planning', 'execution', 'testing', 'handover'];

export function setProjectStatus(projectId: string, status: ProjectStatus, actorId: string, reason?: string): Project {
  const p = projectOf(projectId);
  // PRJ-02: one step ahead at a time (back, or on hold, at any point); a completed project is closed.
  if (p.status === 'completed' && status !== 'completed') throw new Error('projects.blocked.closed');
  // PRJ-03: once work started it never returns to planning: dates change through an approved schedule change.
  const pausedInPlanning = p.status === 'onHold' && p.hold?.from === 'planning';
  if (status === 'planning' && p.status !== 'planning' && !pausedInPlanning && p.scheduleBaseline)
    throw new Error('projects.blocked.backToPlanning');
  // A project on hold resumes at the step it stopped at.
  if (p.status === 'onHold' && status !== 'onHold' && p.hold?.from && status !== p.hold.from)
    throw new Error('projects.blocked.skipStep');
  const [from, to] = [statusSteps.indexOf(p.status), statusSteps.indexOf(status)];
  if (from >= 0 && to > from + 1) throw new Error('projects.blocked.skipStep');
  const why = reason?.trim() ?? '';
  if ((status === 'onHold' || p.status === 'onHold') && status !== p.status && why.length < 3)
    throw new Error('projects.blocked.holdReason');
  if (status === 'execution' || status === 'testing' || status === 'handover') {
    assertTeamApproved(p);
    // PRJ-02: no work is released before the Technical Manager approved the baseline.
    if (!baselineApproved(p)) throw new Error('projects.blocked.baselinePending');
  }
  if (status === 'completed') {
    assertTestsPassed(projectId);
    // Completed only with the handover certificate the customer signed on the public link.
    if (!p.handover?.signedAt) throw new Error('projects.blocked.handoverCertificate');
  }
  if (status === 'onHold' && p.status !== 'onHold') p.hold = { from: p.status, reason: why, by: actorId, at: now() };
  else if (p.status === 'onHold' && status !== 'onHold')
    p.hold = {
      ...(p.hold ?? { from: status, reason: '', by: actorId, at: now() }),
      resumedBy: actorId,
      resumedAt: now(),
      resumeReason: why
    };
  p.status = status;
  log(
    p,
    actorId,
    { en: `changed status to ${statusNames[status].en}`, ar: `غيّر الحالة إلى ${statusNames[status].ar}` },
    p.code,
    'projects'
  );
  if (status === 'execution') moveCase(p, STEP.execution);
  if (status === 'testing') moveCase(p, STEP.testing);
  if (status === 'handover') moveCase(p, STEP.handover);
  return p;
}

export function addLog(projectId: string, entry: Omit<CoordinationLog, 'id'>) {
  projectOf(projectId).logs.unshift({ ...entry, id: `log-${nextSerial()}` });
}

export function addIssue(projectId: string, entry: Omit<ProjectIssue, 'id' | 'code'>) {
  const n = nextSerial();
  projectOf(projectId).issues.unshift({
    ...entry,
    id: `is-${n}`,
    code: nextCode(entry.kind === 'issue' ? 'projectIssue' : 'risk')
  });
}

export function setIssueStatus(projectId: string, id: string, status: IssueStatus) {
  must(
    projectOf(projectId).issues.find((x) => x.id === id),
    'Issue'
  ).status = status;
}

export interface NewProjectDocument {
  type: ProjectDocumentType;
  title: string;
  /** The date on the document (yyyy-mm-dd). */
  documentDate: string;
  notes?: string;
  file: { name: string; type: string; size: number; url: string };
}

/**
 * Stores a project document with its file. A document whose title is already on the project is a new revision
 * of it: its version is one more than the latest, and the earlier revisions stay in its history.
 */
export function addDocument(projectId: string, input: NewProjectDocument, by: string): ProjectDocument {
  const project = projectOf(projectId);
  if (!isProjectDocumentType(input.type)) throw new Error('opsForms.doc.blocked.type');
  const title = input.title?.trim().replace(/\s+/g, ' ') ?? '';
  if (title.length < 2 || title.length > 120) throw new Error('opsForms.doc.blocked.title');
  if (!input.documentDate || Number.isNaN(new Date(input.documentDate).getTime()))
    throw new Error('opsForms.doc.blocked.date');
  const file = input.file;
  if (!file?.name?.trim() || !file.url) throw new Error('opsForms.doc.blocked.file');
  if (!(file.size > 0) || file.size > PROJECT_DOCUMENT_MAX_BYTES) throw new Error('opsForms.doc.blocked.size');
  const earlier = project.documents.filter((d) => sameDocumentTitle(d.title, title));
  const doc: ProjectDocument = {
    id: `doc-${nextSerial()}`,
    name: file.name.trim(),
    type: input.type,
    title: earlier[0]?.title ?? title,
    version: earlier.reduce((max, d) => Math.max(max, d.version), 0) + 1,
    by,
    date: now(),
    documentDate: input.documentDate,
    notes: input.notes?.trim() || undefined,
    file: { type: file.type || 'application/octet-stream', size: file.size, url: file.url }
  };
  project.documents.unshift(doc);
  return doc;
}

/**
 * Records the customer's signature on the handover certificate and completes the project.
 * Only the customer's public handover link calls this (`signHandoverByToken` in the portal engine):
 * staff send the link, they never sign on the customer's behalf.
 */
export function signHandover(
  projectId: string,
  signedBy: string,
  warrantyStart: string,
  warrantyMonths: number,
  actorId: string,
  /** The portal texts the customer had accepted, kept on the certificate. */
  consent: NonNullable<Project['handover']>['consent'] = []
): Project {
  const p = projectOf(projectId);
  assertTestsPassed(projectId);
  p.handover = {
    certificateCode: nextCode('handover'),
    warrantyStart,
    warrantyMonths,
    signedBy,
    signedAt: now(),
    ...(consent?.length ? { consent } : {})
  };
  p.status = 'completed';
  p.areas.forEach((a) => {
    a.percent = 100;
  });
  p.phases.forEach((ph) => {
    ph.progress = 100;
  });
  p.milestones.forEach((m) => {
    m.done = true;
  });
  p.health = 'onTrack';
  log(p, actorId, { en: 'handed over the project', ar: 'سلّم المشروع' }, p.handover.certificateCode, 'projects');
  moveCase(p, STEP.amc);
  return p;
}

/* ---------- technical ---------- */

export function createTask(input: Omit<TechTask, 'id' | 'code'>): TechTask {
  const project = projectOf(input.projectId);
  assertTeamApproved(project);
  if (input.phaseId && !project.phases.some((x) => x.id === input.phaseId)) throw new Error('opsForms.task.err.phase');
  const n = nextSerial();
  const task = { plannedFinish: input.due, ...input, id: `tk-${n}`, code: nextCode('task') };
  techTasks.unshift(task);
  return task;
}

/** Moving a task records the actual dates: started when work begins, finished when it is done. */
export function moveTask(id: string, status: TaskStatus) {
  const task = must(
    techTasks.find((x) => x.id === id),
    'Task'
  );
  if (status !== 'todo') assertTeamApproved(projectOf(task.projectId));
  task.status = status;
  if (status !== 'todo' && !task.actualStart) task.actualStart = now();
  if (status === 'done') task.actualFinish ??= now();
  else task.actualFinish = undefined;
}

/* ---------- delay records ---------- */

export interface DelayRecordInput {
  cause: DelayCause;
  detail: string;
  ownerId: string;
  correctiveAction: string;
  targetDate: string;
  status: DelayStatus;
  materialRequestId?: string;
  purchaseOrderId?: string;
}

const DELAY_EDITORS = ['projectManager', 'technicalManager', 'ceo', 'gm'];

/** The PM (or Technical Manager) records why a task is late and how it recovers; one record per task. */
export function setDelayRecord(taskId: string, input: DelayRecordInput, actorId: string): DelayRecord {
  if (!DELAY_EDITORS.includes(roleOfActor(actorId) ?? '')) throw new Error('projects.delay.onlyPm');
  const task = must(
    techTasks.find((x) => x.id === taskId),
    'Task'
  );
  const p = projectOf(task.projectId);
  if (!input.detail?.trim() || !input.correctiveAction?.trim() || !input.ownerId || !input.targetDate)
    throw new Error('projects.delay.incomplete');
  const text = (v: string): L => ({ en: v.trim(), ar: v.trim() });
  const at = now();
  p.delayRecords ??= [];
  const fields = {
    cause: input.cause,
    detail: text(input.detail),
    ownerId: input.ownerId,
    correctiveAction: text(input.correctiveAction),
    targetDate: input.targetDate,
    status: input.status,
    materialRequestId: input.materialRequestId || undefined,
    purchaseOrderId: input.purchaseOrderId || undefined,
    updatedAt: at
  };
  if (fields.materialRequestId) task.materialRequestId = fields.materialRequestId;
  if (fields.purchaseOrderId) task.purchaseOrderId = fields.purchaseOrderId;
  const existing = p.delayRecords.find((r) => r.taskId === taskId);
  const action = input.status === 'resolved' ? 'resolved' : existing ? 'updated' : 'created';
  if (existing) {
    Object.assign(existing, fields);
    existing.history.push({ action, by: actorId, at, level: existing.escalation });
    return existing;
  }
  const record: DelayRecord = {
    id: `dl-${nextSerial()}`,
    taskId,
    projectId: p.id,
    ...fields,
    escalation: 'projectManager',
    createdBy: actorId,
    createdAt: at,
    history: [{ action, by: actorId, at, level: 'projectManager' }]
  };
  p.delayRecords.unshift(record);
  log(p, actorId, { en: 'recorded a task delay', ar: 'سجّل تأخر مهمة' }, task.code, 'projects');
  return record;
}

/** SRV-02: the Project or Technical Manager approves a site report, or returns it with the reason; never one's own. */
export function reviewSiteReport(id: string, approve: boolean, actorId: string, reason?: string): SiteReport {
  const report = must(
    siteReports.find((x) => x.id === id),
    'Site report'
  );
  report.review = reviewed(report.review, report.authorId, approve, actorId, reason);
  return report;
}

export function addSiteReport(input: Omit<SiteReport, 'id' | 'code'>): SiteReport {
  assertTeamApproved(projectOf(input.projectId));
  const report: SiteReport = {
    ...input,
    id: `sr-${nextSerial()}`,
    code: nextCode('siteReport'),
    type: input.type ?? 'daily',
    review: { status: 'pending' }
  };
  siteReports.unshift(report);
  log(
    projectOf(input.projectId),
    input.authorId,
    { en: 'uploaded a site report', ar: 'رفع تقرير موقع' },
    report.code,
    'technical'
  );
  return report;
}

export function setCheckItem(id: string, itemId: string, state: Checklist['items'][number]['state'], actorId?: string) {
  const list = must(
    checklists.find((c) => c.id === id),
    'Checklist'
  );
  const item = must(
    list.items.find((i) => i.id === itemId),
    'Item'
  );
  if (item.state === state) return;
  item.state = state;
  item.history = [...(item.history ?? []), { state, at: now(), by: actorId }];
  // A failed test or QC check goes to the Technical Manager and opens that checklist.
  if (state === 'fail')
    notify(
      'overdue',
      'technical',
      { en: `Test failed on ${list.code}`, ar: `فشل اختبار في ${list.code}` },
      {
        en: `${item.label.en}${item.mandatory ? ' · mandatory' : ''}`,
        ar: `${item.label.ar}${item.mandatory ? ' · إلزامي' : ''}`
      },
      `/technical/testing?open=${enc(list.id)}`,
      roles.find((r) => r.id === 'technicalManager')?.userId
    );
  // New test results need a new QC review: an approval covers only the results it saw.
  if (list.kind === 'testing' && list.reviewStatus && list.reviewStatus !== 'pending') {
    checklists
      .filter((c) => c.projectId === list.projectId && c.kind === 'testing')
      .forEach((c) => Object.assign(c, { reviewStatus: 'pending', reviewedBy: undefined, reviewedAt: undefined }));
  }
}

export function addSnag(input: Omit<Snag, 'id' | 'code'>): Snag {
  const n = nextSerial();
  const snag = { ...input, id: `sn-${n}`, code: nextCode('snag') };
  snags.unshift(snag);
  return snag;
}

export function setSnagStatus(id: string, status: IssueStatus) {
  must(
    snags.find((s) => s.id === id),
    'Snag'
  ).status = status;
}

/** B13: one's own visit, or anyone's by the Technical Manager, Project Manager, CEO or GM (as the backend). */
function assertSelfOrManager(employeeId: string, actorId?: string) {
  if (!actorId || actorId === employeeId) return;
  const role = roleOfActor(actorId);
  if (role !== 'technicalManager' && role !== 'projectManager' && role !== 'ceo' && role !== 'gm')
    throw new Error('tech.field.correct.blocked.notYours');
}

export function checkIn(employeeId: string, projectId: string, actorId?: string) {
  assertSelfOrManager(employeeId, actorId);
  assertTeamApproved(projectOf(projectId));
  siteVisits.unshift({ employeeId, projectId, checkIn: now() });
}

export function checkOut(employeeId: string, actorId?: string) {
  assertSelfOrManager(employeeId, actorId);
  must(
    siteVisits.find((v) => v.employeeId === employeeId && !v.checkOut),
    'Visit'
  ).checkOut = now();
}

export interface VisitCorrection {
  employeeId: string;
  /** The recorded check-in that identifies the visit. */
  visitCheckIn: string;
  checkIn: string;
  checkOut: string;
  reason: string;
}

/** Longest believable site day; anything longer is a typo. */
const MAX_VISIT_HOURS = 16;

/**
 * Corrects the times of a site visit (a late check-in, a forgotten check-out), with a reason. The employee corrects
 * their own visit; the Technical Manager, Project Manager, CEO or GM correct anyone's. The replaced times are kept.
 */
export function correctSiteVisit(input: VisitCorrection, actorId: string): SiteVisit {
  const visit = must(
    siteVisits.find((v) => v.employeeId === input.employeeId && v.checkIn === input.visitCheckIn),
    'Visit'
  );
  const role = roleOfActor(actorId);
  const manager = role === 'technicalManager' || role === 'projectManager' || role === 'ceo' || role === 'gm';
  if (actorId !== input.employeeId && !manager) throw new Error('tech.field.correct.blocked.notYours');
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 3) throw new Error('tech.field.correct.blocked.reason');
  const start = new Date(input.checkIn).getTime();
  const end = new Date(input.checkOut).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) throw new Error('tech.field.correct.blocked.time');
  if (end <= start) throw new Error('tech.field.correct.blocked.order');
  if (end > Date.now()) throw new Error('tech.field.correct.blocked.future');
  if (end - start > MAX_VISIT_HOURS * 3_600_000) throw new Error('tech.field.correct.blocked.long');
  visit.corrections = [
    { at: now(), by: actorId, reason, checkIn: visit.checkIn, checkOut: visit.checkOut },
    ...(visit.corrections ?? [])
  ];
  visit.checkIn = new Date(start).toISOString();
  visit.checkOut = new Date(end).toISOString();
  return visit;
}

export function ensureTesting(p: Project) {
  p.systems.forEach((system) => {
    if (checklists.some((c) => c.projectId === p.id && c.kind === 'testing' && c.system === system)) return;
    const n = nextSerial();
    const id = `tc-${n}`;
    checklists.push({
      id,
      code: nextCode('testChecklist'),
      kind: 'testing',
      projectId: p.id,
      system,
      title: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' },
      inspectorId: 'emp-30',
      date: now(),
      reviewStatus: 'pending',
      items: testingTemplates[system].map((label, k) => ({
        id: `${id}-${k}`,
        label,
        state: 'pending',
        mandatory: true
      }))
    });
  });
}
