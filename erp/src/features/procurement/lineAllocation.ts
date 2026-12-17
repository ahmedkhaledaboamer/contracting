import type { LineShare, LineShareInput, ShareSplit } from '../../types/operations';

/*
 * PRC-01: a purchase order line split across projects, cost centres and general stock (the backend's
 * Procurement/Support/LineAllocation.php). A project share is set aside for that project when the goods arrive, a
 * cost-centre share is charged to it then, a share naming neither is general stock (not expensed until issued). The
 * shares add up to the line exactly.
 */

const q3 = (n: number) => Math.round(n * 1000) / 1000 + 0;
const isWhole = (n: number) => Math.floor(n) === n;

/**
 * The shares as entered (all by quantity or all by percent), made whole: quantities from percents (the last share
 * takes the rounding), each share's percent of the line.
 */
export function normalizeShares(rows: LineShareInput[], lineQty: number): LineShare[] {
  if (rows.length === 0) return [];
  const byPercent = rows[0].percent !== undefined && rows[0].qty === undefined;
  const seen = new Set<string>();
  const parsed = rows.map((r) => {
    const projectId = (r.projectId ?? '').trim();
    const costCentre = (r.costCentre ?? '').trim();
    if (projectId && costCentre) throw new Error('proc.alloc.err.target');
    const key = projectId ? `p:${projectId}` : costCentre ? `c:${costCentre}` : 'stock';
    if (seen.has(key)) throw new Error('proc.alloc.err.duplicate');
    seen.add(key);
    if (byPercent === (r.qty !== undefined) || (byPercent && r.percent === undefined))
      throw new Error('proc.alloc.err.basis');
    const amount = Number(byPercent ? r.percent : r.qty);
    if (!(amount > 0)) throw new Error('proc.alloc.err.sum');
    return { ...(projectId ? { projectId } : {}), ...(costCentre ? { costCentre } : {}), amount };
  });
  const total = parsed.reduce((s, r) => s + r.amount, 0);
  if (byPercent ? Math.abs(total - 100) > 0.01 : Math.abs(total - lineQty) > 0.0005)
    throw new Error('proc.alloc.err.sum');
  let left = lineQty;
  return parsed.map(({ amount, ...r }, i) => {
    const qty = i === parsed.length - 1 ? left : byPercent ? q3((lineQty * amount) / 100) : amount;
    left = q3(left - qty);
    if (isWhole(lineQty) && !isWhole(qty)) throw new Error('proc.alloc.err.whole');
    return {
      ...r,
      qty: q3(qty),
      percent: Math.round((lineQty > 0 ? (qty * 100) / lineQty : 0) * 100) / 100,
      received: 0
    };
  });
}

/**
 * What of `take` arriving now goes to each share: in proportion to what each still waits for, whole units staying
 * whole; what rounding leaves goes to the first shares still waiting.
 */
export function splitArrival(rows: Pick<LineShare, 'qty' | 'received'>[], take: number): number[] {
  const rem = rows.map((r) => Math.max(0, r.qty - (r.received ?? 0)));
  const total = rem.reduce((s, n) => s + n, 0);
  if (total <= 0) return rows.map(() => 0);
  const whole = isWhole(take) && rem.every(isWhole);
  const parts = rem.map((q) => Math.min(q, whole ? Math.floor((take * q) / total) : q3((take * q) / total)));
  let left = q3(take - parts.reduce((s, n) => s + n, 0));
  for (let i = 0; i < parts.length && left > 0; i++) {
    const more = Math.min(rem[i] - parts[i], left);
    parts[i] = q3(parts[i] + more);
    left = q3(left - more);
  }
  return parts;
}

/** Applies an arrival of `take` to a split line: its shares' received counts go up. Returns the shares that got some. */
export function receiveShares(line: { allocations?: LineShare[] }, take: number): ShareSplit[] {
  const rows = line.allocations ?? [];
  if (rows.length === 0) return [];
  const out: ShareSplit[] = [];
  splitArrival(rows, take).forEach((qty, i) => {
    if (qty <= 0) return;
    rows[i].received = q3((rows[i].received ?? 0) + qty);
    const { projectId, costCentre } = rows[i];
    out.push({ ...(projectId ? { projectId } : {}), ...(costCentre ? { costCentre } : {}), qty });
  });
  return out;
}

/**
 * The value still to arrive on an order, per project: a split line by its shares (stock and cost centres commit no
 * project), any other line to the order's own project.
 */
export function openValueByProject(
  lines: { qty: number; received: number; unitPrice?: number; unitCost?: number; allocations?: LineShare[] }[],
  orderProject?: string
): Record<string, number> {
  const out: Record<string, number> = {};
  lines.forEach((l) => {
    const unit = l.unitPrice ?? l.unitCost ?? 0;
    const pieces: [string | undefined, number][] = l.allocations?.length
      ? l.allocations.map((r) => [r.projectId, Math.max(0, r.qty - (r.received ?? 0))])
      : [[orderProject, Math.max(0, l.qty - l.received)]];
    pieces.forEach(([project, qty]) => {
      if (project) out[project] = (out[project] ?? 0) + qty * unit;
    });
  });
  return out;
}

/** Whether any line keeps a share for general stock (such an order cannot go straight to site). */
export const hasStockShare = (lines: { allocations?: LineShare[] }[]) =>
  lines.some((l) => (l.allocations ?? []).some((r) => !r.projectId && !r.costCentre));

/** How the screen takes a line's split: in units of the line, or in percent of it. */
export type ShareBasis = 'qty' | 'percent';

/** What the shares of a line must add up to. */
export const shareTotal = (basis: ShareBasis, lineQty: number) => (basis === 'percent' ? 100 : lineQty);

/** Whether the amounts add up to the line (as normalizeShares checks it). */
export const sharesAddUp = (amounts: number[], basis: ShareBasis, lineQty: number) =>
  Math.abs(amounts.reduce((s, n) => s + n, 0) - shareTotal(basis, lineQty)) <= (basis === 'percent' ? 0.01 : 0.0005);

/** The amounts typed one way, shown the other way (percent to two places, quantities to three). */
export const convertShares = (amounts: number[], to: ShareBasis, lineQty: number): number[] =>
  amounts.map((n) =>
    to === 'percent' ? Math.round((lineQty > 0 ? (n * 100) / lineQty : 0) * 100) / 100 : q3((lineQty * n) / 100)
  );

/** The quantities percents make, as the server will make them; null while they do not make a valid split. */
export function unitsFromPercents(rows: LineShareInput[], lineQty: number): number[] | null {
  try {
    return normalizeShares(rows, lineQty).map((r) => r.qty);
  } catch {
    return null;
  }
}
