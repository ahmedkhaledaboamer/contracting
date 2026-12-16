import type { MaterialRequest, PurchaseRequest, RequestPriority } from '../../../types/operations';
import { shortageOf } from '../../../types/operations';
import { allocations, materialRequests, purchaseRequests, stockReservations } from '../../../data/procurement';
import { nextCode } from '../../../data/settings';
import { auditSensitive } from '../../security/audit';
import { materialRequestBlocker } from '../../procurement/approval';
import { consolidationCandidates, issuedByLine } from '../../procurement/mrLines';
import { normalizeShares } from '../../procurement/lineAllocation';
import { nextSerial } from '../../engineUtils';
import { isApprovedAlternative } from '../../items/itemCodes';
import { itemByModel, log, mrOf, now, projectOf, roleOfActor, warehouseFor } from './shared';
import { availableQty, reserve, serviceJob } from './materialRequests';

/*
 * PRJ-05: substitutes for a request line and lines consolidated into one purchase (the backend's
 * Procurement/Services/MaterialLineService.php).
 */

/** Who may propose a substitute besides whoever raised the request. */
const PROPOSERS = ['storekeeper'];

const logOn = (mr: MaterialRequest, actorId: string, en: string, ar: string, target: string) => {
  if (mr.projectId) log(projectOf(mr.projectId), actorId, { en, ar }, target, 'procurement');
};

/** The index of a line that may still change: a live request, nothing of it issued, its shortage not yet ordered. */
function changeableLine(mr: MaterialRequest, lineId: string): number {
  if (!['pending', 'reserved', 'inProcurement'].includes(mr.status) || (!mr.projectId && !mr.ticketId && !mr.visitId))
    throw new Error('proc.sub.err.closed');
  const k = mr.lines.findIndex((l) => l.id === lineId);
  if (k < 0) throw new Error('Line not found');
  const issued = issuedByLine([mr], materialRequests, allocations).get(`${mr.id}|${lineId}`) ?? 0;
  const ordered = purchaseRequests.some((p) => p.mrId === mr.id && (p.status === 'rfq' || p.status === 'ordered'));
  if (mr.lines[k].consolidatedInto || issued > 0 || ordered) throw new Error('proc.sub.err.closed');
  return k;
}

/** Whoever raised the request or the store proposes another item for a line, with the reason. */
export function proposeSubstitute(
  mrId: string,
  lineId: string,
  input: { model: string; reason: string },
  actorId: string
): MaterialRequest {
  const mr = mrOf(mrId);
  if (mr.requestedBy !== actorId && !PROPOSERS.includes(roleOfActor(actorId) ?? ''))
    throw new Error('common.forbiddenAction');
  const k = changeableLine(mr, lineId);
  const line = mr.lines[k];
  if (line.substitute?.status === 'proposed') throw new Error('proc.sub.err.pending');
  const reason = input.reason.trim();
  if (reason.length < 3) throw new Error('proc.sub.err.reason');
  const item = itemByModel(input.model);
  if (!item) throw new Error('proc.sub.err.item');
  if ([line.model.toLowerCase(), line.original?.model.toLowerCase()].includes(item.model.toLowerCase()))
    throw new Error('proc.sub.err.same');
  line.substitute = {
    itemId: item.id,
    model: item.model,
    name: item.name,
    brand: item.brand,
    unitCost: item.unitCost,
    reason,
    by: actorId,
    at: now(),
    status: 'proposed',
    // PRE-03: an alternative approved in the catalog for the line's item.
    ...(isApprovedAlternative(line.model, item.model) ? { approvedAlternative: true } : {})
  };
  logOn(mr, actorId, 'proposed a substitute material', 'اقترح مادة بديلة', mr.code);
  return mr;
}

/**
 * Whoever decides the request decides the substitute, never whoever raised the request or proposed it. Accepted, the
 * line asks for the substitute; what was set aside of the original is freed, the substitute is set aside from stock,
 * and the purchase request buys what is still short (approved again if what it buys changed).
 */
