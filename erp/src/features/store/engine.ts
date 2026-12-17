import type { DeptId, L, NotificationType, SystemId } from '../../types/domain';
import type {
  InventoryItem,
  LotQty,
  PurchaseOrder,
  StockAdjustment,
  StockTransfer,
  SupplierReturn,
  TrackingMode,
  Warehouse,
  WarehouseId
} from '../../types/operations';
import {
  goodsReceipts,
  purchaseOrders,
  stockAdjustments,
  stockMovements,
  stockReservations,
  stockSerials,
  stockTransfers,
  supplierReturns
} from '../../data/procurement';
import { inventory } from '../../data/inventory';
import { SKU_RULES } from '../../config/itemCodes';
import { assertMaterialSync, assertSkuFree, nextSku, syncToMaterial } from '../items/itemCodes';
import { systemById } from '../../config/systems';
import { roleOfUser } from '../../lib/permissions';
import { must, nextSerial } from '../engineUtils';
import { nextCode } from '../../data/settings';
import { procurementDecisionBlocker } from '../procurement/approval';
import {
  availableQty,
  cleanSerials,
  ensureMinimumStockDraft,
  newSerials,
  pickSerials,
  reservedQty
} from '../operations/engine';
import { warehouses } from '../../data/suppliers';
import { poNetUnit, poUnitValue, returnToBills } from '../finance/engine';
import { syncLedger } from '../accounting/engine';
import { store } from '../../store';
import { pushNotification } from '../../store/notificationsSlice';
import { qtyOf } from './quantity';
import { assertQtyFor, cutRemnant, cuttable, planCut, receiveRemnant, scrapRemnantOf } from './stockQty';
import { lotBalances, planLots, preferringLots, putLots, takeLots } from './lots';
import { assertTrackingChange, trackingFields, trackingFromInput, trackingOf } from './tracking';
import { assertBarcodeFree, barcodeOf, normalizeBarcode } from './barcodes';

/*
 * Store records kept by hand: the item catalogue (SKU, unit cost, minimum stock), transfers between warehouses and
 * stock counts. Receipts, allocations, issues and returns stay in operations/engine.ts.
 */

const openWarehouses = () => warehouses.filter((w) => w.active !== false).map((w) => w.id);
const now = () => new Date().toISOString();

/** `link` opens the record the notification is about (pending counts and returns are decided on the inventory page). */
function notify(type: NotificationType, dept: DeptId, title: L, body: L, link: string) {
  store.dispatch(
    pushNotification({ id: `n-${nextSerial()}`, type, dept, title, body, link, time: now(), read: false })
  );
}

const itemOf = (id: string) =>
  must(
    inventory.find((i) => i.id === id),
    'Item'
  );

function assertWarehouse(id: string) {
  if (!openWarehouses().includes(id)) throw new Error('Warehouse not found');
}

function record(
  kind: 'transfer' | 'adjustment' | 'out',
  item: InventoryItem,
  warehouseId: WarehouseId,
  qty: number,
  ref: string,
  by: string,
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
    ref,
    by,
    date: now(),
    ...(serials.length ? { serials } : {}),
    ...(lots.length ? { lots } : {}),
    unitCost: item.unitCost
  });
  item.lastMovement = now();
}

export interface InventoryItemInput {
  sku: string;
  name: string;
  system: SystemId;
  brand: string;
  model: string;
  /** AED. */
  unitCost: number;
  minStock: number;
  serialized: boolean;
  /** The unit it is counted in, and the one it is bought in with how many it holds (a roll of 305 m). */
  unit?: string;
  purchaseUnit?: string;
  purchaseFactor?: number;
  /** The shelf in each warehouse. */
  bins?: Record<WarehouseId, string>;
  /** STR-04: tracked by lot (batch), never together with serial numbers. */
  lotTracked?: boolean;
  /** STR-04: none | serial | batch | batchExpiry; left out, taken from `serialized` / `lotTracked`. */
  tracking?: TrackingMode | null;
  /** STR-04: its own barcode; empty, the SKU is the barcode; left out (on a correction) keeps it. */
  barcode?: string | null;
  /** PRJ-06: the waste allowed on its BOQ quantity (0–50 %); empty takes Settings › Automation. */
  wastePercent?: number | null;
}

