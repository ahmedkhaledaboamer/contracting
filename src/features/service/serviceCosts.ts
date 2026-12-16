import type { ServiceCost, ServicePartsRequest, ServiceProfitRow } from '../../types/backoffice';
import type { MaterialRequest } from '../../types/operations';
import { amcContracts, invoices, preventiveVisits, tickets } from '../../data/finance';
import { accounts, journalEntries } from '../../data/accounting';
import { issued } from '../../utils/finance';
import { allocations, materialRequests } from '../../data/procurement';
import { serviceCosts } from '../../data/serviceCosts';
import { roleOfUser, seesCost } from '../../lib/permissions';
import { must, nextSerial } from '../engineUtils';
import {
  decideMaterialRequest,
  recordIssueReceipt,
  requestServiceParts,
  type ServicePartsInput
} from '../operations/engine';
import { auditSensitive } from '../security/audit';

/*
 * SRV-01: what service work costs and earns (the backend's ServiceCostService): parts the store issued for a ticket
 * or a visit, labour and transport recorded on it, and the profit of each contract and ticket.
 */

type Job = { ticketId?: string; visitId?: string };
const round2 = (n: number) => Math.round(n * 100) / 100;

const isParts = (mr: MaterialRequest) => Boolean(mr.ticketId || mr.visitId);

const ticketOf = (id: string) =>
  must(
    tickets.find((x) => x.id === id),
    'Ticket'
  );
const visitOf = (id: string) =>
  must(
    preventiveVisits.find((x) => x.id === id),
    'Visit'
  );
const jobOf = (job: Job) => (job.ticketId ? ticketOf(job.ticketId) : visitOf(job.visitId ?? ''));

/** The assigned engineer or the Maintenance Manager. */
function assertOnIt(job: Job, actorId: string) {
  const assigned = job.ticketId ? ticketOf(job.ticketId).techId : visitOf(job.visitId ?? '').engineerId;
  if (roleOfUser(actorId) !== 'maintenanceManager' && assigned !== actorId) throw new Error('svc.parts.err.engineer');
}

function partsView(mr: MaterialRequest, actorId: string): ServicePartsRequest {
  const role = roleOfUser(actorId);
  const cost = role === 'maintenanceManager' || (role !== undefined && seesCost(role));
  const short = (l: ServicePartsRequest['lines'][number]) => ({ name: l.name, model: l.model, qty: l.qty });
  return {
    id: mr.id,
    code: mr.code,
    ticketId: mr.ticketId,
    visitId: mr.visitId,
    status: mr.status,
    neededBy: mr.neededBy,
    requestedBy: mr.requestedBy,
    note: mr.note,
    decidedBy: mr.decidedBy,
    decisionNote: mr.decisionNote,
    lines: mr.lines.map(short),
    issues: allocations
      .filter((a) => a.mrId === mr.id)
      .map((a) => ({
        id: a.id,
        code: a.code,
        date: a.date,
        by: a.by,
        ...(cost ? { cost: a.cost } : {}),
        confirmed: Boolean(a.siteReceipt),
        lines: a.lines.map(short)
      }))
  };
}

export const listServiceParts = (actorId: string) =>
  materialRequests.filter(isParts).map((mr) => partsView(mr, actorId));

/** On open work only. */
export function requestParts(input: ServicePartsInput, actorId: string): ServicePartsRequest {
  const status = jobOf(input).status;
  if (status === 'resolved' || status === 'closed' || status === 'done') throw new Error('svc.parts.err.closed');
  assertOnIt(input, actorId);
  return partsView(requestServiceParts(input, actorId), actorId);
}

/** Never whoever asked; the store then reserves what it holds and the rest is bought. */
export function decideParts(id: string, approve: boolean, reason: string, actorId: string): ServicePartsRequest {
  must(
    materialRequests.find((m) => m.id === id && isParts(m)),
    'Parts request'
  );
  return partsView(decideMaterialRequest(id, approve, actorId, reason), actorId);
}

/** The engineer confirms the parts the store handed over. */
export function confirmParts(
  allocationId: string,
  lines: { model: string; qty: number }[],
  note: string | undefined,
  actorId: string
): void {
  const a = must(
    allocations.find((x) => x.id === allocationId),
    'Issue'
  );
  const mr = must(
    materialRequests.find((m) => m.id === a.mrId && isParts(m)),
    'Parts request'
  );
  assertOnIt(mr, actorId);
  recordIssueReceipt(a, lines, note, actorId);
}

