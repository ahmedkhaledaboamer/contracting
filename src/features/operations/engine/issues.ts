import type {
  PurchaseOrder,
  WarehouseId,
  InventoryItem,
  LotQty,
  StockReservation,
  MaterialRequest,
  Allocation,
  CostPosting,
  SiteIssue,
  Project,
  StockReturn
} from '../../../types/operations';
import { stockReservations, stockSerials, allocations, costPostings, stockReturns } from '../../../data/procurement';
import { inventory } from '../../../data/inventory';
import { projects } from '../../../data/projects';
import { nextCode } from '../../../data/settings';
import { auditSensitive } from '../../security/audit';
import { must, nextSerial } from '../../engineUtils';
import { planLots, takeLots, returnLots, putLots } from '../../store/lots';
import {
  seeding,
  now,
  log,
  projectOf,
  poOf,
  mrOf,
  roleOfActor,
  itemByModel,
  notify,
  enc,
  assertProcurementDecision
} from './shared';
import { cleanSerials, move, ensureMinimumStockDraft } from './receiving';

/** What is set aside for an order's project and not issued yet. */
export const allocatable = (po: PurchaseOrder) =>
  stockReservations.filter((r) => r.poId === po.id && r.status === 'open');

/** What one issue note of an order can take now, from the first store holding it. */
export function toIssue(po: PurchaseOrder): { model: string; qty: number; warehouseId: WarehouseId }[] {
  const open = allocatable(po);
  const out = new Map<string, number>();
  open
    .filter((r) => r.warehouseId === open[0].warehouseId)
    .forEach((r) => out.set(r.model, (out.get(r.model) ?? 0) + r.qty));
  return [...out].map(([model, qty]) => ({ model, qty, warehouseId: open[0].warehouseId }));
}

/** The serial numbers leaving a store; units from before serial numbers were recorded go without one. */
export function pickSerials(item: InventoryItem, qty: number, given: string[] | undefined, warehouseId: WarehouseId) {
  if (!item.serialized) return [];
  const list = cleanSerials(given);
  const inStock = stockSerials.filter(
    (s) => s.itemId === item.id && s.status === 'inStock' && (s.warehouseId ?? warehouseId) === warehouseId
  );
  const mine = inStock.filter((s) => list.includes(s.serial));
  if (mine.length !== list.length) throw new Error('proc.serial.notInStock');
  const unmarked = Math.max(0, (item.stock[warehouseId] ?? 0) - inStock.length);
  if (!seeding && (list.length > qty || list.length < qty - unmarked)) throw new Error('proc.serial.count');
  return mine;
}

export type IssueSerials = Record<string, string[]>;
/** STR-04: per model, the lots picked of a lot-tracked item; the rest leaves FEFO. */
export type IssueLots = Record<string, LotQty[]>;
/** Per model, when only part of what is reserved leaves now; a model left out stays. */
export type IssueQtys = Record<string, number>;

/** STR-02: the part of the reservations that leaves now (copies: nothing changes until the issue is checked). */
function partOf(open: StockReservation[], qtys: IssueQtys): StockReservation[] {
  const want = new Map<string, number>();
  Object.entries(qtys).forEach(([model, qty]) => want.set(model.toLowerCase(), qty));
  const taken = open
    .map((r) => {
      const key = r.model.toLowerCase();
      const qty = Math.min(r.qty, want.get(key) ?? 0);
      want.set(key, (want.get(key) ?? 0) - qty);
      return { ...r, qty };
    })
    .filter((r) => r.qty > 0);
  if ([...want.values()].some((n) => n > 0)) throw new Error('proc.issue.err.tooMany');
  if (taken.length === 0) throw new Error('proc.rules.nothingToAllocate');
  return taken;
}