export function decideSubstitute(
  mrId: string,
  lineId: string,
  approve: boolean,
  actorId: string,
  comment?: string
): MaterialRequest {
  const mr = mrOf(mrId);
  const project = mr.projectId ? projectOf(mr.projectId) : undefined;
  const blocked = materialRequestBlocker(mr, project, roleOfActor(actorId), actorId, false);
  if (blocked && blocked !== 'proc.rules.ownRequest') throw new Error(blocked);
  const k = changeableLine(mr, lineId);
  const line = mr.lines[k];
  const sub = line.substitute;
  if (sub?.status !== 'proposed') throw new Error('proc.rules.alreadyDecided');
  if (blocked || sub.by === actorId) throw new Error('proc.rules.ownRequest');
  const note = comment?.trim() ?? '';
  if (!approve && note.length < 3) throw new Error('validation.rejectReason');
  const decided = {
    ...sub,
    status: approve ? ('approved' as const) : ('rejected' as const),
    decidedBy: actorId,
    decidedAt: now(),
    ...(note ? { note } : {})
  };
  if (!approve) {
    line.substitute = decided;
    return mr;
  }
  const live = mr.status === 'reserved' || mr.status === 'inProcurement';
  const inStock = live ? reserveSubstitute(mr, line, sub.model) : line.inStock;
  mr.lines[k] = {
    ...line,
    model: sub.model,
    name: sub.name,
    brand: sub.brand,
    unitCost: sub.unitCost,
    original: line.original ?? { model: line.model, name: line.name, brand: line.brand, unitCost: line.unitCost },
    substitute: decided,
    ...(live ? { inStock } : {})
  };
  if (live) rebuy(mr);
  auditSensitive(actorId, 'procurement', 'approved a substitute material', mr.code);
  return mr;
}

/** Frees what was set aside of the line's item and sets the substitute aside instead: what the store can cover. */
function reserveSubstitute(mr: MaterialRequest, line: MaterialRequest['lines'][number], model: string): number {
  const place = mr.projectId ? projectOf(mr.projectId) : { clientId: serviceJob(mr)?.clientId ?? '' };
  const warehouseId = warehouseFor(place);
  let free = line.inStock ?? 0;
  stockReservations
    .filter(
      (r) => r.mrId === mr.id && !r.poId && r.status === 'open' && r.model.toLowerCase() === line.model.toLowerCase()
    )
    .forEach((r) => {
      if (free <= 0) return;
      const take = Math.min(free, r.qty);
      if (take < r.qty) r.qty -= take;
      else r.status = 'released';
      free -= take;
    });
  const item = itemByModel(model);
  const inStock = item ? Math.min(line.qty, availableQty(item, warehouseId)) : 0;
  if (item && inStock > 0) reserve(item, warehouseId, inStock, { projectId: mr.projectId, mrId: mr.id });
  return inStock;
}

/** The request's purchase follows its lines: raised, revalued (and decided again) or closed. */
function rebuy(mr: MaterialRequest) {
  const value =
    Math.round(mr.lines.filter((l) => !l.consolidatedInto).reduce((s, l) => s + shortageOf(l) * l.unitCost, 0) * 100) /
    100;
  const pr = purchaseRequests.find(
    (p) => p.mrId === mr.id && (p.status === 'draft' || p.status === 'pending' || p.status === 'approved')
  );
  if (value > 0 && !pr)
    purchaseRequests.unshift({
      id: `pr-${nextSerial()}`,
      code: nextCode('purchaseRequest'),
      mrId: mr.id,
      projectId: mr.projectId,
      status: 'pending',
      createdAt: now(),
      currency: mr.currency,
      value,
      requestedBy: mr.requestedBy,
      neededBy: mr.neededBy
    });
  else if (pr && value > 0)
    Object.assign(pr, { value, status: pr.status === 'approved' ? 'pending' : pr.status, decidedBy: undefined });
  else if (pr) Object.assign(pr, { status: 'rejected', comment: 'substituted from stock' });
  mr.status = value > 0 ? 'inProcurement' : 'reserved';
}

/** The approved lines still to buy, by item. */
export const listConsolidationLines = () => consolidationCandidates(materialRequests, purchaseRequests);

/**
 * One purchase request for the chosen lines of one item from at least two requests. It buys their total, split by
 * project (the order's line allocation), so each project's share is set aside for it when the goods arrive. The
 * requests' own purchase requests stop buying those lines; one left with nothing to buy is closed as merged.
 */
