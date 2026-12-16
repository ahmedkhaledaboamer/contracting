import type { Bill, Invoice, Payment } from '../../types/backoffice';
import type {
  CostPosting,
  GoodsReceipt,
  InventoryItem,
  MaterialRequest,
  Project,
  PurchaseOrder,
  Supplier,
  TechTask
} from '../../types/operations';
import { shortageOf } from '../../types/operations';
import { budgetFigures, financials, projectProgress } from '../../utils/projects';
import { totalStock } from '../../utils/stock';
import type {
  AiSource,
  AssistantMessage,
  AssistantParam,
  PredictionConfidence,
  PredictionKind,
  PredictionLevel,
  PredictionMethod,
  PredictionSignal,
  PredictionsResult
} from './types';
import { openBalance } from '../../utils/finance';
import { DEFAULT_THRESHOLDS, levelAt, type AiThresholds } from './thresholds';

/**
 * Predictive analytics (proposal sections 17 and 25): the probability of a project delay, a budget overrun, a stock
 * shortage or cash-flow pressure, computed from the records the mock API serves.
 *
 * - Every signal states its reasons (with the numbers), its confidence and its limits, and links to the records.
 * - With too little history the estimate is rule-based: fixed weights per warning sign, rounded to 10%, low
 *   confidence. With enough comparable completed records it is statistical: simple frequencies from the company's
 *   own history (for example the share of a supplier's past orders that arrived late). No machine learning.
 * - Read-only: it changes no record and never creates a journal entry.
 */

/** The records the predictions read (all lists come from the mock API's live data). */
export interface PredictionData {
  now: Date;
  projects: Project[];
  tasks: TechTask[];
  materialRequests: MaterialRequest[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  suppliers: Supplier[];
  inventory: InventoryItem[];
  costPostings: CostPosting[];
  invoices: Invoice[];
  payments: Payment[];
  bills: Bill[];
  /** Cash and bank balance from the books (posted entries); undefined when the books cannot be read. */
  cashBalance?: number;
  /** Net payroll for one month (current month's payroll lines). */
  monthlyPayroll: number;
  /** Payroll runs approved but not yet paid. */
  unpaidPayrollRuns: number;
  /** AI-06: the thresholds in effect (the approved ones); the defaults when left out. */
  thresholds?: AiThresholds;
}

const DAY = 86_400_000;
/**
 * Below this many comparable completed records an estimate stays rule-based (the defaults; AI-06 changes them through
 * an approved threshold change): completed tasks with planned and actual finish dates (company-wide), received
 * purchase orders of one supplier, completed projects with a budget, received purchase orders of one item, paid
 * invoices with a verified receipt.
 */
export const MIN_HISTORY = DEFAULT_THRESHOLDS.minHistory;
/** The history each estimate needs, at the thresholds in effect. */
const need = (data: Pick<PredictionData, 'thresholds'>) => (data.thresholds ?? DEFAULT_THRESHOLDS).minHistory;
/** The rule-based prior when there is no history to take a base rate from. */
const PRIOR = 0.1;
const MAX_PROBABILITY = 0.95;
/** A delivery or task counts as late from one full day after the promised date. */
const LATE_GRACE_DAYS = 1;

const K = 'ai.predict';
const msg = (key: string, params?: Record<string, AssistantParam>): AssistantMessage => ({
  key: `${K}.${key}`,
  params
});
const money = (amount: number): AssistantParam => ({ money: Math.round(amount), currency: 'AED' });
const pct = (share: number) => Math.round(share * 100);
const daysFrom = (from: string | number, to: string | number) =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / DAY);

/* ---------- method, confidence and probability ---------- */

/** Rule-based below the history threshold (low confidence); statistical above it (medium, or high from 3×). */
export function methodFor(
  count: number,
  required: number
): { method: PredictionMethod; confidence: PredictionConfidence } {
  if (count < required) return { method: 'ruleBased', confidence: 'low' };
  return { method: 'statistical', confidence: count >= required * 3 ? 'high' : 'medium' };
}

/**
 * Combines independent warning signs: 1 − (1 − base) × Π(1 − weight). Rule-based results are rounded to 10% so they
 * never claim more precision than the rules have.
 */
