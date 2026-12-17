import type { L } from '../../types/domain';
import type {
  InventoryItem,
  MaterialRequest,
  Project,
  PurchaseOrder,
  StockMovement,
  StockReturn
} from '../../types/operations';
import { qtyOf } from '../store/quantity';
import { allowedQty, wastePercentFor } from '../procurement/waste';

/*
 * PRJ-06: the site reconciliation of a project, per model: the BOQ quantity with its waste allowance (the item's own
 * percent or the setting's) against what was issued (from stock, or delivered straight to site), returned, consumed
 * (issued less returned) and accepted as installed. What is consumed beyond the allowance is flagged; material outside
 * the BOQ is shown as such. An approved substitute (PRJ-05) counts under the BOQ item it replaced, shown there as a
 * sub-line, never as material outside the BOQ. As the backend's Projects/Services/MaterialReconciliationService.php.
 */

export type ReconciliationStatus = 'ok' | 'over' | 'nonBoq';

/** PRJ-05: a substitute issued in place of the BOQ item, counted in its line's figures. */
export interface ReconciliationSubstitute {
  model: string;
  name: L;
  issuedQty: number;
  returnedQty: number;
  consumedQty: number;
}

export interface ReconciliationLine {
  model: string;
  name: L;
  boqQty: number;
  wastePercent: number;
  /** The BOQ quantity with its allowance, rounded up. */
  allowedQty: number;
  issuedQty: number;
  returnedQty: number;
  /** Issued less returned. */
  consumedQty: number;
  /** Accepted as installed on approved progress reports. */
  installedQty: number;
  /** Consumed and not installed: on site, wasted or unexplained. */
  siteQty: number;
  /** Consumed beyond the allowance. */
  overQty: number;
  status: ReconciliationStatus;
  /** Substitutes issued in place of this BOQ item. */
  substitutes?: ReconciliationSubstitute[];
}

export interface MaterialReconciliation {
  projectId: string;
  lines: ReconciliationLine[];
}

export interface ReconciliationSources {
  inventory: Pick<InventoryItem, 'id' | 'model' | 'name' | 'wastePercent'>[];
  stockMovements: Pick<StockMovement, 'kind' | 'projectId' | 'itemId' | 'qty'>[];
  purchaseOrders: Pick<PurchaseOrder, 'projectId' | 'directToSite' | 'lines'>[];
  stockReturns: Pick<StockReturn, 'projectId' | 'status' | 'model' | 'name' | 'qty'>[];
  /** The project's material requests: their approved substitutes say which BOQ item a substitute stands for. */
  materialRequests?: Pick<MaterialRequest, 'projectId' | 'lines'>[];
  wastePercent: number;
}

export function materialReconciliation(
  p: Pick<Project, 'id' | 'boqItems' | 'progressSubmissions'>,
  src: ReconciliationSources
): MaterialReconciliation {
  const key = (m: string) => m.toLowerCase();
  const names = new Map<string, { model: string; name: L }>();
  const add = (map: Map<string, number>, k: string, n: number) => map.set(k, (map.get(k) ?? 0) + n);
  const name = (k: string, model: string, label: L) => {
    if (!names.has(k)) names.set(k, { model, name: label });
  };
  const boq = new Map<string, number>();
  p.boqItems.forEach((i) => {
    add(boq, key(i.model), i.qty);
    name(key(i.model), i.model, i.name);
  });
  // PRJ-05: a substitute (not itself in the BOQ) counts under the BOQ item it replaced; one standing in for several
  // counts under the first.
  const standsFor = new Map<string, string>();
  (src.materialRequests ?? [])
    .filter((r) => r.projectId === p.id)
    .flatMap((r) => r.lines)
    .filter((l) => l.original && l.substitute?.status === 'approved')
    .forEach((l) => {
      const sub = key(l.model);
      const boqModel = p.boqItems.find((i) => i.id === l.boqItemId)?.model ?? l.original!.model;
      if (!boq.has(sub) && boq.has(key(boqModel)) && !standsFor.has(sub)) standsFor.set(sub, key(boqModel));
    });
  const subNames = new Map<string, { model: string; name: L }>();
  const subIssued = new Map<string, number>();
  const subReturned = new Map<string, number>();
  /** Where a quantity of a model counts: its BOQ item when it is a substitute, else its own line. */
  const count = (map: Map<string, number>, subMap: Map<string, number>, model: string, label: L, qty: number) => {
    const k = key(model);
    const to = standsFor.get(k);
    if (to) {
      add(map, to, qty);
      add(subMap, k, qty);
      if (!subNames.has(k)) subNames.set(k, { model, name: label });
    } else {
      add(map, k, qty);
      name(k, model, label);
    }
  };
  const issued = new Map<string, number>();
  src.stockMovements
    .filter((m) => m.projectId === p.id && m.kind === 'allocation')
    .forEach((m) => {
      const item = src.inventory.find((i) => i.id === m.itemId);
      if (!item) return;
      count(issued, subIssued, item.model, item.name, m.qty);
    });
  // Delivered straight to site: issued to the project without passing through the store.
  src.purchaseOrders
    .filter((o) => o.projectId === p.id && o.directToSite)
    .flatMap((o) => o.lines)
    .filter((l) => l.received > 0)
    .forEach((l) => count(issued, subIssued, l.model, l.name, l.received));
  const returned = new Map<string, number>();
  src.stockReturns
    .filter((r) => r.projectId === p.id && r.status === 'approved')
    .forEach((r) => count(returned, subReturned, r.model, r.name, r.qty));
  const installed = new Map<string, number>();
  p.progressSubmissions
    .filter((s) => s.status === 'approved' && s.boqItemId)
    .forEach((s) => {
      const item = p.boqItems.find((i) => i.id === s.boqItemId);
      if (item) add(installed, key(item.model), s.executedQty ?? 0);
    });
  const percentOf = wastePercentFor(src.inventory, src.wastePercent);
  const lines = [...names].map(([k, n]): ReconciliationLine => {
    const wastePercent = percentOf(n.model);
    const boqQty = qtyOf(boq.get(k) ?? 0);
    const allowed = allowedQty(boqQty, wastePercent);
    const consumedQty = qtyOf((issued.get(k) ?? 0) - (returned.get(k) ?? 0));
    const installedQty = qtyOf(installed.get(k) ?? 0);
    const substitutes = [...subNames]
      .filter(([sub]) => standsFor.get(sub) === k)
      .map(([sub, s]): ReconciliationSubstitute => {
        const issuedQty = qtyOf(subIssued.get(sub) ?? 0);
        const returnedQty = qtyOf(subReturned.get(sub) ?? 0);
        return { model: s.model, name: s.name, issuedQty, returnedQty, consumedQty: qtyOf(issuedQty - returnedQty) };
      });
    return {
      model: n.model,
      name: n.name,
      boqQty,
      wastePercent,
      allowedQty: allowed,
      issuedQty: qtyOf(issued.get(k) ?? 0),
      returnedQty: qtyOf(returned.get(k) ?? 0),
      consumedQty,
      installedQty,
      siteQty: qtyOf(consumedQty - installedQty),
      overQty: qtyOf(Math.max(0, consumedQty - allowed)),
      status: boqQty <= 0 ? 'nonBoq' : consumedQty > allowed ? 'over' : 'ok',
      ...(substitutes.length ? { substitutes } : {})
    };
  });
  return { projectId: p.id, lines };
}