export function consolidateMaterialLines(
  refs: { mrId: string; lineId: string }[],
  actorId: string,
  note?: string
): PurchaseRequest {
  const candidates = new Map(
    listConsolidationLines().flatMap((g) =>
      g.lines.map((l) => [
        `${l.mrId}|${l.lineId}`,
        { ...l, model: g.model, name: g.name, system: g.system, brand: g.brand }
      ])
    )
  );
  const chosen = [...new Set(refs.map((r) => `${r.mrId}|${r.lineId}`))];
  if (chosen.length < 2) throw new Error('proc.consolidate.err.lines');
  const picked = chosen.map((key) => {
    const l = candidates.get(key);
    if (!l) throw new Error('proc.consolidate.err.notOpen');
    return l;
  });
  if (new Set(picked.map((l) => l.mrId)).size < 2) throw new Error('proc.consolidate.err.lines');
  if (new Set(picked.map((l) => l.model.toLowerCase())).size > 1) throw new Error('proc.consolidate.err.item');
  if (new Set(picked.map((l) => l.currency)).size > 1) throw new Error('proc.consolidate.err.currency');
  const first = picked[0];
  const qty = picked.reduce((s, l) => s + l.qty, 0);
  const unit = Math.round((picked.reduce((s, l) => s + l.qty * l.unitCost, 0) / Math.max(qty, 1)) * 10000) / 10000;
  const byProject = new Map<string, number>();
  picked.forEach((l) => byProject.set(l.projectId, (byProject.get(l.projectId) ?? 0) + l.qty));
  const neededBy = picked
    .map((l) => l.neededBy)
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const reason = note?.trim() || `Consolidated: ${[...new Set(picked.map((l) => l.mrCode))].join(', ')}`;
  const priority: RequestPriority = picked.some((l) => l.priority === 'urgent')
    ? 'urgent'
    : picked.some((l) => l.priority === 'high')
      ? 'high'
      : 'normal';
  const mr: MaterialRequest = {
    id: `mr-${nextSerial()}`,
    code: nextCode('materialRequest'),
    projectId: '',
    requestedBy: actorId,
    neededBy: neededBy ?? now(),
    createdAt: now(),
    status: 'inProcurement',
    currency: first.currency as MaterialRequest['currency'],
    priority,
    note: reason,
    lines: [
      {
        id: `ml-${nextSerial()}`,
        system: first.system,
        name: first.name,
        brand: first.brand,
        model: first.model,
        qty,
        unitCost: unit,
        allocations: normalizeShares(
          [...byProject].map(([projectId, n]) => ({ projectId, qty: n })),
          qty
        ),
        sources: picked.map((l) => ({
          mrId: l.mrId,
          mrCode: l.mrCode,
          lineId: l.lineId,
          projectId: l.projectId,
          qty: l.qty
        }))
      }
    ]
  };
  materialRequests.unshift(mr);
  const pr: PurchaseRequest = {
    id: `pr-${nextSerial()}`,
    code: nextCode('purchaseRequest'),
    mrId: mr.id,
    projectId: '',
    status: 'pending',
    createdAt: now(),
    currency: mr.currency,
    value: Math.round(qty * unit * 100) / 100,
    requestedBy: actorId,
    reason,
    neededBy: mr.neededBy,
    purpose: 'project',
    consolidated: true
  };
  purchaseRequests.unshift(pr);
  [...new Set(picked.map((l) => l.mrId))].forEach((mrId) => {
    const source = mrOf(mrId);
    const ids = picked.filter((l) => l.mrId === mrId).map((l) => l.lineId);
    source.lines = source.lines.map((l) =>
      ids.includes(l.id) ? { ...l, consolidatedInto: { prId: pr.id, prCode: pr.code, mrId: mr.id } } : l
    );
    const own = purchaseRequests.find((p) => p.mrId === mrId && (p.status === 'pending' || p.status === 'approved'));
    const left =
      Math.round(
        source.lines.filter((l) => !l.consolidatedInto).reduce((s, l) => s + shortageOf(l) * l.unitCost, 0) * 100
      ) / 100;
    if (own)
      Object.assign(
        own,
        left > 0 ? { value: left } : { value: 0, status: 'merged', comment: `consolidated:${pr.code}` }
      );
    logOn(source, actorId, 'consolidated material into a purchase request', 'دمج المواد في طلب شراء', pr.code);
  });
  auditSensitive(actorId, 'procurement', 'consolidated material into a purchase request', pr.code);
  return pr;
}