export function combine(base: number, weights: number[], method: PredictionMethod): number {
  const raw = 1 - (1 - base) * weights.reduce((rest, w) => rest * (1 - Math.max(0, Math.min(1, w))), 1);
  const capped = Math.min(MAX_PROBABILITY, Math.max(0, raw));
  return method === 'ruleBased' ? Math.round(capped * 10) / 10 : Math.round(capped * 100) / 100;
}

/** The level at the default thresholds; predict() sets it again at the thresholds in effect. */
const levelOf = (probability: number): PredictionLevel => levelAt(probability, DEFAULT_THRESHOLDS);

interface Sign {
  weight: number;
  reason: AssistantMessage;
}

function signal(input: {
  kind: PredictionKind;
  subject: AiSource;
  base: number;
  signs: Sign[];
  history: { count: number; required: number };
  extraReasons?: AssistantMessage[];
  limits: AssistantMessage[];
  sources: AiSource[];
}): PredictionSignal {
  const { method, confidence } = methodFor(input.history.count, input.history.required);
  const signs = [...input.signs].sort((a, b) => b.weight - a.weight);
  const probability = combine(
    method === 'statistical' ? input.base : PRIOR,
    signs.map((s) => s.weight),
    method
  );
  const unique = new Map(input.sources.map((s) => [`${s.kind}:${s.id}`, s]));
  return {
    id: `${input.kind}:${input.subject.id}`,
    kind: input.kind,
    subject: input.subject,
    probability,
    level: levelOf(probability),
    confidence,
    method,
    history: input.history,
    reasons: [...signs.map((s) => s.reason), ...(input.extraReasons ?? [])],
    limits: [
      ...(method === 'ruleBased'
        ? [msg('limits.ruleBased', { count: input.history.count, required: input.history.required })]
        : [msg('limits.statistical', { count: input.history.count })]),
      ...input.limits,
      msg('limits.readOnly')
    ],
    sources: [...unique.values()]
  };
}

/* ---------- links ---------- */

const projectSource = (p: Project): AiSource => ({
  kind: 'project',
  id: p.code,
  label: p.code,
  href: `/projects/${p.id}`
});
const taskSource = (t: TechTask): AiSource => ({
  kind: 'task',
  id: t.code,
  label: t.code,
  href: `/technical/tasks?task=${encodeURIComponent(t.code)}`
});
const poSource = (po: PurchaseOrder): AiSource => ({
  kind: 'purchaseOrder',
  id: po.code,
  label: po.code,
  href: `/procurement/orders?po=${encodeURIComponent(po.code)}`
});
const mrSource = (mr: MaterialRequest): AiSource => ({
  kind: 'materialRequest',
  id: mr.code,
  label: mr.code,
  href: mr.projectId ? `/technical/material-requests?project=${mr.projectId}` : '/technical/material-requests'
});
const supplierSource = (s: Supplier): AiSource => ({
  kind: 'supplier',
  id: s.code,
  label: s.code,
  href: '/procurement/suppliers'
});

/* ---------- shared history: suppliers ---------- */

/** When an order arrived: the last goods receipt, or the direct-to-site receipt. */
function receivedAt(po: PurchaseOrder, receipts: GoodsReceipt[]): string | undefined {
  const dates = receipts.filter((r) => r.poId === po.id).map((r) => r.date);
  if (po.siteReceipt) dates.push(po.siteReceipt.at);
  return dates.sort().reverse()[0];
}

export interface DeliveryRecord {
  po: PurchaseOrder;
  receivedAt: string;
  daysLate: number;
  late: boolean;
}

/** Fully delivered orders with a receipt date, compared with their promised date (ETA). */
export function deliveryHistory(data: Pick<PredictionData, 'purchaseOrders' | 'goodsReceipts'>): DeliveryRecord[] {
  return data.purchaseOrders.flatMap((po) => {
    if (po.delivery !== 'delivered') return [];
    const at = receivedAt(po, data.goodsReceipts);
    if (!at) return [];
    const daysLate = daysFrom(po.eta, at);
    return [{ po, receivedAt: at, daysLate, late: daysLate >= LATE_GRACE_DAYS }];
  });
}