/** STR-04 / PRJ-06: the tracking rule (tracking.ts) and the item's own waste allowance. */
function tracking(input: InventoryItemInput, item?: InventoryItem) {
  const mode = trackingFromInput(input, item);
  const raw = input.wastePercent;
  const none = raw === null || raw === undefined || String(raw).trim() === '';
  const waste = none ? undefined : Math.round(Number(raw) * 100) / 100;
  if (waste !== undefined && !(waste >= 0 && waste <= 50)) throw new Error('opsForms.item.err.waste');
  return { ...trackingFields(mode), wastePercent: waste };
}

/** STR-04: the item's barcode; empty or the SKU keeps none (the SKU is read as the barcode); one item per code. */
function barcodeFor(input: InventoryItemInput, sku: string, id?: string) {
  const code = normalizeBarcode(input.barcode, sku);
  assertBarcodeFree(code ?? sku, id);
  return code;
}

const shelves = (bins: Record<string, string> = {}) =>
  Object.fromEntries(
    Object.entries(bins)
      .map(([id, bin]) => [id, String(bin ?? '').trim()])
      .filter(([id, bin]) => bin && warehouses.some((w) => w.id === id))
  );

const units = (input: InventoryItemInput) => ({
  unit: input.unit?.trim() || 'pc',
  purchaseUnit: input.purchaseUnit?.trim() || undefined,
  purchaseFactor: input.purchaseUnit?.trim() ? Math.max(1, Math.round(Number(input.purchaseFactor) || 1)) : 1
});

function validItem(input: InventoryItemInput, id?: string) {
  const sku = input.sku?.trim().toUpperCase() ?? '';
  const model = input.model?.trim() ?? '';
  if (!sku || !input.name?.trim() || !input.brand?.trim() || !model) throw new Error('validation.required');
  if (!systemById[input.system]) throw new Error('validation.required');
  if (!(Number(input.unitCost) > 0)) throw new Error('opsForms.item.err.cost');
  if (!Number.isInteger(Number(input.minStock)) || Number(input.minStock) < 0) throw new Error('opsForms.item.err.min');
  if (inventory.some((i) => i.id !== id && i.sku.toUpperCase() === sku)) throw new Error('opsForms.item.err.sku');
  if (inventory.some((i) => i.id !== id && i.barcode?.toUpperCase() === sku))
    throw new Error('opsForms.item.err.barcode');
  // Receipts and requests match stock by model, so two catalogue items may not share one.
  if (inventory.some((i) => i.id !== id && i.model.toLowerCase() === model.toLowerCase()))
    throw new Error('opsForms.item.err.model');
  return { sku, model };
}

/** Adds a catalogue item with no stock; stock arrives through receipts, transfers or an approved count. */
export function createInventoryItem(input: InventoryItemInput, forMaterialId?: string): InventoryItem {
  // PRE-03: an empty code is generated when Settings ask for it; a code names one item in the catalog and the store.
  if (!input.sku?.trim() && SKU_RULES.generate) input = { ...input, sku: nextSku() };
  const { sku, model } = validItem(input);
  assertSkuFree(sku, forMaterialId);
  const track = tracking(input);
  const barcode = barcodeFor(input, sku);
  const item: InventoryItem = {
    id: `it-${nextSerial()}`,
    sku,
    system: input.system,
    name: { en: input.name.trim(), ar: input.name.trim() },
    brand: input.brand.trim(),
    model,
    unitCost: Number(input.unitCost),
    minStock: Number(input.minStock),
    stock: Object.fromEntries(openWarehouses().map((id) => [id, 0])),
    serialized: track.serialized,
    serials: [],
    lotTracked: track.lotTracked,
    tracking: track.tracking,
    ...(barcode ? { barcode } : {}),
    ...(track.wastePercent !== undefined ? { wastePercent: track.wastePercent } : {}),
    ...units(input),
    bins: shelves(input.bins),
    lastMovement: now()
  };
  inventory.unshift(item);
  return item;
}

