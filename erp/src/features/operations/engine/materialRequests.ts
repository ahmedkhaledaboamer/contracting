import type { SystemId, L } from '../../../types/domain';
import {
  type MaterialLine,
  type RequestPriority,
  type OverBoqReason,
  type SrfAnswer,
  type WarehouseId,
  type InventoryItem,
  type StockReservation,
  type Project,
  type MaterialRequest,
  type PurchaseRequest,
  shortageOf
} from '../../../types/operations';
import {
  stockReservations,
  purchaseRequests,
  materialRequests,
  stockReturns,
  allocations
} from '../../../data/procurement';
import { tickets, preventiveVisits } from '../../../data/finance';
import { catalog } from '../../../data/catalog';
import { inventory } from '../../../data/inventory';
import { nextCode, automationSettings } from '../../../data/settings';
import { auditSensitive } from '../../security/audit';
import { overBoq } from '../../procurement/boqCover';
import { wastePercentFor } from '../../procurement/waste';
import { materialRequestBlocker } from '../../procurement/approval';
import { answerSrfForms } from '../../procurement/srfForms';
import { nextSerial } from '../../engineUtils';
import {
  now,
  notify,
  purchaseRequestLink,
  enc,
  projectOf,
  seeding,
  log,
  itemByModel,
  mrOf,
  roleOfActor,
  warehouseFor,
  moveCase,
  STEP
} from './shared';
import { assertTeamApproved } from './team';
import { assertMaterialAllowed } from './baseline';

/* ---------- Project → Material Request → Purchase Request ---------- */

export interface MaterialRequestInput {
  projectId: string;
  requestedBy: string;
  neededBy: string;
  lines: MaterialLine[];
  priority?: RequestPriority;
  /** Required when it asks for more than the BOQ still needs. */
  note?: string;
  overReason?: OverBoqReason;
  /** SRF-03: the answers to each system's request form, per system and field key. */
  forms?: Partial<Record<SystemId, Record<string, SrfAnswer | undefined>>>;
}

/** Set aside for projects in a warehouse: still on hand, but nobody else's. */
export const reservedQty = (itemId: string, warehouseId: WarehouseId, poId?: string) =>
  stockReservations
    .filter(
      (r) => r.itemId === itemId && r.warehouseId === warehouseId && r.status === 'open' && (!poId || r.poId === poId)
    )
    .reduce((s, r) => s + r.qty, 0);

/** What anyone may still take: on hand and not reserved. */
export const availableQty = (item: InventoryItem, warehouseId: WarehouseId) =>
  Math.max(0, (item.stock[warehouseId] ?? 0) - reservedQty(item.id, warehouseId));

export function reserve(
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  for_: Pick<StockReservation, 'projectId' | 'mrId' | 'poId'>
) {
  if (qty > availableQty(item, warehouseId)) throw new Error('proc.stock.notEnough');
  stockReservations.push({
    id: `rsv-${nextSerial()}`,
    itemId: item.id,
    warehouseId,
    model: item.model,
    name: item.name,
    qty,
    status: 'open',
    ...for_
  });
}

/**
 * What a requested unit costs by our own records (the store, the project's BOQ, the catalogue), never what the
 * request says. Only material unknown to all three keeps the request's figure, as an estimate until it is quoted.
 */
function knownCost(p: Project | undefined, line: Pick<MaterialLine, 'model' | 'unitCost'>): number {
  const same = (x: { model: string }) => x.model.toLowerCase() === line.model.toLowerCase();
  return (inventory.find(same) ?? p?.boqItems.find(same) ?? catalog.find(same))?.unitCost ?? line.unitCost ?? 0;
}

/** The purchase request for what a material request is short of. */
export function raisePurchase(p: Pick<Project, 'id' | 'code' | 'currency'>, mr: MaterialRequest): PurchaseRequest {
  const pr: PurchaseRequest = {
    id: `pr-${nextSerial()}`,
    code: nextCode('purchaseRequest'),
    mrId: mr.id,
    projectId: p.id,
    status: 'pending',
    createdAt: now(),
    currency: p.currency,
    value: mr.lines.reduce((s, l) => s + shortageOf(l) * l.unitCost, 0),
    requestedBy: mr.requestedBy
  };
  purchaseRequests.unshift(pr);
  notify(
    'approval',
    'procurement',
    { en: `Purchase request ${pr.code} needs approval`, ar: `طلب الشراء ${pr.code} بانتظار الاعتماد` },
    { en: `${pr.code} created for ${p.code}`, ar: `تم إنشاء ${pr.code} للمشروع ${p.code}` },
    purchaseRequestLink(pr.code)
  );
  return pr;
}

const materialRequestLink = (id: string) => `/technical/material-requests?open=${enc(id)}`;

/**
 * Engineers ask for a project's material (SRF-01). Nothing moves yet: the request waits for approval. More than the
 * BOQ still needs, counting every earlier request, takes a reason and a higher approval.
 */