export interface SupplierRecord {
  supplierId: string;
  delivered: number;
  late: number;
  /** Share of delivered orders that arrived late. */
  lateShare: number;
  averageDaysLate: number;
  lateOrders: PurchaseOrder[];
}

export function supplierLateness(history: DeliveryRecord[], supplierId: string): SupplierRecord {
  const own = history.filter((d) => d.po.supplierId === supplierId);
  const late = own.filter((d) => d.late);
  return {
    supplierId,
    delivered: own.length,
    late: late.length,
    lateShare: own.length ? late.length / own.length : 0,
    averageDaysLate: late.length ? Math.round(late.reduce((s, d) => s + d.daysLate, 0) / late.length) : 0,
    lateOrders: late.map((d) => d.po)
  };
}

/** The supplier an item is usually bought from: the latest order that carried it. */
function usualSupplier(data: Pick<PredictionData, 'purchaseOrders' | 'suppliers'>, model: string) {
  const latest = data.purchaseOrders
    .filter((po) => po.lines.some((l) => l.model === model))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return latest && data.suppliers.find((s) => s.id === latest.supplierId);
}

/** The typical lead time across active suppliers, when an item has never been ordered. */
function medianLeadDays(data: Pick<PredictionData, 'suppliers'>) {
  const days = data.suppliers
    .filter((s) => s.status === 'active')
    .map((s) => s.leadDays)
    .sort((a, b) => a - b);
  return days.length ? days[Math.floor(days.length / 2)] : 14;
}

/** Open material requests (not yet received or allocated). */
const OPEN_MR: MaterialRequest['status'][] = ['sent', 'inProcurement'];
/** Minimum-stock replenishment requests have no project: they refill the store, they are not demand on it. */
const isReplenishment = (mr: MaterialRequest) => !mr.projectId;

const isOpenPo = (po: PurchaseOrder) => po.status !== 'rejected' && po.delivery !== 'delivered';
const remainingQty = (po: PurchaseOrder) => po.lines.reduce((s, l) => s + Math.max(0, l.qty - l.received), 0);
const remainingValue = (po: PurchaseOrder) =>
  po.lines.reduce((s, l) => s + Math.max(0, l.qty - l.received) * (l.unitPrice ?? l.unitCost), 0);

/** Projects still being delivered. */
const isActive = (p: Project) => p.status !== 'completed' && p.status !== 'onHold';

/* ---------- 1. Project delay ---------- */

/** Completed tasks with planned and actual finish dates, company-wide: the delay history. */
function taskHistory(tasks: TechTask[]) {
  const done = tasks.filter((t) => t.status === 'done' && t.plannedFinish && t.actualFinish);
  const late = done.filter((t) => daysFrom(t.plannedFinish!, t.actualFinish!) >= LATE_GRACE_DAYS);
  return { count: done.length, late: late.length, lateShare: done.length ? late.length / done.length : 0 };
}

