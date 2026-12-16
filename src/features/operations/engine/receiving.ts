import type { L } from '../../../types/domain';
import type {
  InventoryItem,
  PurchaseOrder,
  CostPosting,
  SiteReceiptLine,
  ShareSplit,
  WarehouseId,
  LotQty,
  GoodsReceipt,
  MaterialLine
} from '../../../types/operations';
import {
  purchaseRequests,
  materialRequests,
  stockSerials,
  stockMovements,
  goodsReceipts,
  costPostings
} from '../../../data/procurement';
import { bills } from '../../../data/finance';
import { inventory } from '../../../data/inventory';
import { projects } from '../../../data/projects';
import { automationSettings, nextCode } from '../../../data/settings';
import { poNetUnit } from '../../finance/engine';
import { daysFromNow } from '../../../lib/dates';
import { nextSerial, must } from '../../engineUtils';
import { receivedLots, putLots, lotsUpTo, planLots, takeLots } from '../../store/lots';
import { hasStockShare, receiveShares } from '../../procurement/lineAllocation';
import {
  notify,
  enc,
  now,
  poOf,
  projectOf,
  itemByModel,
  fullyDelivered,
  mrOf,
  log,
  seeding,
  purchaseOrderLink
} from './shared';
import { serviceJob, reserve } from './materialRequests';

export function ensureMinimumStockDraft(item: InventoryItem) {
  const total = Object.values(item.stock).reduce((s, n) => s + n, 0);
  if (total < item.minStock) {
    notify(
      'stock',
      'procurement',
      { en: `Low stock: ${item.brand} ${item.model}`, ar: `مخزون منخفض: ${item.brand} ${item.model}` },
      { en: `${total} left, minimum ${item.minStock}`, ar: `متبقي ${total}، الحد الأدنى ${item.minStock}` },
      `/store/alerts?open=${enc(item.id)}`
    );
    const existing = purchaseRequests.some(
      (request) =>
        (request.status === 'draft' || request.status === 'pending') && request.comment === `min-stock:${item.id}`
    );
    // Settings › Automation can turn the automatic draft off; the low-stock alert above is always sent.
    if (!existing && automationSettings.minStockDraftRequest) {
      const mrId = `mr-stock-${nextSerial()}`;
      materialRequests.unshift({
        id: mrId,
        code: nextCode('materialRequest'),
        projectId: '',
        requestedBy: 'system:min-stock',
        neededBy: daysFromNow(7),
        createdAt: now(),
        status: 'sent',
        currency: 'AED',
        lines: [
          {
            id: `ml-${nextSerial()}`,
            system: item.system,
            name: item.name,
            brand: item.brand,
            model: item.model,
            qty: item.minStock - total,
            unitCost: item.unitCost
          }
        ]
      });
      purchaseRequests.unshift({
        id: `pr-${nextSerial()}`,
        code: nextCode('purchaseRequest'),
        mrId,
        projectId: '',
        status: 'draft',
        createdAt: now(),
        currency: 'AED',
        value: (item.minStock - total) * item.unitCost,
        comment: `min-stock:${item.id}`
      });
    }
  }
}

export function setDirectToSite(poId: string, direct: boolean): PurchaseOrder {
  const po = poOf(poId);
  if (po.delivery !== 'ordered') throw new Error('proc.directSite.afterDelivery');
  if (direct && !po.projectId) throw new Error('opsForms.po.noSiteForStock');
  // PRC-01: a share kept for general stock has to go through the store.
  if (direct && hasStockShare(po.lines)) throw new Error('proc.alloc.err.stockOnSite');
  po.directToSite = direct;
  return po;
}