/** The storekeeper's actual issue: only now does the stock drop. Never by whoever asked for the material. */
function issue(
  all: StockReservation[],
  mr: MaterialRequest,
  poId: string,
  currency: Allocation['currency'],
  by: string,
  serials: IssueSerials = {},
  qtys?: IssueQtys,
  lotsPicked: IssueLots = {}
): { allocation: Allocation; posting: CostPosting } {
  if (all.length === 0) throw new Error('proc.rules.nothingToAllocate');
  if (mr.requestedBy === by) throw new Error('proc.rules.ownIssue');
  // One issue note per store; what waits in another store is issued next. PRC-01: and one per project, when an order
  // was split across projects.
  const { warehouseId, projectId } = all[0];
  const here = all.filter((r) => r.warehouseId === warehouseId && r.projectId === projectId);
  const open = qtys ? partOf(here, qtys) : here;
  const groups = [...new Set(open.map((r) => r.itemId))].map((itemId) => {
    const rows = open.filter((r) => r.itemId === itemId);
    const item = must(
      inventory.find((i) => i.id === itemId),
      'Item'
    );
    const qty = rows.reduce((s, r) => s + r.qty, 0);
    if ((item.stock[warehouseId] ?? 0) < qty) throw new Error('proc.stock.notEnough');
    return {
      item,
      qty,
      marks: pickSerials(item, qty, serials[item.model], warehouseId),
      // STR-04: the lots named, the rest FEFO; never an expired lot, never more than a lot holds.
      lots: planLots(item, warehouseId, qty, lotsPicked[item.model], true)
    };
  });
  const id = `al-${nextSerial()}`;
  const code = nextCode('stockIssue');
  const lines = groups.map(({ item, qty, marks, lots }) => ({
    name: item.name,
    model: item.model,
    qty,
    unitPrice: item.unitCost,
    ...(marks.length ? { serials: marks.map((m) => m.serial) } : {}),
    ...(lots.length ? { lots } : {})
  }));
  const cost = Math.round(lines.reduce((s, l) => s + l.qty * l.unitPrice, 0) * 100) / 100;
  groups.forEach(({ item, qty, marks, lots }) => {
    takeLots(item, warehouseId, lots);
    item.stock[warehouseId] -= qty;
    move(
      'allocation',
      item,
      warehouseId,
      qty,
      code,
      by,
      projectId,
      marks.map((m) => m.serial),
      lots
    );
    marks.forEach((m) => Object.assign(m, { status: 'issued', projectId, allocationId: id }));
    ensureMinimumStockDraft(item);
  });
  open.forEach((r) => {
    const row = stockReservations.find((x) => x.id === r.id);
    if (!row) return;
    // What stays of a part issue waits as a reservation of its own.
    if (r.qty < row.qty) stockReservations.push({ ...row, id: `rsv-${nextSerial()}`, qty: row.qty - r.qty });
    Object.assign(row, { qty: r.qty, status: 'issued' });
  });
  if (!poId) {
    const left = new Map(groups.map((g) => [g.item.model.toLowerCase(), g.qty]));
    mr.lines.forEach((l) => {
      const key = l.model.toLowerCase();
      const take = Math.min(Math.max(0, (l.inStock ?? 0) - (l.issued ?? 0)), left.get(key) ?? 0);
      l.issued = (l.issued ?? 0) + take;
      left.set(key, (left.get(key) ?? 0) - take);
    });
  }
  const allocation: Allocation = {
    id,
    code,
    mrId: mr.id,
    poId,
    projectId,
    warehouseId,
    lines,
    by,
    date: now(),
    currency,
    cost
  };
  allocations.unshift(allocation);
  delete mr.picked;
  const posting: CostPosting = {
    id: `cp-${nextSerial()}`,
    code: nextCode('journal'),
    projectId,
    account: 'materialCost',
    sourceType: 'allocation',
    sourceCode: code,
    amount: cost,
    currency,
    date: now(),
    status: 'posted'
  };
  costPostings.unshift(posting);
  const issued = stockReservations
    .filter((r) => r.mrId === mr.id && r.status === 'issued')
    .reduce((s, r) => s + r.qty, 0);
  if (issued >= mr.lines.reduce((s, l) => s + l.qty, 0)) mr.status = 'allocated';
  if (projectId)
    log(projectOf(projectId), by, { en: 'issued materials', ar: 'صرف المواد من المخزن' }, code, 'procurement');
  else auditSensitive(by, 'procurement', 'issued service parts', code);
  return { allocation, posting };
}

