import type { L, NotificationType, DeptId, WorkflowCase } from '../../../types/domain';
import type { ProjectStatus, Project, WarehouseId } from '../../../types/operations';
import { materialRequests, purchaseOrders, purchaseRequests, rfqs } from '../../../data/procurement';
import { clientById } from '../../../data/clients';
import { inventory } from '../../../data/inventory';
import { projects } from '../../../data/projects';
import { nextCode } from '../../../data/settings';
import { warehouses } from '../../../data/suppliers';
import { procurementDecisionBlocker } from '../../procurement/approval';
import { workflowCases } from '../../../data/workflows';
import { workflowSteps } from '../../../config/workflowSteps';
import { store } from '../../../store';
import { pushNotification } from '../../../store/notificationsSlice';
import { must, nextSerial } from '../../engineUtils';
import { roleOfUser } from '../../../lib/permissions';

/**
 * Phase 2 operations chain:
 * Project → Material Request → Purchase Request → RFQ → Comparison → PO → Stock In → Allocation → Cost posting.
 * Screens, the Workflow Tracker and the seed data all go through these functions.
 */

export const STEP = {
  materials: 7,
  purchase: 8,
  payment: 9,
  execution: 10,
  followup: 11,
  testing: 12,
  handover: 13,
  amc: 14
} as const;
export const DAY = 86_400_000;

export const statusNames: Record<ProjectStatus, L> = {
  planning: { en: 'Planning', ar: 'تخطيط' },
  execution: { en: 'Execution', ar: 'تنفيذ' },
  testing: { en: 'Testing', ar: 'اختبار' },
  handover: { en: 'Handover', ar: 'تسليم' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  onHold: { en: 'On hold', ar: 'معلّق' }
};

export let seeding = false;
export let clock: string | null = null;
export const now = () => clock ?? new Date().toISOString();
/** The seed run (./seed) flips these; ES imports are read-only, so it goes through the setters. */
export const setSeeding = (on: boolean) => {
  seeding = on;
};
export const setClock = (at: string | null) => {
  clock = at;
};

export const projectOf = (id: string): Project =>
  must(
    projects.find((p) => p.id === id),
    'Project'
  );
export const mrOf = (id: string) =>
  must(
    materialRequests.find((m) => m.id === id),
    'Material request'
  );
export const poOf = (id: string) =>
  must(
    purchaseOrders.find((p) => p.id === id),
    'Purchase order'
  );
export const prOf = (id: string) =>
  must(
    purchaseRequests.find((p) => p.id === id),
    'Purchase request'
  );
export const roleOfActor = (actorId: string) => roleOfUser(actorId);

/** Segregation of duties for every procurement decision: an approver role, never on their own request. */
export function assertProcurementDecision(actorId: string, requestedBy?: string) {
  const blocked = procurementDecisionBlocker(roleOfActor(actorId), actorId, requestedBy);
  if (blocked) throw new Error(blocked);
}

/**
 * B14: the project's main store: the open store serving its client's city (Store › Warehouses), else the default one.
 * Read from the warehouses, never written in code; a closed store serves nobody.
 */
export function warehouseFor(p: Pick<Project, 'clientId'>): WarehouseId {
  const cityId = clientById[p.clientId]?.cityId ?? '';
  const open = warehouses.filter((w) => w.active !== false).sort((a, b) => a.id.localeCompare(b.id));
  const w = open.find((x) => x.cities?.includes(cityId)) ?? open.find((x) => x.isDefault) ?? open[0];
  if (!w) throw new Error('store.wh.err.none');
  return w.id;
}

export const rfqOf = (id: string) =>
  must(
    rfqs.find((r) => r.id === id),
    'RFQ'
  );

/** `link` opens the record the notification is about; `recipientId` addresses one person instead of the department. */
export function notify(type: NotificationType, dept: DeptId, title: L, body: L, link: string, recipientId?: string) {
  if (seeding) return;
  store.dispatch(
    pushNotification({
      id: `n-${nextSerial()}`,
      type,
      dept,
      title,
      body,
      link,
      ...(recipientId ? { recipientId } : {}),
      time: now(),
      read: false
    })
  );
}

export const enc = encodeURIComponent;
export const projectLink = (id: string, tab?: string) => `/projects/${enc(id)}${tab ? `?tab=${tab}` : ''}`;
/** Opens the request's or order's details (`?open=` takes the code or the id). */
export const purchaseRequestLink = (code: string) => `/procurement/requests?open=${enc(code)}`;
export const purchaseOrderLink = (code: string) => `/procurement/orders?open=${enc(code)}`;

export function log(p: Project, actorId: string, action: L, target: string, dept: Project['events'][number]['dept']) {
  p.events.unshift({ id: `ev-${nextSerial()}`, actorId, action, target, time: now(), dept });
}

/* ---------- workflow case ---------- */

export function caseOf(p: Project): WorkflowCase | undefined {
  return p.caseId ? workflowCases.find((c) => c.id === p.caseId) : undefined;
}

export function activeIndex(wf: WorkflowCase): number {
  return wf.steps.findIndex((s) => s.status === 'active' || s.status === 'blocked');
}

/** Moves a case forward to a step, never backward, with the given record code on it. */
export function moveCase(p: Project, index: number, record?: string) {
  const wf = caseOf(p);
  if (!wf || seeding) return;
  const current = activeIndex(wf);
  if (current === -1 || current > index) return;
  const time = now();
  wf.steps = wf.steps.map((s, i) => {
    if (i < index)
      return {
        ...s,
        status: 'done',
        date: s.status === 'done' ? s.date : time,
        recordCode: s.recordCode ?? nextCode(workflowSteps[i].sequence),
        note: undefined
      };
    if (i === index)
      return {
        ...s,
        status: 'active',
        date: time,
        recordCode: record ?? s.recordCode ?? nextCode(workflowSteps[i].sequence),
        note: undefined
      };
    return s;
  });
  wf.health = p.health;
}

/** Moves a case only when it is sitting on the expected step. */
export function moveCaseTo(p: Project, index: number, from: number, record?: string) {
  const wf = caseOf(p);
  if (wf && activeIndex(wf) === from) moveCase(p, index, record);
}

/** Closes the final step: the case has reached its AMC contract. */
export function finishCase(p: Project, record: string) {
  const wf = caseOf(p);
  if (!wf || seeding) return;
  const time = now();
  wf.steps = wf.steps.map((s, i) =>
    s.status === 'done'
      ? s
      : { ...s, status: 'done', date: time, recordCode: i === wf.steps.length - 1 ? record : s.recordCode }
  );
}

/** Every live order of a material request is fully delivered. */
export const fullyDelivered = (mrId: string) =>
  purchaseOrders.every(
    (o) => o.mrId !== mrId || o.status === 'rejected' || o.status === 'cancelled' || o.delivery === 'delivered'
  );

/* ---------- Stock In → Allocation → Cost ---------- */

// B13: a model matches whatever its case (as the backend).
export const itemByModel = (model: string) =>
  inventory.find((i) => i.model.toLowerCase() === model.trim().toLowerCase());