export function projectDelaySignal(data: PredictionData, p: Project): PredictionSignal | undefined {
  const now = data.now.getTime();
  const history = taskHistory(data.tasks);
  const signs: Sign[] = [];
  const sources: AiSource[] = [projectSource(p)];
  const tasks = data.tasks.filter((t) => t.projectId === p.id);
  const open = tasks.filter((t) => t.status !== 'done');

  // Overdue open tasks.
  const overdue = open.filter((t) => new Date(t.plannedFinish ?? t.due).getTime() < now);
  if (overdue.length > 0) {
    const worst = Math.max(1, ...overdue.map((t) => daysFrom(t.plannedFinish ?? t.due, now)));
    signs.push({
      weight: Math.min(0.45, 0.2 + 0.08 * (overdue.length - 1) + 0.01 * worst),
      reason: msg('reason.overdueTasks', { count: overdue.length, days: worst })
    });
    overdue.slice(0, 3).forEach((t) => sources.push(taskSource(t)));
  }

  // Planned vs actual: tasks that started late, or have not started after their planned start.
  const slipped = open.filter((t) => {
    if (!t.plannedStart || overdue.includes(t)) return false;
    const started = t.actualStart ? new Date(t.actualStart).getTime() : undefined;
    const planned = new Date(t.plannedStart).getTime();
    return started !== undefined ? started - planned >= LATE_GRACE_DAYS * DAY : now - planned >= LATE_GRACE_DAYS * DAY;
  });
  if (slipped.length > 0) {
    signs.push({
      weight: Math.min(0.25, 0.08 * slipped.length),
      reason: msg('reason.slippedStarts', { count: slipped.length })
    });
    slipped.slice(0, 2).forEach((t) => sources.push(taskSource(t)));
  }

  // Delay records the PM has not closed.
  const openDelays = (p.delayRecords ?? []).filter((d) => d.status !== 'resolved');
  if (openDelays.length > 0) {
    signs.push({
      weight: 0.3,
      reason: msg('reason.openDelayRecords', {
        count: openDelays.length,
        cause: { label: `ai.assistant.a.cause.${openDelays[0].cause}` }
      })
    });
  }

  // Material shortages: an open order that arrives after the task that needs it should finish, or is already late.
  const openPos = data.purchaseOrders.filter((po) => po.projectId === p.id && isOpenPo(po) && remainingQty(po) > 0);
  const deliveries = deliveryHistory(data);
  for (const po of openPos) {
    const task = open.find(
      (t) => t.purchaseOrderId === po.id || (t.materialRequestId && t.materialRequestId === po.mrId)
    );
    const finish = task?.plannedFinish ?? task?.due;
    const eta = new Date(po.eta).getTime();
    if (task && finish && eta > new Date(finish).getTime()) {
      signs.push({
        weight: 0.35,
        reason: msg('reason.poAfterTask', {
          po: po.code,
          qty: remainingQty(po),
          task: task.code,
          eta: { date: po.eta },
          days: daysFrom(finish, po.eta)
        })
      });
      sources.push(poSource(po), taskSource(task));
    } else if (eta < now) {
      signs.push({
        weight: 0.25,
        reason: msg('reason.poOverdue', { po: po.code, qty: remainingQty(po), days: daysFrom(po.eta, now) })
      });
      sources.push(poSource(po));
    }
    // The supplier's own record on earlier orders.
    const supplier = data.suppliers.find((s) => s.id === po.supplierId);
    const record = supplierLateness(
      deliveries.filter((d) => d.po.id !== po.id),
      po.supplierId
    );
    if (supplier && record.late > 0) {
      const statistical = record.delivered >= need(data).supplier;
      signs.push({
        weight: statistical ? 0.4 * record.lateShare : 0.1,
        reason: msg(statistical ? 'reason.supplierLateShare' : 'reason.supplierLateFew', {
          supplier: supplier.code,
          late: record.late,
          count: record.delivered,
          share: pct(record.lateShare),
          days: record.averageDaysLate
        })
      });
      sources.push(supplierSource(supplier), ...record.lateOrders.slice(0, 2).map(poSource));
    }
  }

  // Material requested but not ordered yet, needed sooner than the supplier usually delivers.
  const ordered = new Set(data.purchaseOrders.filter((po) => po.status !== 'rejected').map((po) => po.mrId));
  const waiting = data.materialRequests.filter(
    (mr) => mr.projectId === p.id && OPEN_MR.includes(mr.status) && !ordered.has(mr.id)
  );
  for (const mr of waiting) {
    const qty = mr.lines.reduce((sum, l) => sum + shortageOf(l), 0);
    if (qty === 0) continue;
    const lead = Math.max(...mr.lines.map((l) => usualSupplier(data, l.model)?.leadDays ?? medianLeadDays(data)));
    const daysLeft = daysFrom(now, mr.neededBy);
    if (daysLeft < lead) {
      signs.push({
        weight: daysLeft < 0 ? 0.35 : 0.25,
        reason: msg('reason.mrNotOrdered', { mr: mr.code, qty, days: Math.max(0, daysLeft), lead })
      });
      sources.push(mrSource(mr));
    }
  }

  // Team still waiting for the Technical Manager.
  if (p.teamAssignment?.status === 'pending') {
    signs.push({ weight: 0.15, reason: msg('reason.teamPending') });
  }

  // Approved progress behind the share of time already used.
  const start = new Date(p.startDate).getTime();
  const end = new Date(p.endDate).getTime();
  const elapsed = Math.max(0, Math.min(1, (now - start) / Math.max(end - start, DAY)));
  const progress = projectProgress(p) / 100;
  const gap = elapsed - progress;
  if (now > end) {
    signs.push({
      weight: 0.6,
      reason: msg('reason.pastEndDate', { days: daysFrom(end, now), progress: pct(progress) })
    });
  } else if (gap > 0.08) {
    signs.push({
      weight: Math.min(0.5, gap * 1.2),
      reason: msg('reason.progressBehind', { progress: pct(progress), elapsed: pct(elapsed) })
    });
  }

  if (signs.length === 0) return undefined;

  // Earlier delays on the same project, closed: context only.
  const resolved = (p.delayRecords ?? []).filter((d) => d.status === 'resolved');
  const extraReasons = resolved.length ? [msg('reason.resolvedDelays', { count: resolved.length })] : [];
  // Orders for this project that already arrived late: the same suppliers may supply the rest.
  deliveries
    .filter((d) => d.late && d.po.projectId === p.id)
    .slice(0, 2)
    .forEach((d) => {
      const supplier = data.suppliers.find((x) => x.id === d.po.supplierId);
      extraReasons.push(
        msg('reason.pastLateDelivery', { po: d.po.code, supplier: supplier?.code ?? '', days: d.daysLate })
      );
      sources.push(poSource(d.po), ...(supplier ? [supplierSource(supplier)] : []));
    });

  return signal({
    kind: 'projectDelay',
    subject: projectSource(p),
    base: history.lateShare,
    signs,
    history: { count: history.count, required: need(data).tasks },
    extraReasons: [
      ...(history.count >= need(data).tasks
        ? [msg('reason.taskBaseRate', { late: history.late, count: history.count, share: pct(history.lateShare) })]
        : []),
      ...extraReasons
    ],
    limits: [msg('limits.delay')],
    sources
  });
}