/** Corrects an item's details. Balances never change here: use a transfer or a stock count. */
export function updateInventoryItem(id: string, input: InventoryItemInput): InventoryItem {
  const item = itemOf(id);
  const { sku, model } = validItem(input, id);
  const track = tracking(input, item);
  assertTrackingChange(item, track.tracking);
  const barcode = input.barcode !== undefined ? barcodeFor(input, sku, id) : item.barcode;
  const name = input.name.trim();
  // PRE-03: the linked catalog material takes the shared fields; its brand and model stay unique there.
  assertMaterialSync({ id, brand: input.brand.trim(), model }, sku);
  Object.assign(item, {
    sku,
    model,
    system: input.system,
    brand: input.brand.trim(),
    name: item.name.en === name || item.name.ar === name ? item.name : { en: name, ar: name },
    unitCost: Number(input.unitCost),
    minStock: Number(input.minStock),
    serialized: track.serialized,
    lotTracked: track.lotTracked,
    tracking: track.tracking,
    ...units(input),
    ...(input.bins ? { bins: shelves(input.bins) } : {})
  });
  if (input.wastePercent !== undefined) item.wastePercent = track.wastePercent;
  if (barcode) item.barcode = barcode;
  else delete item.barcode;
  syncToMaterial(item);
  ensureMinimumStockDraft(item);
  return item;
}

/**
 * STR-03: stock is dispatched: it leaves the source now and is in transit until the target receives it
 * (receiveTransfer). Tracked units travel by serial number.
 */
export function transferStock(
  input: {
    itemId: string;
    from: string;
    to: string;
    qty: number;
    note?: string;
    serials?: string[];
    remnantId?: string;
    /** STR-04: the lots that move (the rest FEFO). */
    lots?: LotQty[];
  },
  by: string
): { code: string; id: string } {
  const item = itemOf(input.itemId);
  assertWarehouse(input.from);
  assertWarehouse(input.to);
  if (input.from === input.to) throw new Error('opsForms.transfer.err.same');
  const qty = assertQtyFor(item, Number(input.qty));
  if (qty > availableQty(item, input.from)) throw new Error('proc.stock.notEnough');
  const marks = pickSerials(item, qty, input.serials, input.from);
  const serials = marks.map((m) => m.serial);
  const lots = planLots(item, input.from, qty, input.lots, false);
  const code = nextCode('stockTransfer');
  if (cuttable(item)) cutRemnant(item, input.from, qty, input.remnantId, code);
  marks.forEach((m) => (m.status = 'inTransit'));
  takeLots(item, input.from, lots);
  item.stock[input.from] = qtyOf(item.stock[input.from] - qty);
  record('transfer', item, input.from, -qty, code, by, serials, lots);
  const transfer: StockTransfer = {
    id: `trf-${nextSerial()}`,
    code,
    itemId: item.id,
    from: input.from,
    to: input.to,
    qty,
    ...(serials.length ? { serials } : {}),
    ...(lots.length ? { lots } : {}),
    status: 'inTransit',
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    dispatchedBy: by,
    dispatchedAt: now()
  };
  stockTransfers.unshift(transfer);
  return { code, id: transfer.id };
}

/**
 * STR-03: the target receives a transfer. All of it joins its stock; what did not arrive is written off by a count
 * waiting for approval, so a difference is never lost silently. Tracked units that arrived are named.
 */