export interface ServiceCostInput extends Job {
  kind: ServiceCost['kind'];
  description: string;
  amount: number;
}

export function addServiceCost(input: ServiceCostInput, actorId: string): ServiceCost {
  const job = jobOf(input);
  if (!(input.amount > 0) || !input.description.trim()) throw new Error('validation.invalid');
  const cost: ServiceCost = {
    id: `sc-${nextSerial()}`,
    ...(input.ticketId ? { ticketId: input.ticketId } : { visitId: input.visitId }),
    kind: input.kind,
    description: input.description.trim(),
    amount: round2(input.amount),
    by: actorId,
    at: new Date().toISOString()
  };
  serviceCosts.unshift(cost);
  auditSensitive(actorId, 'finance', `recorded a ${cost.kind} cost of ${cost.amount} on ${job.code}`, cost.id);
  return cost;
}

export function removeServiceCost(id: string, actorId: string): void {
  const at = serviceCosts.findIndex((c) => c.id === id);
  if (at < 0) throw new Error('Service cost not found');
  const [cost] = serviceCosts.splice(at, 1);
  auditSensitive(actorId, 'finance', `removed a ${cost.kind} cost of ${cost.amount}`, cost.id);
}

/** The recorded costs, and each contract's and ticket's result before VAT. */
export function serviceProfit(): { entries: ServiceCost[]; rows: ServiceProfitRow[] } {
  const spent = (ticketIds: string[], visitIds: string[]) => {
    const on = (x: Job) => ticketIds.includes(x.ticketId ?? '') || visitIds.includes(x.visitId ?? '');
    const requests = new Set(materialRequests.filter((m) => isParts(m) && on(m)).map((m) => m.id));
    const sum = (kind: ServiceCost['kind']) =>
      round2(serviceCosts.filter((c) => c.kind === kind && on(c)).reduce((s, c) => s + c.amount, 0));
    return {
      parts: round2(allocations.filter((a) => requests.has(a.mrId)).reduce((s, a) => s + a.cost, 0)),
      labor: sum('labor'),
      transport: sum('transport')
    };
  };
  const row = (
    head: Pick<ServiceProfitRow, 'kind' | 'id' | 'code' | 'clientId' | 'jobs'>,
    revenue: number,
    costs: ReturnType<typeof spent>
  ): ServiceProfitRow => {
    const cost = round2(costs.parts + costs.labor + costs.transport);
    return { ...head, revenue: round2(revenue), ...costs, cost, profit: round2(revenue - cost) };
  };
  const covered = new Set<string>();
  const rows: ServiceProfitRow[] = amcContracts.map((amc) => {
    const mine = tickets
      .filter(
        (t) =>
          t.warranty === 'amc' &&
          amc.coverage.includes(t.system) &&
          (amc.projectId ? t.projectId === amc.projectId : !t.projectId && t.clientId === amc.clientId)
      )
      .map((t) => t.id);
    mine.forEach((id) => covered.add(id));
    const visits = preventiveVisits.filter((v) => v.amcId === amc.id).map((v) => v.id);
    const result = row(
      { kind: 'amc', id: amc.id, code: amc.code, clientId: amc.clientId, jobs: mine.length + visits.length },
      amc.terms.reduce((s, x) => s + x.value, 0),
      spent(mine, visits)
    );
    // ACC-01: what was billed, and what the ledger recognised so far (deferred AMC revenue released month by month).
    const billed = invoices.filter((i) => i.amcId === amc.id && i.kind === 'amc' && issued(i));
    const ids = new Set(billed.map((i) => i.id));
    const recognized = round2(
      journalEntries
        .filter((e) => e.status === 'posted' && e.sourceId && ids.has(e.sourceId))
        .flatMap((e) => e.lines)
        .filter((l) => accounts.find((a) => a.id === l.accountId)?.type === 'revenue')
        .reduce((s, l) => s + l.credit - l.debit, 0)
    );
    return {
      ...result,
      billed: round2(billed.reduce((s, i) => s + i.net, 0)),
      recognized,
      recognizedProfit: round2(recognized - result.cost)
    };
  });
  tickets
    .filter((t) => !covered.has(t.id))
    .forEach((t) => {
      const result = row(
        { kind: 'ticket', id: t.id, code: t.code, clientId: t.clientId, jobs: 1 },
        t.quote?.status === 'accepted' ? t.quote.net : 0,
        spent([t.id], [])
      );
      if (result.revenue > 0 || result.cost > 0) rows.push(result);
    });
  return { entries: serviceCosts, rows };
}