/* ---------- 2. Budget overrun ---------- */

function budgetHistory(data: PredictionData) {
  const done = data.projects.filter((p) => p.status === 'completed' && budgetFigures(p).current > 0);
  const over = done.filter((p) => financials(p, data.costPostings).cost > budgetFigures(p).current);
  return { count: done.length, over: over.length, share: done.length ? over.length / done.length : 0 };
}

/** Approved orders not yet delivered: money the project has committed but not yet spent. */
export function committedCost(data: Pick<PredictionData, 'purchaseOrders'>, projectId: string) {
  const open = data.purchaseOrders.filter(
    (po) => po.projectId === projectId && po.status === 'approved' && isOpenPo(po)
  );
  return { amount: open.reduce((s, po) => s + remainingValue(po), 0), orders: open };
}

export function budgetOverrunSignal(data: PredictionData, p: Project): PredictionSignal | undefined {
  const { current: budget } = budgetFigures(p);
  if (budget <= 0) return undefined;
  const history = budgetHistory(data);
  const fin = financials(p, data.costPostings);
  const committed = committedCost(data, p.id);
  const exposure = (fin.cost + committed.amount) / budget;
  const progress = projectProgress(p) / 100;
  const signs: Sign[] = [];

  if (exposure >= 0.85) {
    signs.push({
      weight: exposure >= 1 ? 0.6 : exposure >= 0.95 ? 0.4 : 0.2,
      reason: msg('reason.exposure', {
        actual: money(fin.cost),
        committed: money(committed.amount),
        budget: money(budget),
        share: pct(exposure)
      })
    });
  }

  // Burn rate: labour and other costs accrue with the work, so project them to completion from approved progress.
  const plannedServices = p.budget.labor + p.budget.subcontract + p.budget.other;
  const spentServices = fin.labor + fin.other;
  if (progress >= 0.2 && plannedServices > 0) {
    const projectedServices = spentServices / progress;
    const projectedTotal =
      Math.max(fin.material + committed.amount, p.budget.material) + Math.max(projectedServices, plannedServices);
    const ratio = projectedTotal / budget;
    if (ratio > 1.02) {
      signs.push({
        weight: Math.min(0.5, (ratio - 1) * 1.5),
        reason: msg('reason.burnRate', {
          spent: pct(spentServices / plannedServices),
          progress: pct(progress),
          forecast: money(projectedTotal),
          share: pct(ratio)
        })
      });
    }
  }

  if (signs.length === 0) return undefined;
  return signal({
    kind: 'budgetOverrun',
    subject: projectSource(p),
    base: history.share,
    signs,
    history: { count: history.count, required: need(data).projects },
    extraReasons:
      history.count >= need(data).projects
        ? [msg('reason.projectBaseRate', { over: history.over, count: history.count, share: pct(history.share) })]
        : [],
    limits: [msg('limits.budget')],
    sources: [projectSource(p), ...committed.orders.slice(0, 3).map(poSource)]
  });
}

