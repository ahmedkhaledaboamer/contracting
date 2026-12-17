import type { PurchaseOrder, PurchaseRequest } from '../../types/operations';

const live = (o: PurchaseOrder) => o.status === 'approved';

/** The last unit price of each model on these orders, with the one before it. */
export function lastPrices(orders: PurchaseOrder[]): { model: string; price: number; before?: number; date: string }[] {
  const out = new Map<string, { model: string; price: number; before?: number; date: string }>();
  orders
    .filter(live)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach((o) =>
      o.lines.forEach((l) => {
        const key = l.model.toLowerCase();
        out.set(key, { model: l.model, price: l.unitPrice, before: out.get(key)?.price, date: o.createdAt });
      })
    );
  return [...out.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** SRF-02: what purchases charge to each cost centre; rejected requests do not count. */
export function spendByCentre(requests: PurchaseRequest[]): { id: string; value: number }[] {
  const out = new Map<string, number>();
  requests
    .filter((r) => r.status !== 'rejected')
    .forEach((r) => r.costCentres?.forEach((c) => out.set(c.id, (out.get(c.id) ?? 0) + (r.value * c.percent) / 100)));
  return [...out].map(([id, value]) => ({ id, value })).sort((a, b) => b.value - a.value);
}
