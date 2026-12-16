import { describe, expect, it } from 'vitest';
import { projects } from '../../data/projects';
import { inventory } from '../../data/inventory';
import { materialRequests } from '../../data/procurement';
import { createMaterialRequest, decidePurchaseRequest } from '../operations/engine';
import { teamBlocker } from '../projects/team';
import { createManualPurchaseRequest } from './engine';

const OFFICER = 'emp-14';
const PROC_MANAGER = 'emp-46';
const GM = 'emp-2';

describe('B5/B10: a manual project purchase passes the material request gates', () => {
  it('refuses a project on hold or completed, or before its team, and flags more than the BOQ', () => {
    const p = projects.find(
      (x) =>
        x.status === 'execution' &&
        !teamBlocker(x) &&
        x.boqItems.some((b) => inventory.some((i) => i.model.toLowerCase() === b.model.toLowerCase()))
    )!;
    const item = inventory.find((i) => p.boqItems.some((b) => b.model.toLowerCase() === i.model.toLowerCase()))!;
    const input = {
      projectId: p.id,
      purpose: 'project' as const,
      neededBy: '2027-01-10',
      reason: 'Site needs more',
      lines: [{ itemId: item.id, qty: 10_000 }]
    };
    const line = { system: item.system, name: item.name, brand: item.brand, model: item.model, qty: 1, unitCost: 1 };
    const request = () =>
      createMaterialRequest({
        projectId: p.id,
        requestedBy: OFFICER,
        neededBy: '2027-01-10',
        lines: [{ ...line, id: 'l' }]
      });

    const status = p.status;
    for (const s of ['onHold', 'completed'] as const) {
      p.status = s;
      expect(request).toThrow('proc.mr.err.projectInactive');
      expect(() => createManualPurchaseRequest(input, OFFICER)).toThrow();
    }
    p.status = status;
    const team = p.teamAssignment;
    p.teamAssignment = { ...(team ?? {}), status: 'pending', history: [] } as unknown as typeof team;
    expect(() => createManualPurchaseRequest(input, OFFICER)).toThrow('projects.blocked.teamPending');
    p.teamAssignment = team;

    const pr = createManualPurchaseRequest(input, OFFICER);
    expect(materialRequests.find((m) => m.id === pr.mrId)?.overBoq).toBe(true);
    expect(() => decidePurchaseRequest(pr.id, PROC_MANAGER, true)).toThrow('proc.mr.err.overBoqApprover');
    expect(decidePurchaseRequest(pr.id, GM, true).status).toBe('approved');
  });
});