export function receiveTransfer(
  id: string,
  input: { receivedQty: number; note?: string; serials?: string[] },
  by: string
): StockTransfer {
  const t = must(
    stockTransfers.find((x) => x.id === id),
    'Transfer'
  );
  if (t.status !== 'inTransit') throw new Error('proc.rules.alreadyDecided');
  const item = itemOf(t.itemId);
  const got = qtyOf(Number(input.receivedQty));
  if (got > 0) assertQtyFor(item, got);
  if (!(got >= 0) || got > t.qty) throw new Error('store.transfer.err.received');
  const short = qtyOf(t.qty - got);
  const note = (input.note ?? '').trim();
  if (short > 0 && note.length < 3) throw new Error('store.transfer.err.note');
  if (
    short > 0 &&
    stockAdjustments.some((a) => a.status === 'pending' && a.itemId === item.id && a.warehouseId === t.to)
  )
    throw new Error('opsForms.count.err.pending');
  const sent = t.serials ?? [];
  const arrived = sent.length && short > 0 ? cleanSerials(input.serials) : sent;
  if (arrived.some((s) => !sent.includes(s)) || arrived.length !== (sent.length ? got : 0))
    throw new Error('proc.serial.count');
  const lots = putLots(item, t.to, t.lots, t.qty);
  item.stock[t.to] = qtyOf((item.stock[t.to] ?? 0) + t.qty);
  record('transfer', item, t.to, t.qty, t.code, by, sent, lots);
  stockSerials
    .filter((s) => s.itemId === item.id && sent.includes(s.serial))
    .forEach((s) => Object.assign(s, { status: 'inStock', warehouseId: t.to }));
  if (cuttable(item)) receiveRemnant(item, t.to, got, t.code);
  let adjustmentId: string | undefined;
  if (short > 0) {
    const book = item.stock[t.to];
    const adjustment: StockAdjustment = {
      id: `adj-${nextSerial()}`,
      code: nextCode('stockAdjustment'),
      itemId: item.id,
      warehouseId: t.to,
      bookQty: book,
      countedQty: qtyOf(book - short),
      reason: `Short on transfer ${t.code}: ${note}`,
      ...(sent.length ? { serials: sent.filter((s) => !arrived.includes(s)) } : {}),
      status: 'pending',
      requestedBy: by,
      requestedAt: now()
    };
    stockAdjustments.unshift(adjustment);
    adjustmentId = adjustment.id;
  }
  Object.assign(t, {
    status: 'received',
    receivedQty: got,
    ...(sent.length ? { receivedSerials: arrived } : {}),
    receivedBy: by,
    receivedAt: now(),
    ...(note ? { receiveNote: note } : {}),
    ...(adjustmentId ? { adjustmentId } : {})
  });
  return t;
}

/** A physical count that differs from the books. Nothing changes until the Procurement Manager approves it. */
export function requestStockAdjustment(
  input: {
    itemId: string;
    warehouseId: string;
    countedQty: number;
    reason: string;
    serials?: string[];
    remnant?: StockAdjustment['remnant'];
  },
  by: string
): StockAdjustment {
  const item = itemOf(input.itemId);
  assertWarehouse(input.warehouseId);
  const counted = assertQtyFor(item, Number(input.countedQty), true);
  if ((input.reason ?? '').trim().length < 3) throw new Error('opsForms.count.err.reason');
  const bookQty = qtyOf(item.stock[input.warehouseId] ?? 0);
  if (counted === bookQty) throw new Error('opsForms.count.err.same');
  if (
    stockAdjustments.some((a) => a.status === 'pending' && a.itemId === item.id && a.warehouseId === input.warehouseId)
  )
    throw new Error('opsForms.count.err.pending');
  const serials = adjustmentSerials(item, input.warehouseId, qtyOf(counted - bookQty), input.serials);
  const adjustment: StockAdjustment = {
    id: `adj-${nextSerial()}`,
    code: nextCode('stockAdjustment'),
    itemId: item.id,
    warehouseId: input.warehouseId,
    bookQty,
    countedQty: counted,
    reason: input.reason.trim(),
    ...(serials.length ? { serials } : {}),
    ...(input.remnant ? { remnant: input.remnant } : {}),
    status: 'pending',
    requestedBy: by,
    requestedAt: now()
  };
  stockAdjustments.unshift(adjustment);
  notify(
    'approval',
    'procurement',
    { en: `Stock count ${adjustment.code} needs approval`, ar: `جرد المخزون ${adjustment.code} بانتظار الاعتماد` },
    {
      en: `${item.brand} ${item.model}: ${bookQty} on the books, ${counted} counted`,
      ar: `${item.brand} ${item.model}: ${bookQty} في الدفاتر، ${counted} بالجرد`
    },
    `/store/inventory?open=${encodeURIComponent(adjustment.id)}`
  );
  return adjustment;
}