/** Issues everything received on a PO to its project and posts the cost to project financials. */
export function allocateToProject(
  poId: string,
  by: string,
  serials?: IssueSerials,
  qtys?: IssueQtys,
  lots?: IssueLots
) {
  const po = poOf(poId);
  if (po.materialApproval === 'rejected') throw new Error('proc.rules.materialRejected');
  if (po.materialApproval !== 'approved') throw new Error('proc.rules.materialPending');
  return issue(allocatable(po), mrOf(po.mrId), poId, po.currency, by, serials, qtys, lots);
}

/** Issues the stock reserved for an approved material request to its project. */
export function issueRequest(mrId: string, by: string, serials?: IssueSerials, qtys?: IssueQtys, lots?: IssueLots) {
  const mr = mrOf(mrId);
  const open = stockReservations.filter((r) => r.mrId === mrId && !r.poId && r.status === 'open');
  return issue(open, mr, '', mr.currency, by, serials, qtys, lots);
}

const siteView = (a: Allocation): SiteIssue => ({
  id: a.id,
  code: a.code,
  mrId: a.mrId,
  projectId: a.projectId,
  date: a.date,
  by: a.by,
  lines: a.lines.map(({ name, model, qty, serials }) => ({ name, model, qty, ...(serials ? { serials } : {}) })),
  ...(a.siteReceipt ? { siteReceipt: a.siteReceipt } : {})
});

const siteTeam = (p: Project) => [p.pmId, p.engineerId, p.supervisorId, ...p.technicianIds];

/** The material issued to the sites of whoever asks, without prices. */
export function siteIssues(actorId: string): SiteIssue[] {
  const role = roleOfActor(actorId);
  const all = role && !['technicalEngineer', 'technician', 'projectManager'].includes(role);
  return allocations
    .filter((a) => all || projects.some((p) => p.id === a.projectId && siteTeam(p).includes(actorId)))
    .map(siteView);
}

/** The site confirms what reached it: custody passes to the site, and a shortage is on record. */
export function confirmMaterialIssue(
  id: string,
  lines: { model: string; qty: number }[],
  note: string | undefined,
  actorId: string
): SiteIssue {
  const a = must(
    allocations.find((x) => x.id === id),
    'Issue'
  );
  const p = projects.find((x) => x.id === a.projectId);
  if (!p || !siteTeam(p).includes(actorId)) throw new Error('proc.directSite.siteTeamOnly');
  recordIssueReceipt(a, lines, note, actorId);
  log(p, actorId, { en: 'confirmed the material on site', ar: 'أكد استلام المواد في الموقع' }, a.code, 'technical');
  return siteView(a);
}

/** Never by the storekeeper who issued it; a shortage needs a note. */
export function recordIssueReceipt(
  a: Allocation,
  lines: { model: string; qty: number }[],
  note: string | undefined,
  actorId: string
) {
  if (a.by === actorId) throw new Error('proc.rules.ownIssue');
  if (a.siteReceipt) throw new Error('proc.rules.alreadyDecided');
  const received = a.lines.map((l) => ({ model: l.model, qty: lines.find((x) => x.model === l.model)?.qty ?? l.qty }));
  received.forEach((l, k) => {
    if (!Number.isInteger(l.qty) || l.qty < 0 || l.qty > a.lines[k].qty) throw new Error('proc.stock.invalidQty');
    if (l.qty < a.lines[k].qty && (note ?? '').trim().length < 3) throw new Error('proc.issue.err.note');
  });
  a.siteReceipt = { by: actorId, at: now(), lines: received, ...(note?.trim() ? { note: note.trim() } : {}) };
}

const pendingReturnQty = (allocationId: string, model: string) =>
  stockReturns
    .filter((r) => r.allocationId === allocationId && r.model === model && r.status === 'pending')
    .reduce((s, r) => s + r.qty, 0);

