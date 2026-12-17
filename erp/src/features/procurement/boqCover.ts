import type { MaterialRequest, Project, StockReturn } from '../../types/operations';
import { allowedQty } from './waste';

type Counted = { model: string; qty: number };

const byModel = (rows: Counted[]) => {
  const out = new Map<string, number>();
  rows.forEach((r) => out.set(r.model.toLowerCase(), (out.get(r.model.toLowerCase()) ?? 0) + r.qty));
  return out;
};

/** What of each BOQ model a project still needs: its BOQ less every request that counts, plus what came back. */
export function boqRemaining(
  p: Pick<Project, 'id' | 'boqItems'>,
  requests: Pick<MaterialRequest, 'projectId' | 'status' | 'lines'>[],
  returns: Pick<StockReturn, 'projectId' | 'status' | 'model' | 'qty'>[] = []
): Map<string, number> {
  const asked = byModel(
    requests
      .filter((m) => m.projectId === p.id && m.status !== 'rejected' && m.status !== 'cancelled')
      .flatMap((m) => m.lines)
      // PRJ-05: a substituted line still uses up the BOQ line of what it replaced.
      .map((l) => (l.original ? { ...l, model: l.original.model } : l))
  );
  const back = byModel(returns.filter((r) => r.projectId === p.id && r.status === 'approved'));
  return new Map(
    [...byModel(p.boqItems)].map(([model, qty]) => [model, qty - (asked.get(model) ?? 0) + (back.get(model) ?? 0)])
  );
}

/**
 * Whether the lines ask for more than the BOQ still needs, with the waste allowed on it: one percent for all (Settings ›
 * Automation) or, PRJ-06, per model (the item's own, else the setting's: `wastePercentFor`).
 */
export function overBoq(
  p: Pick<Project, 'id' | 'boqItems'>,
  lines: Counted[],
  requests: Parameters<typeof boqRemaining>[1],
  returns?: Parameters<typeof boqRemaining>[2],
  wastePercent: number | ((model: string) => number) = 0
): boolean {
  const percentOf = typeof wastePercent === 'number' ? () => wastePercent : wastePercent;
  const boqItems = p.boqItems.map((i) => ({ ...i }));
  const total = byModel(boqItems);
  boqItems.forEach((i) => {
    const key = i.model.toLowerCase();
    const qty = total.get(key) ?? 0;
    // The allowance counts once per model, rounded up.
    i.qty += allowedQty(qty, percentOf(i.model)) - qty;
    total.set(key, 0);
  });
  const left = boqRemaining({ id: p.id, boqItems }, requests, returns);
  return [...byModel(lines)].some(([model, qty]) => qty > (left.get(model) ?? 0));
}
