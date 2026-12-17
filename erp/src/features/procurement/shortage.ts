/**
 * Material shortage report: for every material request line that the store could not cover, how much was required,
 * issued from stock and short, which PR / PO buys the rest, when the supplier delivers, and which task or project the
 * delivery would delay. Pure; the page passes the list queries.
 */
import type { L, SystemId } from '../../types/domain';
import {
  shortageOf,
  type MaterialRequest,
  type PurchaseOrder,
  type PurchaseRequest,
  type PurchaseRequestStatus
} from '../../types/operations';

const DAY = 86_400_000;

/**
 * The task fields the impact check reads. Tasks may name the request or order they wait for and a planned finish;
 * without those, a task waits for the request lines of its project and system and finishes on its due date.
 */
export interface ShortageTask {
  id: string;
  code: string;
  title: L;
  projectId: string;
  system: SystemId;
  status: string;
  due: string;
  plannedFinish?: string;
  materialRequestId?: string;
  purchaseRequestId?: string;
  purchaseOrderId?: string;
}

export interface ShortageProject {
  id: string;
  endDate: string;
  status: string;
}

export type ShortageStatus = 'noPr' | 'requested' | 'ordered' | 'partial' | 'delivered';

interface DelayedTask {
  id: string;
  code: string;
  title: L;
  finish: string;
  lateDays: number;
}

export interface ShortageRow {
  id: string;
  projectId: string;
  mrId: string;
  mrCode: string;
  lineId: string;
  item: L;
  model: string;
  system: SystemId;
  required: number;
  fromStock: number;
  shortage: number;
  /** Units of the shortage received on the purchase order so far. */
  received: number;
  prId?: string;
  prCode?: string;
  prStatus?: PurchaseRequestStatus;
  poId?: string;
  poCode?: string;
  supplierId?: string;
  /** Supplier delivery date on the PO. */
  eta?: string;
  /** When the site needs it: the earliest planned finish of the waiting tasks, else the request's needed-by date. */
  plannedDate: string;
  status: ShortageStatus;
  /** Tasks that finish before the material arrives. */
  delayedTasks: DelayedTask[];
  /** The delivery is after the project's planned end. */
  delaysProject: boolean;
  /** The PO date (or, with no PO yet, today) is after the planned date. */
  late: boolean;
}

const time = (iso: string) => new Date(iso).getTime();
const lateDays = (from: string, to: string) => Math.max(0, Math.ceil((time(to) - time(from)) / DAY));

function statusOf(pr: PurchaseRequest | undefined, po: PurchaseOrder | undefined, received: number, short: number) {
  if (po && received >= short) return 'delivered' as const;
  if (po && received > 0) return 'partial' as const;
  if (po) return 'ordered' as const;
  if (pr && pr.status !== 'rejected') return 'requested' as const;
  return 'noPr' as const;
}

export function materialShortages(input: {
  requests: MaterialRequest[];
  purchaseRequests: PurchaseRequest[];
  purchaseOrders: PurchaseOrder[];
  tasks: ShortageTask[];
  projects: ShortageProject[];
  nowMs: number;
}): ShortageRow[] {
  const { requests, purchaseRequests, purchaseOrders, tasks, projects, nowMs } = input;
  const now = new Date(nowMs).toISOString();
  return requests.flatMap((mr) =>
    mr.lines
      .filter((line) => shortageOf(line) > 0)
      .map((line): ShortageRow => {
        const shortage = shortageOf(line);
        const pr = purchaseRequests.find((r) => r.mrId === mr.id && r.status !== 'rejected');
        const po = purchaseOrders.find(
          (o) =>
            o.mrId === mr.id &&
            o.status !== 'rejected' &&
            o.lines.some((l) => l.id === line.id || l.model === line.model)
        );
        const poLine = po?.lines.find((l) => l.id === line.id) ?? po?.lines.find((l) => l.model === line.model);
        const siteReceived = po?.siteReceipt?.lines.find((l) => l.lineId === poLine?.id)?.qty ?? 0;
        const received = Math.min(shortage, Math.max(poLine?.received ?? 0, siteReceived));
        const status = statusOf(pr, po, received, shortage);

        const linked = (t: ShortageTask) =>
          t.materialRequestId === mr.id ||
          (pr !== undefined && t.purchaseRequestId === pr.id) ||
          (po !== undefined && t.purchaseOrderId === po.id);
        const projectTasks = tasks.filter((t) => t.projectId === mr.projectId && t.status !== 'done');
        const explicit = projectTasks.filter(linked);
        const waiting = explicit.length
          ? explicit
          : projectTasks.filter(
              (t) => t.system === line.system && !t.materialRequestId && !t.purchaseRequestId && !t.purchaseOrderId
            );
        const finishOf = (t: ShortageTask) => t.plannedFinish ?? t.due;
        const earliest = waiting.map(finishOf).sort((a, b) => time(a) - time(b))[0];
        const plannedDate = earliest && time(earliest) < time(mr.neededBy) ? earliest : mr.neededBy;

        // Until it is delivered, the material arrives on the PO date; with no PO it cannot arrive before today.
        const arrival = status === 'delivered' ? undefined : (po?.eta ?? now);
        const delayedTasks = arrival
          ? waiting
              .filter((t) => time(finishOf(t)) < time(arrival))
              .map((t) => ({
                id: t.id,
                code: t.code,
                title: t.title,
                finish: finishOf(t),
                lateDays: lateDays(finishOf(t), arrival)
              }))
          : [];
        const project = projects.find((p) => p.id === mr.projectId);
        const delaysProject = Boolean(
          arrival && project && project.status !== 'completed' && time(project.endDate) < time(arrival)
        );
        return {
          id: `${mr.id}:${line.id}`,
          projectId: mr.projectId,
          mrId: mr.id,
          mrCode: mr.code,
          lineId: line.id,
          item: line.name,
          model: line.model,
          system: line.system,
          required: line.qty,
          fromStock: line.qty - shortage,
          shortage,
          received,
          prId: pr?.id,
          prCode: pr?.code,
          prStatus: pr?.status,
          poId: po?.id,
          poCode: po?.code,
          supplierId: po?.supplierId,
          eta: po?.eta,
          plannedDate,
          status,
          delayedTasks,
          delaysProject,
          late: Boolean(arrival && time(arrival) > time(plannedDate))
        };
      })
  );
}