/**
 * Asks to send material back from a project to the store. Nothing moves until the Procurement Manager approves,
 * and a project can never return more than was issued to it (less what is already waiting for approval).
 */
export function returnToStock(
  allocationId: string,
  model: string,
  qty: number,
  by: string,
  serials: string[] = [],
  lots?: LotQty[]
): StockReturn {
  const a = must(
    allocations.find((x) => x.id === allocationId),
    'Allocation'
  );
  const line = must(
    a.lines.find((l) => l.model === model),
    'Line'
  );
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('proc.stock.invalidQty');
  if (qty > line.qty - pendingReturnQty(a.id, model)) throw new Error('proc.stock.returnExceedsIssued');
  // Units issued with a serial number come back with it.
  const back = cleanSerials(serials);
  const issued = stockSerials.filter(
    (s) => s.allocationId === a.id && s.status === 'issued' && s.itemId === itemByModel(model)?.id
  );
  if (
    back.some((s) => !issued.some((x) => x.serial === s)) ||
    back.length > qty ||
    issued.length - back.length > line.qty - pendingReturnQty(a.id, model) - qty
  )
    throw new Error('proc.serial.count');
  const lotsBack = returnLots(a, model, qty, lots);
  const n = nextSerial();
  const request: StockReturn = {
    id: `sr-${n}`,
    code: nextCode('stockReturn'),
    allocationId: a.id,
    projectId: a.projectId,
    warehouseId: a.warehouseId,
    model,
    name: line.name,
    qty,
    ...(back.length ? { serials: back } : {}),
    ...(lotsBack.length ? { lots: lotsBack } : {}),
    status: 'pending',
    requestedBy: by,
    requestedAt: now()
  };
  stockReturns.unshift(request);
  notify(
    'approval',
    'procurement',
    { en: `Stock return ${request.code} needs approval`, ar: `مرتجع المخزن ${request.code} بانتظار الاعتماد` },
    { en: `${qty} × ${model} from ${a.code}`, ar: `${qty} × ${model} من ${a.code}` },
    // Pending returns are decided on the stock-out page; the link opens this one.
    `/store/stock-out?open=${enc(request.id)}`
  );
  return request;
}

/** The Procurement Manager approves or rejects a return; stock and project cost move only on approval. */
export function decideStockReturn(id: string, actorId: string, approve: boolean, comment?: string): StockReturn {
  const request = must(
    stockReturns.find((r) => r.id === id),
    'Stock return'
  );
  if (request.status !== 'pending') throw new Error('Already decided');
  assertProcurementDecision(actorId, request.requestedBy);
  const a = must(
    allocations.find((x) => x.id === request.allocationId),
    'Allocation'
  );
  const line = must(
    a.lines.find((l) => l.model === request.model),
    'Line'
  );
  request.decidedBy = actorId;
  request.decidedAt = now();
  request.comment = comment;
  if (!approve) {
    request.status = 'rejected';
    return request;
  }
  if (request.qty > line.qty) throw new Error('proc.stock.returnExceedsIssued');
  request.status = 'approved';
  const back = request.qty;
  const item = itemByModel(request.model);
  if (item) {
    const lots = putLots(item, a.warehouseId, request.lots, back);
    item.stock[a.warehouseId] += back;
    move('return', item, a.warehouseId, back, request.code, actorId, a.projectId, [], lots);
    stockSerials.forEach((s) => {
      if (s.itemId === item.id && s.allocationId === a.id && request.serials?.includes(s.serial))
        Object.assign(s, {
          status: 'inStock',
          projectId: undefined,
          allocationId: undefined,
          warehouseId: a.warehouseId
        });
    });
  }
  line.qty -= back;
  const amount = back * line.unitPrice;
  a.cost -= amount;
  costPostings.unshift({
    id: `cp-${nextSerial()}`,
    code: nextCode('journal'),
    projectId: a.projectId,
    account: 'materialCost',
    sourceType: 'return',
    sourceCode: a.code,
    amount: -amount,
    currency: a.currency,
    date: now(),
    status: 'posted'
  });
  return request;
}
