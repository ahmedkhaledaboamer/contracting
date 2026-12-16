import type { L } from '../../types/domain';
import type { MaterialRequest, ReservationMove, ReservationRow, StockReservation } from '../../types/operations';
import { shortageOf } from '../../types/operations';
import { materialRequests, purchaseRequests, reservationMoves, stockReservations } from '../../data/procurement';
import { projects } from '../../data/projects';
import { nextCode } from '../../data/settings';
import { roleOfUser } from '../../lib/permissions';
import { must, nextSerial } from '../engineUtils';
import { raisePurchase } from '../operations/engine';
import { procurementDecisionBlocker } from '../procurement/approval';
import { auditSensitive } from '../security/audit';

/*
 * STR-01: what one project reserved goes to another that still misses it. Someone else approves; the stock itself
 * stays where it is. What the first project gave away is bought again for it, so it never loses the material silently.
 */

const now = () => new Date().toISOString();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The purchase of what a request misses while it can still be lowered: suppliers are not asked yet. */
const buying = (mr: MaterialRequest) =>
  purchaseRequests.find((p) => p.mrId === mr.id && ['draft', 'pending', 'approved'].includes(p.status));

const missing = (mr: MaterialRequest, model: string) =>
  mr.lines.filter((l) => same(l.model, model)).reduce((s, l) => s + shortageOf(l), 0);

export function reservationRows(): ReservationRow[] {
  const needing = materialRequests.filter((m) => m.status === 'inProcurement' && buying(m));
  return stockReservations
    .filter((r) => r.status === 'open')
    .map(({ id, itemId, name, model, qty, warehouseId, projectId, mrId }) => ({
      id,
      itemId,
      name,
      model,
      qty,
      warehouseId,
      projectId,
      mrId,
      mrCode: materialRequests.find((m) => m.id === mrId)?.code ?? '',
      targets: needing
        .filter((m) => m.id !== mrId && missing(m, model) > 0)
        .map((m) => ({ mrId: m.id, code: m.code, projectId: m.projectId, qty: Math.min(qty, missing(m, model)) }))
    }));
}

function assertPossible(r: StockReservation, to: MaterialRequest, qty: number) {
  if (r.status !== 'open' || !Number.isInteger(qty) || qty < 1 || qty > r.qty) throw new Error('proc.stock.invalidQty');
  if (to.id === r.mrId || to.status !== 'inProcurement' || !buying(to) || qty > missing(to, r.model))
    throw new Error('proc.move.err.target');
}

const reservationOf = (id: string) =>
  must(
    stockReservations.find((r) => r.id === id),
    'Reservation'
  );
const requestOf = (id: string) =>
  must(
    materialRequests.find((m) => m.id === id),
    'Material request'
  );

export interface ReservationMoveInput {
  reservationId: string;
  toMrId: string;
  qty: number;
  reason: string;
}

export function requestReservationMove(input: ReservationMoveInput, by: string): ReservationMove {
  const r = reservationOf(input.reservationId);
  const to = requestOf(input.toMrId);
  if ((input.reason ?? '').trim().length < 3) throw new Error('proc.move.err.reason');
  const qty = Number(input.qty);
  assertPossible(r, to, qty);
  if (reservationMoves.some((m) => m.reservationId === r.id && m.status === 'pending'))
    throw new Error('proc.move.err.pending');
  const move: ReservationMove = {
    id: `rmv-${nextSerial()}`,
    reservationId: r.id,
    itemId: r.itemId,
    name: r.name,
    model: r.model,
    qty,
    fromMrId: r.mrId,
    toMrId: to.id,
    fromProjectId: r.projectId,
    toProjectId: to.projectId,
    reason: input.reason.trim(),
    status: 'pending',
    requestedBy: by,
    requestedAt: now()
  };
  reservationMoves.unshift(move);
  return move;
}