export function confirmSiteReceipt(
  poId: string,
  lines: { lineId: string; qty: number; serials?: string[] }[],
  actorId: string
): CostPosting {
  const po = poOf(poId);
  if (!po.directToSite || po.status !== 'approved') throw new Error('proc.directSite.notAllowed');
  const project = projectOf(po.projectId);
  if (actorId !== project.engineerId && !project.technicianIds.includes(actorId) && actorId !== project.pmId)
    throw new Error('proc.directSite.siteTeamOnly');
  const accepted = lines.filter((line) => line.qty > 0);
  if (!accepted.length) throw new Error('proc.directSite.empty');
  // PRC-01: what arrived is charged by the line's split; a line not split goes to the order's project.
  const shares = new Map<string, number>();
  const got: SiteReceiptLine[] = [];
  accepted.forEach(({ lineId, qty, serials }) => {
    const line = must(
      po.lines.find((item) => item.id === lineId),
      'PO line'
    );
    const take = Math.min(qty, line.qty - line.received);
    if (take <= 0) return;
    // B12: tracked units delivered to site are recorded by serial number, on the project.
    const item = itemByModel(line.model);
    const marks = item?.serialized ? newSerials(item, serials, take) : [];
    line.received += take;
    const unit = poNetUnit(po, lineId);
    const parts: ShareSplit[] = receiveShares(line, take);
    (parts.length ? parts : [{ projectId: po.projectId, qty: take }]).forEach((part) => {
      const key = part.costCentre ? `c:${part.costCentre}` : `p:${part.projectId ?? ''}`;
      shares.set(key, (shares.get(key) ?? 0) + part.qty * unit);
    });
    marks.forEach((serial) =>
      stockSerials.push({ itemId: item!.id, serial, status: 'issued', projectId: po.projectId })
    );
    got.push({ lineId, qty: take, ...(marks.length ? { serials: marks } : {}) });
  });
  if (!got.length) throw new Error('proc.directSite.empty');
  const postings = [...shares].map(([key, amount]) =>
    key.startsWith('c:')
      ? postCost('', 'directToSite', po.code, amount, po.currency, key.slice(2))
      : postCost(key.slice(2), 'directToSite', po.code, amount, po.currency)
  );
  const posting = postings[0];
  // B12: a second partial delivery adds to the first, each kept in the history.
  const total = (po.siteReceipt?.lines ?? []).map((l) => ({ ...l }));
  got.forEach((g) => {
    const had = total.find((l) => l.lineId === g.lineId);
    if (!had) total.push(g);
    else {
      had.qty += g.qty;
      const serials = [...(had.serials ?? []), ...(g.serials ?? [])];
      if (serials.length) had.serials = serials;
    }
  });
  po.siteReceipt = {
    by: actorId,
    at: now(),
    lines: total,
    postingCode: posting.code,
    deliveries: [
      ...(po.siteReceipt?.deliveries ?? []),
      { by: actorId, at: now(), lines: got, postingCode: posting.code }
    ]
  };
  po.delivery = po.lines.every((line) => line.received >= line.qty) ? 'delivered' : 'partial';
  // An imported order has no material request here.
  if (po.mrId && fullyDelivered(po.mrId)) mrOf(po.mrId).status = 'received';
  log(
    project,
    actorId,
    { en: `confirmed direct delivery ${po.code}`, ar: `أكد التوريد المباشر ${po.code}` },
    po.code,
    'technical'
  );
  return posting;
}

export function move(
  kind: 'in' | 'out' | 'allocation' | 'return',
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  ref: string,
  by: string,
  projectId?: string,
  serials: string[] = [],
  lots: LotQty[] = []
) {
  const n = nextSerial();
  stockMovements.unshift({
    id: `mv-${n}`,
    code: nextCode('stockMovement'),
    kind,
    itemId: item.id,
    warehouseId,
    qty,
    projectId,
    ref,
    by,
    date: now(),
    ...(serials.length ? { serials } : {}),
    ...(lots.length ? { lots } : {}),
    unitCost: item.unitCost
  });
  item.lastMovement = now();
}

export interface ReceiveInput {
  poId: string;
  warehouseId: WarehouseId;
  /** A tracked item brings the serial number of every unit; a lot-tracked one the lot (and expiry) of each. */
  lines: { lineId: string; qty: number; serials?: string[]; lots?: LotQty[] }[];
  by: string;
}

export const cleanSerials = (list: string[] = []) => [
  ...new Set(list.map((s) => s.trim().toUpperCase()).filter(Boolean))
];

export function newSerials(item: InventoryItem, given: string[] | undefined, qty: number): string[] {
  const list = cleanSerials(given);
  if (list.length !== qty) throw new Error('proc.serial.count');
  if (stockSerials.some((s) => s.itemId === item.id && list.includes(s.serial))) throw new Error('proc.serial.known');
  return list;
}

/**
 * Goods arrive against an approved order, with the serial numbers of tracked items. They wait in quarantine, out of
 * the stock, until Technical approves the material.
 */
