import type { WorkflowCase, Client } from '../../../types/domain';
import type { Project, MaterialLine, MaterialRequest, PurchaseOrder, PurchaseRequest } from '../../../types/operations';
import { materialRequests, purchaseRequests, rfqs, purchaseOrders } from '../../../data/procurement';
import { projectHandoffs } from '../../../data/chain';
import { clientById } from '../../../data/clients';
import { projects, checklists } from '../../../data/projects';
import { featureOn } from '../../../data/settings';
import { suppliers } from '../../../data/suppliers';
import { daysFromNow } from '../../../lib/dates';
import { nextSerial } from '../../engineUtils';
import { branchForCity } from '../../../config/cities';
import { STEP, now, moveCase } from './shared';
import { registerProject } from './projects';
import { setAreaProgress, reviewProgress } from './progress';
import { ensureTesting, setProjectStatus } from './siteRecords';
import { createMaterialRequest } from './materialRequests';
import {
  reopenPurchaseRequest,
  decidePurchaseRequest,
  createRfq,
  collectQuotes,
  awardRfq,
  scoreQuotes,
  decidePurchaseOrder
} from './purchasing';

/* ---------- Workflow Tracker ---------- */

export function linesFromBoq(p: Project): MaterialLine[] {
  return p.boqItems.map((i) => ({
    id: `${i.id}-m${nextSerial()}`,
    system: i.system,
    name: i.name,
    brand: i.brand,
    model: i.model,
    qty: i.qty,
    unitCost: i.unitCost
  }));
}

export function suppliersFor(p: Project): string[] {
  const fit = suppliers
    .filter((s) => s.status === 'active' && s.categories.some((c) => p.systems.includes(c)))
    .map((s) => s.id);
  return (fit.length >= 3 ? fit : suppliers.map((s) => s.id)).slice(0, 3);
}

function runPurchase(p: Project, actorId: string) {
  const mr =
    materialRequests.find((m) => m.projectId === p.id) ??
    createMaterialRequest({
      projectId: p.id,
      requestedBy: p.engineerId,
      neededBy: daysFromNow(21),
      lines: linesFromBoq(p)
    }).mr;
  if (mr.status === 'pending') throw new Error('proc.mr.err.pending');
  // Everything came from stock: there is nothing to buy.
  const pr = purchaseRequests.find((x) => x.mrId === mr.id);
  if (!pr) return;
  if (pr.status === 'rejected') reopenPurchaseRequest(pr.id);
  if (pr.status === 'pending') decidePurchaseRequest(pr.id, actorId, true);
  let rfq = rfqs.find((r) => r.prId === pr.id);
  if (!rfq) rfq = createRfq(pr.id, suppliersFor(p), daysFromNow(7));
  if (rfq.status === 'sent') collectQuotes(rfq.id);
  let po = purchaseOrders.find((o) => o.rfqId === rfq?.id && o.status !== 'rejected');
  if (!po) po = awardRfq(rfq.id, scoreQuotes(rfq)[0].supplierId);
  if (po.status === 'pendingApproval') decidePurchaseOrder(po.id, actorId, true);
}

/** Runs a Phase 2 step of the tracker; returns false when the step is not owned here. */
export function completeOperationsStep(wf: WorkflowCase, index: number, actorId: string): boolean {
  const p = projects.find((x) => x.caseId === wf.id);
  if (!p && index === STEP.materials) {
    const h = projectHandoffs.find((x) => x.dealId === wf.dealId);
    if (h) {
      // The Abu Dhabi site engineer only while Settings › Features has several branches on (GEN-02).
      const engineer =
        featureOn('multiBranch') && branchForCity(clientById[h.clientId].cityId) === 'abuDhabi' ? 'emp-21' : 'emp-19';
      registerProject({
        handoffId: h.id,
        title: h.title,
        pmId: 'emp-12',
        engineerId: engineer,
        supervisorId: 'emp-17',
        technicianIds: ['emp-24', 'emp-25'],
        consultantId: h.consultantId,
        contractorId: h.contractorId,
        startDate: now(),
        endDate: daysFromNow(120)
      });
      // The proposed team now waits for the Technical Manager; materials are requested once it is approved.
      return true;
    }
  }
  if (!p) return false;
  if (index === STEP.materials) {
    if (!materialRequests.some((m) => m.projectId === p.id))
      createMaterialRequest({
        projectId: p.id,
        requestedBy: p.engineerId,
        neededBy: daysFromNow(21),
        lines: linesFromBoq(p)
      });
    else if (materialRequests.some((m) => m.projectId === p.id && m.status === 'pending'))
      throw new Error('proc.mr.err.pending');
    else moveCase(p, STEP.purchase);
    return true;
  }
  if (index === STEP.purchase) {
    runPurchase(p, actorId);
    moveCase(p, STEP.payment);
    return true;
  }
  if (index === STEP.execution) {
    p.status = 'execution';
    p.areas.forEach((a) => {
      a.percent = Math.max(a.percent, 85);
    });
    setAreaProgress(p.id, p.areas[0].id, p.areas[0].percent, p.engineerId);
    reviewProgress(p.id, p.progressSubmissions[0].id, true, p.pmId);
    moveCase(p, STEP.followup);
    return true;
  }
  if (index === STEP.followup) {
    ensureTesting(p);
    setProjectStatus(p.id, 'testing', actorId);
    return true;
  }
  if (index === STEP.testing) {
    ensureTesting(p);
    checklists
      .filter((c) => c.projectId === p.id && c.kind === 'testing')
      .forEach((c) =>
        c.items.forEach((i) => {
          i.state = 'pass';
        })
      );
    setProjectStatus(p.id, 'handover', actorId);
    return true;
  }
  if (index === STEP.handover) {
    // Only the customer signs the certificate (public link); the tracker can't stand in for them.
    if (!p.handover?.signedAt) throw new Error('projects.blocked.handoverCertificate');
    moveCase(p, STEP.amc, p.handover.certificateCode);
    return true;
  }
  return false;
}

/** Live facts for a tracker step, shown next to the action. */
export function stepFacts(
  wf: WorkflowCase,
  index: number
): {
  project?: Project;
  client?: Client;
  mr?: MaterialRequest;
  po?: PurchaseOrder;
  pr?: PurchaseRequest;
  testsDone: number;
  testsTotal: number;
} {
  const project = projects.find((x) => x.caseId === wf.id);
  const mr = project ? materialRequests.find((m) => m.projectId === project.id) : undefined;
  const pr = mr ? purchaseRequests.find((x) => x.mrId === mr.id) : undefined;
  const po = mr ? purchaseOrders.find((x) => x.mrId === mr.id) : undefined;
  const tests = project
    ? checklists.filter((c) => c.projectId === project.id && c.kind === 'testing').flatMap((c) => c.items)
    : [];
  void index;
  return {
    project,
    client: clientById[wf.clientId],
    mr,
    pr,
    po,
    testsDone: tests.filter((i) => i.state === 'pass').length,
    testsTotal: tests.length
  };
}