/**
 * Stock leaving for anything but a project (damage, the office, samples): a request with its reason, approved like a
 * count. A project gets material on an approved request only.
 */
export function requestStockOut(
  input: { itemId: string; warehouseId: string; qty: number; reason: string; serials?: string[]; remnantId?: string },
  by: string
): StockAdjustment {
  const item = itemOf(input.itemId);
  const qty = assertQtyFor(item, Number(input.qty));
  if (qty > availableQty(item, input.warehouseId)) throw new Error('proc.stock.notEnough');
  // STR-05: cable or pipe is cut from a remnant, or from a full roll that leaves one.
  const remnant = cuttable(item) ? { cut: true, ...(input.remnantId ? { id: input.remnantId } : {}) } : undefined;
  if (remnant) planCut(item, input.warehouseId, qty, input.remnantId);
  const { itemId, warehouseId, reason, serials } = input;
  const countedQty = qtyOf(item.stock[warehouseId] - qty);
  return requestStockAdjustment({ itemId, warehouseId, reason, serials, countedQty, remnant }, by);
}

/**
 * B12: a count or stock-out of a tracked item names its units: those leaving are in this store (units from before
 * serial numbers were kept may go without one); those found are new serial numbers.
 */
export function adjustmentSerials(item: InventoryItem, warehouseId: string, delta: number, given?: string[]): string[] {
  if (!item.serialized || delta === 0) return [];
  return delta < 0
    ? pickSerials(item, -delta, given, warehouseId).map((s) => s.serial)
    : newSerials(item, given, delta);
}

/** A warehouse added, renamed or closed without code (STR-03); only an empty one closes. */
export function saveWarehouse(id: string | undefined, input: WarehouseInput): Warehouse {
  const name = { en: input.name.en.trim(), ar: input.name.ar?.trim() || input.name.en.trim() };
  if (!name.en) throw new Error('validation.required');
  const active = input.active ?? true;
  const existing = id
    ? must(
        warehouses.find((x) => x.id === id),
        'Warehouse'
      )
    : undefined;
  if (id && !active && inventory.some((i) => (i.stock[id] ?? 0) + (i.quarantine?.[id] ?? 0) > 0))
    throw new Error('store.wh.err.notEmpty');
  // B14: the default store serves clients no store lists; it is open and there is one.
  const isDefault = input.isDefault ?? existing?.isDefault ?? false;
  if (isDefault && !active) throw new Error('store.wh.err.defaultClosed');
  const cities = [...new Set((input.cities ?? existing?.cities ?? []).map((c) => c.trim()).filter(Boolean))];
  const fields = { name, manager: input.manager, active, cities, isDefault };
  const w = existing ? Object.assign(existing, fields) : { id: `wh-${nextSerial()}`, ...fields };
  if (!existing) warehouses.push(w);
  if (isDefault) warehouses.forEach((x) => x !== w && (x.isDefault = false));
  return w;
}

export interface WarehouseInput {
  name: { en: string; ar?: string };
  manager?: string;
  active?: boolean;
  cities?: string[];
  isDefault?: boolean;
}