export function receiveStock({ poId, warehouseId, lines, by }: ReceiveInput): GoodsReceipt {
  const po = poOf(poId);
  if (po.directToSite) throw new Error('proc.directSite.skipStock');
  if (po.status !== 'approved') throw new Error('PO not approved');
  if (po.materialApproval === 'rejected') throw new Error('proc.rules.materialRejected');
  // Segregation of duties: whoever raised or approved the order never confirms its receipt (the Storekeeper does).
  if ((po.decidedBy && by === po.decidedBy) || (po.requestedBy && by === po.requestedBy))
    throw new Error('proc.rules.ownReceipt');
  const taken = lines
    .map((l) => {
      const line = must(
        po.lines.find((x) => x.id === l.lineId),
        'PO line'
      );
      return { ...l, line, qty: Math.min(l.qty, line.qty - line.received) };
    })
    .filter((l) => l.qty > 0);
  if (taken.length === 0) throw new Error('Nothing received');
  const checked = taken.map((l) => {
    const item = itemByModel(l.line.model) ?? (seeding ? seedItem(l.line) : undefined);
    // An item joins the catalogue through Procurement, with its own SKU: the store never makes one up.
    if (!item) throw new Error('proc.rules.unknownItem');
    return {
      ...l,
      item,
      marks: item.serialized && !seeding ? newSerials(item, l.serials, l.qty) : [],
      // STR-04: a lot-tracked item names the lot (and expiry) of every unit.
      lots: seeding ? [] : receivedLots(item, l.lots, l.qty)
    };
  });
  const grn: GoodsReceipt = {
    id: `grn-${nextSerial()}`,
    code: nextCode('goodsReceipt'),
    poId,
    mrId: po.mrId,
    projectId: po.projectId,
    warehouseId,
    state: 'quarantine',
    lines: checked.map((l) => {
      // PRC-01: a split line shares what arrived among its projects, cost centres and stock.
      const split = receiveShares(l.line, l.qty);
      return {
        lineId: l.lineId,
        qty: l.qty,
        itemId: l.item.id,
        held: l.qty,
        unitCost: poNetUnit(po, l.lineId),
        ...(l.lots.length ? { lots: l.lots } : {}),
        ...(split.length ? { split } : {})
      };
    }),
    by,
    date: now()
  };
  // An order billed in full when it was approved (older ones) put its goods in the books then.
  if (!seeding && !bills.some((b) => b.poId === po.id && !b.invoiceNo && !b.voided))
    grn.value = Math.round(grn.lines.reduce((s, l) => s + l.qty * (l.unitCost ?? 0), 0) * 100) / 100;
  checked.forEach(({ line, qty, item, marks }) => {
    line.received += qty;
    item.quarantine = { ...item.quarantine, [warehouseId]: (item.quarantine?.[warehouseId] ?? 0) + qty };
    marks.forEach((serial) =>
      stockSerials.push({ itemId: item.id, serial, status: 'held', receiptId: grn.id, warehouseId })
    );
  });
  goodsReceipts.unshift(grn);
  const complete = po.lines.every((l) => l.received >= l.qty);
  po.delivery = complete ? 'delivered' : 'partial';
  // An imported order has no material request here.
  if (po.mrId && fullyDelivered(po.mrId)) mrOf(po.mrId).status = 'received';
  if (po.materialApproval === 'approved') acceptReceipts(po);
  const delivered: L = {
    en: `${po.code} is ${complete ? 'fully' : 'partly'} delivered`,
    ar: `${po.code} ${complete ? 'مكتمل التوريد' : 'موَرّد جزئياً'}`
  };
  const received: L = { en: `Delivery received ${grn.code}`, ar: `تم استلام توريد ${grn.code}` };
  // The store issues it (the link opens the receipt); the project's PM learns the material has arrived.
  notify('stock', 'procurement', received, delivered, `/store/stock-in?open=${enc(grn.id)}`);
  const pm = projects.find((x) => x.id === po.projectId)?.pmId;
  if (pm) notify('stock', 'projects', received, delivered, purchaseOrderLink(po.code), pm);
  return grn;
}