function apply(move: ReservationMove) {
  const r = reservationOf(move.reservationId);
  const from = requestOf(move.fromMrId);
  const to = requestOf(move.toMrId);
  assertPossible(r, to, move.qty);
  const bought = Boolean(r.poId);
  if (move.qty < r.qty) stockReservations.push({ ...r, id: `rsv-${nextSerial()}`, qty: r.qty - move.qty });
  Object.assign(r, { qty: move.qty, mrId: to.id, projectId: to.projectId, poId: undefined });

  // The giver: that part leaves its request and is asked for again, to be bought.
  let left = move.qty;
  const again: MaterialRequest['lines'] = [];
  from.lines = from.lines
    .map((l) => {
      const take = same(l.model, move.model) ? Math.min(left, l.qty - (l.issued ?? 0)) : 0;
      if (take <= 0) return l;
      left -= take;
      again.push({ ...l, id: `ml-${nextSerial()}`, qty: take, inStock: 0, issued: undefined });
      return { ...l, qty: l.qty - take, ...(bought ? {} : { inStock: Math.max(0, (l.inStock ?? 0) - take) }) };
    })
    .filter((l) => l.qty > 0);
  if (from.lines.length === 0) from.status = 'cancelled';
  delete from.picked;
  const mr: MaterialRequest = {
    ...from,
    id: `mr-${nextSerial()}`,
    code: nextCode('materialRequest'),
    createdAt: now(),
    status: 'inProcurement',
    lines: again,
    note: move.reason,
    overBoq: undefined,
    overReason: undefined
  };
  materialRequests.unshift(mr);
  const project = projects.find((p) => p.id === from.projectId);
  raisePurchase(
    { id: from.projectId, code: project?.code ?? from.code, currency: project?.currency ?? from.currency },
    mr
  );

  // The taker: less to buy, or nothing.
  left = move.qty;
  to.lines.forEach((l) => {
    const take = same(l.model, move.model) ? Math.min(left, shortageOf(l)) : 0;
    left -= take;
    l.inStock = (l.inStock ?? 0) + take;
  });
  const pr = buying(to);
  const short = to.lines.some((l) => shortageOf(l) > 0);
  if (pr)
    Object.assign(
      pr,
      short
        ? { value: to.lines.reduce((s, l) => s + shortageOf(l) * l.unitCost, 0) }
        : { value: 0, status: 'rejected', comment: 'covered-from-stock' }
    );
  if (!short) to.status = 'reserved';
}

export function decideReservationMove(id: string, approve: boolean, actorId: string, comment?: string) {
  const move = must(
    reservationMoves.find((m) => m.id === id),
    'Reservation move'
  );
  if (move.status !== 'pending') throw new Error('proc.rules.alreadyDecided');
  const blocked = procurementDecisionBlocker(roleOfUser(actorId), actorId, move.requestedBy);
  if (blocked) throw new Error(blocked);
  if (approve) apply(move);
  Object.assign(move, {
    status: approve ? 'approved' : 'rejected',
    decidedBy: actorId,
    decidedAt: now(),
    comment: comment?.trim() || undefined
  });
  auditSensitive(
    actorId,
    'procurement',
    `${approve ? 'approved' : 'rejected'} moving reserved stock to another project`,
    `${move.model} × ${move.qty}`
  );
  const action: L = { en: 'moved reserved material between projects', ar: 'نقل مواد محجوزة بين المشاريع' };
  if (approve)
    projects
      .filter((p) => p.id === move.fromProjectId || p.id === move.toProjectId)
      .forEach((p) =>
        p.events.unshift({
          id: `ev-${nextSerial()}`,
          actorId,
          action,
          target: `${move.model} × ${move.qty}`,
          time: now(),
          dept: 'procurement'
        })
      );
  return move;
}

/** STR-02: the storekeeper has put a request's reserved material together, ready to hand over. */
export function pickRequest(mrId: string, by: string): MaterialRequest {
  const mr = requestOf(mrId);
  if (!stockReservations.some((r) => r.mrId === mr.id && r.status === 'open'))
    throw new Error('proc.rules.nothingToAllocate');
  mr.picked = { by, at: now() };
  return mr;
}