/** An item with what is reserved, incoming and tracked, as the store list shows it. */
export const inventoryView = (): InventoryItem[] =>
  inventory.map((i) => ({
    ...i,
    reserved: Object.fromEntries(Object.keys(i.stock).map((w) => [w, reservedQty(i.id, w)])),
    incoming: purchaseOrders
      .filter((o) => o.status === 'approved' && !o.directToSite && o.delivery !== 'delivered')
      .flatMap((o) => o.lines)
      .filter((l) => l.model.toLowerCase() === i.model.toLowerCase())
      .reduce((s, l) => s + Math.max(0, l.qty - l.received), 0),
    serials: stockSerials.filter((s) => s.itemId === i.id && s.status === 'inStock').map((s) => s.serial),
    // STR-04: the SKU is the barcode until the item has its own; the tracking rule is always named.
    barcode: barcodeOf(i),
    tracking: trackingOf(i),
    ...(lotBalances(i.id).length ? { lots: lotBalances(i.id) } : {})
  }));

/** Approve (the balance moves by the counted difference) or reject. Never by the person who entered the count. */
export function decideStockAdjustment(id: string, approve: boolean, actorId: string): StockAdjustment {
  const adjustment = must(
    stockAdjustments.find((a) => a.id === id),
    'Stock adjustment'
  );
  if (adjustment.status !== 'pending') throw new Error('Already decided');
  const role = roleOfUser(actorId);
  const blocked = procurementDecisionBlocker(role, actorId, adjustment.requestedBy);
  if (blocked) throw new Error(blocked);
  const item = itemOf(adjustment.itemId);
  // Against the books when it was counted: what moved since then stays moved.
  const delta = qtyOf(adjustment.countedQty - adjustment.bookQty);
  const balance = qtyOf((item.stock[adjustment.warehouseId] ?? 0) + delta);
  if (approve && balance < reservedQty(item.id, adjustment.warehouseId)) throw new Error('proc.stock.reserved');
  adjustment.decidedBy = actorId;
  adjustment.decidedAt = now();
  if (!approve) {
    adjustment.status = 'rejected';
    return adjustment;
  }
  // B12: the tracked units that leave are known and still here; those found are new to the store.
  const serials = adjustmentSerials(item, adjustment.warehouseId, delta, adjustment.serials);
  // STR-04: what leaves takes its lots FEFO (expired first); what is found has no lot.
  const lots = delta < 0 ? planLots(item, adjustment.warehouseId, -delta, [], false) : [];
  adjustment.status = 'approved';
  // The ledger posts the difference at unit cost once (accounting/engine `postStockCounts`).
  adjustment.unitCost = item.unitCost;
  adjustment.value = Math.round(delta * item.unitCost * 100) / 100;
  // STR-05: cut from a remnant or full rolls, or a remnant scrapped.
  if (adjustment.remnant && cuttable(item)) {
    if (adjustment.remnant.scrap && adjustment.remnant.id) scrapRemnantOf(item, adjustment.remnant.id);
    else cutRemnant(item, adjustment.warehouseId, -delta, adjustment.remnant.id, adjustment.code);
  }
  takeLots(item, adjustment.warehouseId, lots);
  item.stock[adjustment.warehouseId] = balance;
  if (delta !== 0) record('adjustment', item, adjustment.warehouseId, delta, adjustment.code, actorId, serials, lots);
  if (delta < 0)
    stockSerials
      .filter((s) => s.itemId === item.id && s.status === 'inStock' && serials.includes(s.serial))
      .forEach((s) => (s.status = 'adjusted'));
  else
    serials.forEach((serial) =>
      stockSerials.push({ itemId: item.id, serial, status: 'inStock', warehouseId: adjustment.warehouseId })
    );
  ensureMinimumStockDraft(item);
  syncLedger();
  return adjustment;
}

/* ---------- returns to the supplier ---------- */

export interface SupplierReturnInput {
  poId: string;
  warehouseId: string;
  lines: { lineId: string; qty: number; serials?: string[] }[];
  reason: string;
}

/** STR-04: the units of an order going back; those received with a serial number go back by it. */
function returnSerials(po: PurchaseOrder, item: InventoryItem, given: string[] | undefined, qty: number): string[] {
  const list = cleanSerials(given);
  const receipts = goodsReceipts.filter((g) => g.poId === po.id).map((g) => g.id);
  const here = stockSerials.filter(
    (s) => s.itemId === item.id && receipts.includes(s.receiptId ?? '') && ['held', 'inStock'].includes(s.status)
  );
  if (!item.serialized || here.length === 0) return [];
  if (list.some((s) => !here.some((x) => x.serial === s)) || list.length !== Math.min(qty, here.length))
    throw new Error('proc.serial.count');
  return list;
}