/** A catalogue entry for the seeded history only. */
function seedItem(line: MaterialLine): InventoryItem {
  const n = nextSerial();
  const item: InventoryItem = {
    id: `it-${n}`,
    sku: `SKU-${n + 20000}`,
    system: line.system,
    name: line.name,
    brand: line.brand,
    model: line.model,
    unitCost: Math.round(line.unitCost * 100) / 100,
    minStock: 5,
    stock: { 'wh-dubai': 0, 'wh-abudhabi': 0, 'wh-sharjah': 0 },
    serialized: false,
    serials: [],
    lastMovement: now()
  };
  inventory.push(item);
  return item;
}

/** Technical approved the material: what is in quarantine joins the stock, set aside for the order's project. */
export function acceptReceipts(po: PurchaseOrder) {
  goodsReceipts
    .filter((g) => g.poId === po.id && g.state === 'quarantine')
    .forEach((grn) => {
      grn.lines.forEach((l) => {
        const item = inventory.find((i) => i.id === l.itemId);
        const qty = l.held ?? 0;
        if (!item || qty <= 0) return;
        const w = grn.warehouseId;
        item.quarantine = { ...item.quarantine, [w]: Math.max(0, (item.quarantine?.[w] ?? 0) - qty) };
        // The goods bring their cost: a moving average.
        const held = Object.values(item.stock).reduce((s, n) => s + Math.max(0, n), 0);
        item.unitCost =
          Math.round(((held * item.unitCost + qty * (l.unitCost ?? item.unitCost)) / (held + qty)) * 100) / 100;
        const lots = putLots(item, w, lotsUpTo(l.lots ?? [], qty), qty);
        item.stock[w] = (item.stock[w] ?? 0) + qty;
        move('in', item, w, qty, grn.code, grn.by, po.projectId, [], lots);
        if (l.split) acceptSplit(po, grn, item, l.split, l.unitCost ?? item.unitCost);
        else if (po.projectId || serviceJob(materialRequests.find((m) => m.id === po.mrId) ?? {}))
          reserve(item, w, qty, { projectId: po.projectId, mrId: po.mrId, poId: po.id });
        l.held = 0;
      });
      stockSerials.forEach((s) => {
        if (s.receiptId === grn.id && s.status === 'held') s.status = 'inStock';
      });
      grn.state = 'accepted';
    });
}

/**
 * PRC-01: accepted goods of a split line. A project's share is set aside for that project (charged to it when the
 * store issues it); a cost centre's share is charged to it now and leaves the stock; the stock share stays as general
 * stock, not expensed.
 */
function acceptSplit(po: PurchaseOrder, grn: GoodsReceipt, item: InventoryItem, split: ShareSplit[], unitCost: number) {
  const w = grn.warehouseId;
  split.forEach((part) => {
    if (part.projectId) reserve(item, w, part.qty, { projectId: part.projectId, mrId: po.mrId, poId: po.id });
    else if (part.costCentre) {
      // Tracked units charged to a cost centre leave with their serial numbers (and lots, first to expire first).
      const marks = item.serialized
        ? stockSerials
            .filter((s) => s.receiptId === grn.id && s.itemId === item.id && s.status === 'held')
            .slice(0, part.qty)
        : [];
      marks.forEach((m) => (m.status = 'issued'));
      const lots = planLots(item, w, part.qty, undefined, true);
      takeLots(item, w, lots);
      item.stock[w] = (item.stock[w] ?? 0) - part.qty;
      move(
        'allocation',
        item,
        w,
        part.qty,
        grn.code,
        grn.by,
        undefined,
        marks.map((m) => m.serial),
        lots
      );
      postCost('', 'costCentre', grn.code, part.qty * unitCost, po.currency, part.costCentre);
    }
  });
}

/** A material cost: on a project, or (PRC-01) on a cost centre when the purchase was split to one. */
function postCost(
  projectId: string,
  sourceType: CostPosting['sourceType'],
  sourceCode: string,
  amount: number,
  currency: CostPosting['currency'],
  costCentre?: string
): CostPosting {
  const posting: CostPosting = {
    id: `cp-${nextSerial()}`,
    code: nextCode('journal'),
    projectId,
    ...(costCentre ? { costCentre } : {}),
    account: 'materialCost',
    sourceType,
    sourceCode,
    amount: Math.round(amount * 100) / 100,
    currency,
    date: now(),
    status: 'posted'
  };
  costPostings.unshift(posting);
  return posting;
}