/* ---------- 3. Stock shortage ---------- */

function stockShortageSignal(
  data: PredictionData,
  item: InventoryItem,
  deliveries = deliveryHistory(data)
): PredictionSignal | undefined {
  const now = data.now.getTime();
  const onHand = totalStock(item);
  const demandLines = data.materialRequests
    .filter((mr) => OPEN_MR.includes(mr.status) && !isReplenishment(mr))
    .flatMap((mr) => mr.lines.filter((l) => l.model === item.model).map((l) => ({ mr, qty: shortageOf(l) })))
    .filter((d) => d.qty > 0);
  const demand = demandLines.reduce((s, d) => s + d.qty, 0);
  if (demand === 0 && onHand >= item.minStock) return undefined;

  const incomingPos = data.purchaseOrders.filter((po) => isOpenPo(po) && po.lines.some((l) => l.model === item.model));
  const incoming = incomingPos.reduce(
    (s, po) =>
      s + po.lines.filter((l) => l.model === item.model).reduce((q, l) => q + Math.max(0, l.qty - l.received), 0),
    0
  );
  const projected = onHand + incoming - demand;

  const supplier = usualSupplier(data, item.model);
  const itemHistory = deliveries.filter((d) => d.po.lines.some((l) => l.model === item.model));
  const itemLate = itemHistory.filter((d) => d.late).length;

  const signs: Sign[] = [];
  const sources: AiSource[] = [];
  if (onHand < item.minStock) {
    signs.push({
      weight: onHand === 0 ? 0.45 : 0.3,
      reason: msg('reason.belowMinimum', { onHand, min: item.minStock })
    });
  }
  if (projected < 0) {
    signs.push({ weight: 0.45, reason: msg('reason.demandExceeds', { demand, onHand, incoming }) });
  } else if (demand > 0 && projected < item.minStock) {
    signs.push({ weight: 0.2, reason: msg('reason.demandBelowMin', { demand, projected, min: item.minStock }) });
  }
  demandLines.slice(0, 3).forEach((d) => sources.push(mrSource(d.mr)));
  incomingPos.slice(0, 2).forEach((po) => sources.push(poSource(po)));

  if (supplier) {
    const earliest = demandLines.map((d) => d.mr.neededBy).sort()[0];
    if (earliest && projected < 0) {
      const daysLeft = daysFrom(now, earliest);
      if (daysLeft < supplier.leadDays) {
        signs.push({
          weight: 0.25,
          reason: msg('reason.leadTime', {
            supplier: supplier.code,
            lead: supplier.leadDays,
            days: Math.max(0, daysLeft)
          })
        });
      }
    }
    const record = supplierLateness(deliveries, supplier.id);
    if (record.late > 0) {
      const statistical = record.delivered >= need(data).supplier;
      signs.push({
        weight: statistical ? 0.3 * record.lateShare : 0.1,
        reason: msg(statistical ? 'reason.supplierLateShare' : 'reason.supplierLateFew', {
          supplier: supplier.code,
          late: record.late,
          count: record.delivered,
          share: pct(record.lateShare),
          days: record.averageDaysLate
        })
      });
    }
    sources.push(supplierSource(supplier));
  }

  if (signs.length === 0) return undefined;
  // A minimum-stock request already raised: context, it refills the store once it is ordered and received.
  const replenishment = data.materialRequests.filter(
    (mr) => OPEN_MR.includes(mr.status) && isReplenishment(mr) && mr.lines.some((l) => l.model === item.model)
  );
  replenishment.forEach((mr) => sources.push(mrSource(mr)));
  const subject: AiSource = { kind: 'inventory', id: item.sku, label: item.sku, href: '/store/inventory' };
  return signal({
    kind: 'stockShortage',
    subject,
    base: itemHistory.length ? itemLate / itemHistory.length : 0,
    signs,
    history: { count: itemHistory.length, required: need(data).item },
    extraReasons: replenishment.slice(0, 1).map((mr) =>
      msg('reason.replenishmentPending', {
        mr: mr.code,
        qty: mr.lines.filter((l) => l.model === item.model).reduce((sum, l) => sum + l.qty, 0)
      })
    ),
    limits: [msg('limits.stock')],
    sources: [subject, ...sources]
  });
}