/** Units of an order line already sent back on returns still waiting for approval. */
const pendingReturnQty = (poId: string, lineId: string) =>
  supplierReturns
    .filter((r) => r.poId === poId && r.status === 'pending')
    .flatMap((r) => r.lines)
    .filter((l) => l.lineId === lineId)
    .reduce((s, l) => s + l.qty, 0);

/** What of an order can still go back: in quarantine before Technical decides, else in stock and not someone else's. */
const returnable = (po: PurchaseOrder, item: InventoryItem, warehouseId: WarehouseId) =>
  po.materialApproval === 'approved'
    ? availableQty(item, warehouseId) + reservedQty(item.id, warehouseId, po.id)
    : heldLines(po, item, warehouseId).reduce((s, l) => s + (l.held ?? 0), 0);

const heldLines = (po: PurchaseOrder, item: InventoryItem, warehouseId: WarehouseId) =>
  goodsReceipts
    .filter((g) => g.poId === po.id && g.warehouseId === warehouseId)
    .flatMap((g) => g.lines)
    .filter((l) => l.itemId === item.id);

function takeBack(
  po: PurchaseOrder,
  item: InventoryItem,
  ret: SupplierReturn,
  qty: number,
  by: string,
  serials?: string[]
) {
  let left = qty;
  const w = ret.warehouseId;
  if (po.materialApproval !== 'approved') {
    heldLines(po, item, w).forEach((l) => {
      const take = Math.min(left, l.held ?? 0);
      l.held = (l.held ?? 0) - take;
      left -= take;
    });
    item.quarantine = { ...item.quarantine, [w]: Math.max(0, (item.quarantine?.[w] ?? 0) - qty) };
    return;
  }
  stockReservations
    .filter((r) => r.poId === po.id && r.itemId === item.id && r.warehouseId === w && r.status === 'open')
    .forEach((r) => {
      const take = Math.min(left, r.qty);
      left -= take;
      if (take === r.qty) r.status = 'released';
      else r.qty -= take;
    });
  // STR-04: the lots received on this order go back first, then FEFO.
  const received = heldLines(po, item, w).flatMap((l) => l.lots ?? []);
  const lots = planLots(item, w, qty, preferringLots(item, w, qty, received), false);
  takeLots(item, w, lots);
  item.stock[w] -= qty;
  record('out', item, w, -qty, ret.code, by, serials, lots);
}

/**
 * Received goods going back to the supplier (damaged, wrong model, surplus). Nothing moves until the Procurement
 * Manager approves; the quantity is checked against what was received and what the warehouse holds.
 */
