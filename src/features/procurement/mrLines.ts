import type {
  Allocation,
  MaterialLine,
  MaterialLineStatus,
  MaterialRequest,
  MaterialRequestStatus,
  PurchaseRequest
} from '../../types/operations';
import { shortageOf } from '../../types/operations';

/*
 * PRJ-05: the lines of a material request (the backend's Procurement/Services/MaterialLineService.php): what the
 * store issued of each line, its status, and which approved lines may be consolidated into one purchase.
 */

/**
 * What the store has issued of each line, per request (`${mrId}|${lineId}` → qty). An issue of the request counts
 * against its lines of that model in order; an issue of a consolidated purchase counts against the request lines it
 * was bought for, per project, in the order they were consolidated.
 */
export function issuedByLine(
  mrs: Pick<MaterialRequest, 'id' | 'lines'>[],
  allMrs: Pick<MaterialRequest, 'id' | 'projectId' | 'lines'>[],
  allocations: Pick<Allocation, 'mrId' | 'projectId' | 'lines' | 'date' | 'code'>[]
): Map<string, number> {
  const ids = new Set(mrs.map((m) => m.id));
  const ordered = [...allocations].sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
  const consolidated = new Map<string, number>();
  allMrs
    .filter((c) => !c.projectId && c.lines.some((l) => l.sources?.some((s) => ids.has(s.mrId))))
    .forEach((c) => {
      const left = c.lines.flatMap((l) => (l.sources ?? []).map((s) => ({ ...s, model: l.model.toLowerCase() })));
      ordered
        .filter((a) => a.mrId === c.id)
        .forEach((a) =>
          a.lines.forEach((al) => {
            let qty = al.qty;
            for (const s of left) {
              if (qty <= 0) break;
              if (s.model !== al.model.toLowerCase() || s.projectId !== a.projectId || s.qty <= 0) continue;
              const take = Math.min(qty, s.qty);
              s.qty -= take;
              qty -= take;
              const key = `${s.mrId}|${s.lineId}`;
              consolidated.set(key, (consolidated.get(key) ?? 0) + take);
            }
          })
        );
    });
  const out = new Map<string, number>();
  mrs.forEach((mr) => {
    const byModel = new Map<string, number>();
    ordered
      .filter((a) => a.mrId === mr.id)
      .flatMap((a) => a.lines)
      .forEach((al) => byModel.set(al.model.toLowerCase(), (byModel.get(al.model.toLowerCase()) ?? 0) + al.qty));
    mr.lines.forEach((l) => {
      const key = l.model.toLowerCase();
      const viaConsolidated = consolidated.get(`${mr.id}|${l.id}`) ?? 0;
      const direct = Math.min(Math.max(0, l.qty - viaConsolidated), byModel.get(key) ?? 0);
      byModel.set(key, (byModel.get(key) ?? 0) - direct);
      out.set(`${mr.id}|${l.id}`, Math.min(l.qty, direct + viaConsolidated));
    });
  });
  return out;
}

/**
 * A line's status: requested (waiting for approval), approved, substituted (an approved substitute, nothing issued
 * yet), partlyIssued, issued, or cancelled (the request rejected or cancelled).
 */
export function lineStatus(
  mrStatus: MaterialRequestStatus,
  line: Pick<MaterialLine, 'qty' | 'substitute'>,
  issued: number
): MaterialLineStatus {
  if (mrStatus === 'rejected' || mrStatus === 'cancelled') return 'cancelled';
  if (issued >= line.qty && line.qty > 0) return 'issued';
  if (issued > 0) return 'partlyIssued';
  if (line.substitute?.status === 'approved') return 'substituted';
  return mrStatus === 'pending' ? 'requested' : 'approved';
}

/** The requests with each line's status and issued quantity, as the list returns them. */
export function withLineStatuses<T extends MaterialRequest>(
  mrs: T[],
  allMrs: MaterialRequest[],
  allocations: Allocation[]
): T[] {
  const issued = issuedByLine(mrs, allMrs, allocations);
  return mrs.map((mr) => ({
    ...mr,
    lines: mr.lines.map((l) => {
      const qty = issued.get(`${mr.id}|${l.id}`) ?? 0;
      return { ...l, issuedQty: qty, lineStatus: lineStatus(mr.status, l, qty) };
    })
  }));
}

export interface ConsolidationLine {
  mrId: string;
  mrCode: string;
  lineId: string;
  projectId: string;
  qty: number;
  unitCost: number;
  currency: string;
  neededBy?: string;
  priority: string;
}

export interface ConsolidationGroup {
  model: string;
  name: MaterialLine['name'];
  system: MaterialLine['system'];
  brand: string;
  qty: number;
  lines: ConsolidationLine[];
}

/**
 * The approved lines still to buy, grouped by item: lines of project requests whose purchase request is not yet out
 * for quotes or ordered, not consolidated, with no substitute waiting.
 */
export function consolidationCandidates(
  mrs: MaterialRequest[],
  prs: Pick<PurchaseRequest, 'mrId' | 'status'>[]
): ConsolidationGroup[] {
  const open = new Set(prs.filter((p) => p.status === 'pending' || p.status === 'approved').map((p) => p.mrId));
  const groups = new Map<string, ConsolidationGroup>();
  [...mrs]
    .filter((mr) => open.has(mr.id) && mr.projectId && mr.status === 'inProcurement')
    .sort((a, b) => a.code.localeCompare(b.code))
    .forEach((mr) =>
      mr.lines.forEach((l) => {
        const short = shortageOf(l);
        if (short <= 0 || l.consolidatedInto || l.substitute?.status === 'proposed') return;
        const key = l.model.toLowerCase();
        const g = groups.get(key) ?? {
          model: l.model,
          name: l.name,
          system: l.system,
          brand: l.brand,
          qty: 0,
          lines: []
        };
        g.qty += short;
        g.lines.push({
          mrId: mr.id,
          mrCode: mr.code,
          lineId: l.id,
          projectId: mr.projectId,
          qty: short,
          unitCost: l.unitCost,
          currency: mr.currency,
          neededBy: mr.neededBy,
          priority: mr.priority ?? 'normal'
        });
        groups.set(key, g);
      })
    );
  return [...groups.values()];
}