export function createMaterialRequest(input: MaterialRequestInput): { mr: MaterialRequest; pr?: PurchaseRequest } {
  if (input.lines.length === 0) throw new Error('No lines');
  const p = projectOf(input.projectId);
  // B10: never for a completed project or one on hold.
  if (!seeding && (p.status === 'completed' || p.status === 'onHold')) throw new Error('proc.mr.err.projectInactive');
  assertTeamApproved(p);
  const lines = input.lines.map((l) => ({
    ...l,
    inStock: undefined,
    unitCost: seeding ? l.unitCost : knownCost(p, l),
    boqItemId: p.boqItems.find((i) => i.model.toLowerCase() === l.model.toLowerCase())?.id
  }));
  // PRJ-02: only after the baseline is approved, or within an approved early-procurement exception.
  const exception = seeding ? undefined : assertMaterialAllowed(p, lines, materialRequests);
  const over =
    !seeding &&
    overBoq(p, lines, materialRequests, stockReturns, wastePercentFor(inventory, automationSettings.boqWastePercent));
  const note = input.note?.trim() ?? '';
  if (over && note.length < 3) throw new Error('proc.mr.err.overBoq');
  // SRF-03: the form of each system asked for, as it is now, with its answers.
  const forms = seeding ? [] : answerSrfForms([...new Set(lines.map((l) => l.system))], input.forms);
  const mr: MaterialRequest = {
    id: `mr-${nextSerial()}`,
    code: nextCode('materialRequest'),
    projectId: p.id,
    requestedBy: input.requestedBy,
    neededBy: input.neededBy,
    createdAt: now(),
    // The seeded history was approved long ago.
    status: seeding ? 'inProcurement' : 'pending',
    currency: p.currency,
    lines,
    priority: input.priority ?? 'normal',
    ...(note ? { note } : {}),
    ...(over ? { overBoq: true, overReason: input.overReason ?? 'other' } : {}),
    ...(forms.length ? { forms } : {}),
    ...(exception ? { earlyExceptionId: exception } : {})
  };
  materialRequests.unshift(mr);
  log(p, input.requestedBy, { en: 'requested materials', ar: 'طلب المواد' }, mr.code, 'technical');
  if (seeding) return { mr, pr: raisePurchase(p, mr) };
  const title: L = { en: `Material request ${mr.code} needs approval`, ar: `طلب المواد ${mr.code} بانتظار الاعتماد` };
  notify('approval', 'technical', title, { en: p.code, ar: p.code }, materialRequestLink(mr.id));
  if (p.pmId !== mr.requestedBy)
    notify('approval', 'projects', title, { en: p.code, ar: p.code }, materialRequestLink(mr.id), p.pmId);
  return { mr };
}

/** SRV-01: the ticket or the visit a parts request is for. */
export const serviceJob = (mr: Pick<MaterialRequest, 'ticketId' | 'visitId'>) =>
  (mr.ticketId ? tickets.find((x) => x.id === mr.ticketId) : undefined) ??
  (mr.visitId ? preventiveVisits.find((x) => x.id === mr.visitId) : undefined);

const serviceLink = (mr: MaterialRequest) =>
  mr.ticketId ? `/service/tickets?open=${enc(mr.ticketId)}` : `/service/preventive?open=${enc(mr.visitId ?? '')}`;

export interface ServicePartsInput {
  ticketId?: string;
  visitId?: string;
  neededBy: string;
  note?: string;
  lines: { system: SystemId; name: string; model: string; qty: number }[];
}

/** SRV-01: parts for a ticket or a visit wait for approval like any material, and belong to no project. */
export function requestServiceParts(input: ServicePartsInput, actorId: string): MaterialRequest {
  const lines = input.lines
    .filter((l) => l.name.trim() && l.model.trim() && l.qty >= 1)
    .map((l): MaterialLine => {
      const item = itemByModel(l.model.trim());
      const model = item?.model ?? l.model.trim();
      return {
        id: `ml-${nextSerial()}`,
        system: l.system,
        name: item?.name ?? { en: l.name.trim(), ar: l.name.trim() },
        brand: item?.brand ?? '',
        model,
        qty: l.qty,
        unitCost: knownCost(undefined, { model, unitCost: 0 })
      };
    });
  if (lines.length === 0) throw new Error('validation.required');
  const note = input.note?.trim();
  const mr: MaterialRequest = {
    id: `mr-${nextSerial()}`,
    code: nextCode('materialRequest'),
    projectId: '',
    ...(input.ticketId ? { ticketId: input.ticketId } : { visitId: input.visitId }),
    requestedBy: actorId,
    neededBy: input.neededBy,
    createdAt: now(),
    status: 'pending',
    currency: 'AED',
    lines,
    priority: 'normal',
    ...(note ? { note } : {})
  };
  materialRequests.unshift(mr);
  const job = serviceJob(mr);
  notify(
    'approval',
    'maintenance',
    { en: `Parts request ${mr.code} needs approval`, ar: `طلب قطع ${mr.code} بانتظار الاعتماد` },
    { en: job?.code ?? '', ar: job?.code ?? '' },
    serviceLink(mr)
  );
  return mr;
}