/* ---------- 4. Cash-flow pressure ---------- */

const CASH_WINDOWS = [30, 60] as const;
const OPEN_INVOICE: Invoice['status'][] = ['sent', 'partial', 'overdue'];
const OPEN_BILL: Bill['status'][] = ['open', 'partial', 'overdue'];
/** Rule-based share of an invoice expected to be collected, by how overdue it is. */
const RULE_COLLECTION = { notDue: 0.85, d30: 0.7, d90: 0.45, older: 0.2 };

/** Paid invoices and whether the last verified receipt came within 30 days of the due date. */
function collectionHistory(data: Pick<PredictionData, 'invoices' | 'payments'>) {
  const paid = data.invoices.flatMap((inv) => {
    if (inv.status !== 'paid') return [];
    const last = data.payments
      .filter((p) => p.invoiceId === inv.id && p.direction === 'in' && p.status === 'verified')
      .map((p) => p.verifiedAt ?? p.date)
      .sort()
      .reverse()[0];
    return last ? [{ inv, onTime: daysFrom(inv.dueDate, last) <= 30 }] : [];
  });
  const onTime = paid.filter((x) => x.onTime).length;
  return { count: paid.length, onTime, share: paid.length ? onTime / paid.length : 0 };
}

export interface CashWindow {
  days: number;
  expectedIn: number;
  dueIn: number;
  out: number;
  payables: number;
  approvedPayments: number;
  payroll: number;
  /** (cash + expected inflows) / outflows; Infinity when nothing is due. */
  coverage: number;
}

export function cashWindow(data: PredictionData, days: number, collectionRate?: number): CashWindow {
  const now = data.now.getTime();
  const until = now + days * DAY;
  const factor = (overdueDays: number) => {
    const scale = collectionRate === undefined ? 1 : collectionRate / RULE_COLLECTION.notDue;
    const base =
      overdueDays <= 0
        ? RULE_COLLECTION.notDue
        : overdueDays <= 30
          ? RULE_COLLECTION.d30
          : overdueDays <= 90
            ? RULE_COLLECTION.d90
            : RULE_COLLECTION.older;
    return Math.min(1, base * scale);
  };
  const receivables = data.invoices.filter(
    (i) => OPEN_INVOICE.includes(i.status) && openBalance(i) > 0 && new Date(i.dueDate).getTime() <= until
  );
  const dueIn = receivables.reduce((s, i) => s + openBalance(i), 0);
  const expectedIn = receivables.reduce((s, i) => s + openBalance(i) * factor(daysFrom(i.dueDate, now)), 0);

  // Approved outgoing payments waiting for the Accountant to execute them: due now.
  const approved = data.payments.filter((p) => p.direction === 'out' && p.status === 'approved');
  const approvedPayments = approved.reduce((s, p) => s + p.amount, 0);
  // Supplier bills due in the window, less what an approved or pending payment already covers.
  const covered = (billId: string) =>
    data.payments
      .filter(
        (p) =>
          p.billId === billId && p.direction === 'out' && (p.status === 'approved' || p.status === 'pendingApproval')
      )
      .reduce((s, p) => s + p.amount, 0);
  const payables = data.bills
    .filter((b) => OPEN_BILL.includes(b.status) && new Date(b.dueDate).getTime() <= until)
    .reduce((s, b) => s + Math.max(0, b.amount - b.paid - covered(b.id)), 0);
  // Payroll: one run at each month end in the window, plus approved runs not yet paid.
  let monthEnds = 0;
  const cursor = new Date(now);
  for (let i = 0; i < 4; i++) {
    const end = Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1 + i, 0);
    if (end >= now && end <= until) monthEnds++;
  }
  const payroll = data.monthlyPayroll * (monthEnds + data.unpaidPayrollRuns);
  const out = approvedPayments + payables + payroll;
  const available = (data.cashBalance ?? 0) + expectedIn;
  return {
    days,
    expectedIn,
    dueIn,
    out,
    payables,
    approvedPayments,
    payroll,
    coverage: out > 0 ? available / out : Number.POSITIVE_INFINITY
  };
}