export function requestSupplierReturn(input: SupplierReturnInput, by: string): SupplierReturn {
  const po = must(
    purchaseOrders.find((p) => p.id === input.poId),
    'Purchase order'
  );
  if (po.status !== 'approved') throw new Error('opsForms.po.err.closed');
  if (po.directToSite) throw new Error('finForms.supplierReturn.err.directToSite');
  assertWarehouse(input.warehouseId);
  if ((input.reason ?? '').trim().length < 3) throw new Error('finForms.err.reason');
  const lines = (input.lines ?? []).filter((l) => Number(l.qty) > 0);
  if (lines.length === 0) throw new Error('finForms.supplierReturn.err.nothing');
  const warehouseId = input.warehouseId;
  const out = lines.map(({ lineId, qty, serials }) => {
    const line = must(
      po.lines.find((l) => l.id === lineId),
      'PO line'
    );
    if (!Number.isInteger(Number(qty))) throw new Error('proc.stock.invalidQty');
    if (qty > line.received - pendingReturnQty(po.id, lineId))
      throw new Error('finForms.supplierReturn.err.moreThanReceived');
    const item = inventory.find((i) => i.model.toLowerCase() === line.model.toLowerCase());
    if (!item || returnable(po, item, warehouseId) < qty) throw new Error('proc.stock.notEnough');
    const marks = returnSerials(po, item, serials, Number(qty));
    return {
      lineId,
      itemId: item.id,
      name: line.name,
      model: line.model,
      qty: Number(qty),
      unitValue: Math.round(poUnitValue(po, lineId) * 100) / 100,
      ...(marks.length ? { serials: marks } : {})
    };
  });
  const value = Math.round(out.reduce((s, l) => s + l.qty * l.unitValue, 0) * 100) / 100;
  const ret: SupplierReturn = {
    id: `sr-${nextSerial()}`,
    code: nextCode('supplierReturn'),
    poId: po.id,
    poCode: po.code,
    supplierId: po.supplierId,
    warehouseId,
    lines: out,
    value,
    reason: input.reason.trim(),
    status: 'pending',
    requestedBy: by,
    requestedAt: now()
  };
  supplierReturns.unshift(ret);
  notify(
    'approval',
    'procurement',
    { en: `Return to supplier ${ret.code} needs approval`, ar: `مرتجع إلى المورد ${ret.code} بانتظار الاعتماد` },
    { en: `${po.code}: ${ret.reason}`, ar: `${po.code}: ${ret.reason}` },
    `/store/inventory?open=${encodeURIComponent(ret.id)}`
  );
  return ret;
}

/**
 * Approve (stock leaves the warehouse, the order is reduced by the returned quantity, and a debit note lowers the
 * supplier bill when there is one) or reject. Never by the person who raised the return.
 */
export function decideSupplierReturn(id: string, approve: boolean, actorId: string, comment?: string): SupplierReturn {
  const ret = must(
    supplierReturns.find((r) => r.id === id),
    'Supplier return'
  );
  if (ret.status !== 'pending') throw new Error('Already decided');
  const role = roleOfUser(actorId);
  const blocked = procurementDecisionBlocker(role, actorId, ret.requestedBy);
  if (blocked) throw new Error(blocked);
  if (!approve) {
    Object.assign(ret, { status: 'rejected', decidedBy: actorId, decidedAt: now(), comment: comment?.trim() });
    return ret;
  }
  const po = must(
    purchaseOrders.find((p) => p.id === ret.poId),
    'Purchase order'
  );
  // Check everything first, so a refused approval changes nothing.
  ret.lines.forEach((l) => {
    const line = must(
      po.lines.find((x) => x.id === l.lineId),
      'PO line'
    );
    if (l.qty > line.received) throw new Error('finForms.supplierReturn.err.moreThanReceived');
    if (returnable(po, itemOf(l.itemId), ret.warehouseId) < l.qty) throw new Error('proc.stock.notEnough');
    returnSerials(po, itemOf(l.itemId), l.serials, l.qty);
  });
  let net = 0;
  ret.lines.forEach((l) => {
    const item = itemOf(l.itemId);
    const line = po.lines.find((x) => x.id === l.lineId)!;
    net += l.qty * poNetUnit(po, l.lineId);
    takeBack(po, item, ret, l.qty, actorId, l.serials);
    stockSerials.forEach((s) => {
      if (s.itemId === item.id && l.serials?.includes(s.serial)) s.status = 'returned';
    });
    line.received -= l.qty;
    line.qty -= l.qty;
  });
  if (goodsReceipts.some((g) => g.poId === po.id && g.value)) ret.netValue = Math.round(net * 100) / 100;
  po.total = Math.max(0, Math.round((po.total - ret.value) * 100) / 100);
  const back = returnToBills(po.id, { value: ret.value, reason: ret.reason, returnCode: ret.code, by: actorId });
  if (back.note && back.bill) {
    ret.debitNoteCode = back.note.code;
    ret.billCode = back.bill.code;
  }
  Object.assign(ret, { status: 'approved', decidedBy: actorId, decidedAt: now(), comment: comment?.trim() });
  syncLedger();
  return ret;
}
