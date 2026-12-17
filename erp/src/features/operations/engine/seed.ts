import { projects } from '../../../data/projects';
import { between } from '../../../data/seed';
import { daysFromNow } from '../../../lib/dates';
import { healthOf } from '../../../utils/projects';
import { setSeeding, caseOf, activeIndex, STEP, DAY, setClock, warehouseFor } from './shared';
import { freezeBaseline } from './projects';
import { freezeSchedule } from './team';
import { createMaterialRequest } from './materialRequests';
import {
  decidePurchaseRequest,
  createRfq,
  collectQuotes,
  awardRfq,
  scoreQuotes,
  decidePurchaseOrder,
  decideMaterialApproval
} from './purchasing';
import { receiveStock } from './receiving';
import { allocateToProject } from './issues';
import { linesFromBoq, suppliersFor } from './steps';

/* ---------- seed: run the real chain so every stage has live records ---------- */

const PROCUREMENT_MANAGER = 'emp-46';
const STORE_KEEPER = 'emp-43';

function seed() {
  setSeeding(true);
  let n = 0;
  projects.forEach((p) => {
    p.health = healthOf(p);
    // Seeded projects were registered before the baseline existed: it is frozen from their estimate at the start date.
    freezeBaseline(p, p.pmId, p.startDate);
    // PRJ-02: work under way was released on an approved baseline; projects still planning have not submitted theirs.
    if (p.status !== 'planning' && !p.baselineApproval) {
      freezeSchedule(p);
      p.baselineApproval = {
        status: 'approved',
        decidedBy: 'emp-11',
        decidedAt: p.startDate,
        history: [{ action: 'approved', by: 'emp-11', at: p.startDate }]
      };
    }
    if (p.status === 'onHold') return;
    const wf = caseOf(p);
    const idx = wf ? activeIndex(wf) : -1;
    if (wf && idx === STEP.materials) return;
    const done = p.status === 'completed' || p.status === 'handover' || p.status === 'testing';
    const stage = wf && idx === STEP.purchase ? 1 : done ? 8 : n++ % 9;
    const bought = new Date(p.startDate).getTime() + 12 * DAY;
    setClock(new Date(Math.min(bought, Date.now() - 5 * DAY)).toISOString());
    const warehouseId = warehouseFor(p);
    const lines = linesFromBoq(p);
    const { pr } = createMaterialRequest({
      projectId: p.id,
      requestedBy: p.engineerId,
      neededBy: daysFromNow(between(n, -3, 25)),
      lines
    });
    if (stage < 1 || !pr) return;
    decidePurchaseRequest(pr.id, PROCUREMENT_MANAGER, true);
    if (stage < 2) return;
    const rfq = createRfq(pr.id, suppliersFor(p), daysFromNow(between(n, 2, 12)));
    if (stage < 3) return;
    collectQuotes(rfq.id);
    if (stage < 4) return;
    const po = awardRfq(rfq.id, scoreQuotes(rfq)[0].supplierId);
    if (stage < 5) return;
    decidePurchaseOrder(po.id, 'emp-2', true);
    po.eta = daysFromNow(between(n, 1, 8));
    po.materialApproval = 'pending';
    if (stage < 6) return;
    receiveStock({
      poId: po.id,
      warehouseId,
      by: STORE_KEEPER,
      lines: po.lines.map((l, k) => ({
        lineId: l.id,
        qty: stage === 6 && k % 2 ? 0 : stage === 6 ? Math.ceil(l.qty / 2) : l.qty
      }))
    });
    if (stage < 8) return;
    decideMaterialApproval(po.id, true, 'emp-11');
    allocateToProject(po.id, STORE_KEEPER);
  });
  setClock(null);
  setSeeding(false);
}

seed();