/**
 * The Project Manager (of his own project), Technical or management decide, never whoever asked. Approved, the store
 * sets aside what it holds in the project's main warehouse and the shortage goes to purchasing.
 */
export function decideMaterialRequest(
  id: string,
  approve: boolean,
  actorId: string,
  comment?: string
): MaterialRequest {
  const mr = mrOf(id);
  if (mr.status !== 'pending') throw new Error('proc.rules.alreadyDecided');
  const job = serviceJob(mr);
  const p = job ? undefined : projectOf(mr.projectId);
  const place = p ?? { id: '', code: job?.code ?? '', currency: mr.currency, clientId: job?.clientId ?? '' };
  const blocked = materialRequestBlocker(mr, p, roleOfActor(actorId), actorId, approve);
  if (blocked) throw new Error(blocked);
  const note = comment?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('validation.rejectReason');
  Object.assign(mr, { decidedBy: actorId, decidedAt: now(), ...(note ? { decisionNote: note } : {}) });
  if (approve) {
    const warehouseId = warehouseFor(place);
    mr.lines.forEach((l) => {
      const item = itemByModel(l.model);
      l.inStock = item ? Math.min(l.qty, availableQty(item, warehouseId)) : 0;
      if (item && l.inStock > 0) reserve(item, warehouseId, l.inStock, { projectId: place.id, mrId: mr.id });
    });
    const short = mr.lines.some((l) => shortageOf(l) > 0);
    mr.status = short ? 'inProcurement' : 'reserved';
    const pr = short ? raisePurchase(place, mr) : undefined;
    if (p) moveCase(p, STEP.purchase, pr?.code ?? mr.code);
    if (mr.lines.some((l) => (l.inStock ?? 0) > 0))
      notify(
        'stock',
        'procurement',
        { en: `${mr.code} is ready to issue`, ar: `${mr.code} جاهز للصرف` },
        { en: place.code, ar: place.code },
        '/store/allocations'
      );
  } else mr.status = 'rejected';
  auditSensitive(actorId, 'procurement', `${approve ? 'approved' : 'rejected'} a material request`, mr.code);
  notify(
    'approval',
    p ? 'technical' : 'maintenance',
    approve
      ? { en: `Material request ${mr.code} approved`, ar: `اعتُمد طلب المواد ${mr.code}` }
      : { en: `Material request ${mr.code} rejected`, ar: `رُفض طلب المواد ${mr.code}` },
    { en: note, ar: note },
    p ? materialRequestLink(mr.id) : serviceLink(mr),
    mr.requestedBy
  );
  return mr;
}

/**
 * Cancels a request before its shortage is ordered: what was set aside is free again and its purchase request ends.
 * What was already issued stays with the project.
 */
export function cancelMaterialRequest(id: string, reason: string, actorId: string): MaterialRequest {
  const mr = mrOf(id);
  // B13: a project's request or a service job's parts (as the backend).
  if ((!mr.projectId && !mr.ticketId && !mr.visitId) || !['pending', 'reserved', 'inProcurement'].includes(mr.status))
    throw new Error('proc.rules.alreadyDecided');
  if (reason.trim().length < 3) throw new Error('validation.rejectReason');
  const pr = purchaseRequests.find((x) => x.mrId === mr.id);
  // PRJ-05: nor once a line went into a consolidated purchase, which buys it for this project.
  if (pr?.status === 'rfq' || pr?.status === 'ordered' || mr.lines.some((l) => l.consolidatedInto))
    throw new Error('proc.mr.err.ordered');
  stockReservations.forEach((r) => {
    if (r.mrId === mr.id && !r.poId && r.status === 'open') r.status = 'released';
  });
  if (pr) Object.assign(pr, { status: 'rejected', comment: reason.trim(), decidedBy: actorId });
  const issued = new Map<string, number>();
  allocations
    .filter((a) => a.mrId === mr.id)
    .flatMap((a) => a.lines)
    .forEach((l) => issued.set(l.model, (issued.get(l.model) ?? 0) + l.qty));
  if (issued.size)
    mr.lines = mr.lines
      .map((l) => {
        const qty = Math.min(l.qty, issued.get(l.model) ?? 0);
        issued.set(l.model, (issued.get(l.model) ?? 0) - qty);
        return { ...l, qty, inStock: qty };
      })
      .filter((l) => l.qty > 0);
  mr.status = issued.size ? 'allocated' : 'cancelled';
  mr.decisionNote = reason.trim();
  auditSensitive(actorId, 'procurement', 'cancelled a material request', mr.code);
  return mr;
}