const coverageWeight = (coverage: number) => (coverage < 1 ? 0.75 : coverage < 1.25 ? 0.45 : coverage < 1.5 ? 0.2 : 0);

export function cashFlowSignal(data: PredictionData): PredictionSignal | undefined {
  const history = collectionHistory(data);
  const statistical = history.count >= need(data).collections;
  const windows = CASH_WINDOWS.map((d) => cashWindow(data, d, statistical ? history.share : undefined));
  const subject: AiSource = { kind: 'finance', id: 'CASH', label: '', href: '/finance/payments' };
  const signs: Sign[] = [];
  // The tightest window drives the estimate; every window is listed.
  const worst = windows.reduce((a, b) => (coverageWeight(b.coverage) > coverageWeight(a.coverage) ? b : a));
  const weight = coverageWeight(worst.coverage);
  if (weight > 0) {
    signs.push({
      weight,
      reason: msg('reason.cashCoverage', {
        days: worst.days,
        cash: money(data.cashBalance ?? 0),
        inflow: money(worst.expectedIn),
        outflow: money(worst.out)
      })
    });
  }
  const overdue = data.invoices.filter((i) => i.status === 'overdue' && openBalance(i) > 0);
  const overdueAmount = overdue.reduce((s, i) => s + openBalance(i), 0);
  if (overdueAmount > 0 && weight > 0) {
    signs.push({
      weight: 0.1,
      reason: msg('reason.overdueReceivables', { count: overdue.length, amount: money(overdueAmount) })
    });
  }
  if (signs.length === 0) return undefined;
  const windowReasons = windows.map((w) =>
    msg('reason.cashWindow', {
      days: w.days,
      inflow: money(w.expectedIn),
      due: money(w.dueIn),
      payables: money(w.payables),
      approved: money(w.approvedPayments),
      payroll: money(w.payroll)
    })
  );
  return signal({
    kind: 'cashFlowPressure',
    subject,
    base: 0.05,
    signs,
    history: { count: history.count, required: need(data).collections },
    extraReasons: [
      ...windowReasons,
      ...(statistical
        ? [msg('reason.collectionRate', { onTime: history.onTime, count: history.count, share: pct(history.share) })]
        : [])
    ],
    limits: [msg('limits.cash'), ...(data.cashBalance === undefined ? [msg('limits.noBooks')] : [])],
    sources: [
      subject,
      { kind: 'invoice', id: 'AR', label: '', href: '/finance/receivables' },
      { kind: 'finance', id: 'AP', label: '', href: '/finance/payables' }
    ]
  });
}

/* ---------- all signals ---------- */

const rank = (a: PredictionSignal, b: PredictionSignal) => b.probability - a.probability || a.id.localeCompare(b.id);

/** The signals of the requested kinds worth showing, most likely first. */
export function predict(data: PredictionData, kinds: PredictionKind[]): PredictionsResult {
  const want = new Set(kinds);
  const active = data.projects.filter(isActive);
  const deliveries = deliveryHistory(data);
  const all: (PredictionSignal | undefined)[] = [
    ...(want.has('projectDelay') ? active.map((p) => projectDelaySignal(data, p)) : []),
    ...(want.has('budgetOverrun') ? active.map((p) => budgetOverrunSignal(data, p)) : []),
    ...(want.has('stockShortage') ? data.inventory.map((i) => stockShortageSignal(data, i, deliveries)) : []),
    ...(want.has('cashFlowPressure') ? [cashFlowSignal(data)] : [])
  ];
  // AI-06: shown from, and graded at, the approved thresholds.
  const thresholds = data.thresholds ?? DEFAULT_THRESHOLDS;
  return {
    generatedAt: data.now.toISOString(),
    kinds,
    signals: all
      .filter((s): s is PredictionSignal => !!s && s.probability >= thresholds.showFrom)
      .map((s) => ({ ...s, level: levelAt(s.probability, thresholds) }))
      .sort(rank)
  };
}
