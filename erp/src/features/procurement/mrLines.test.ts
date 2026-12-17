import { describe, expect, it } from 'vitest';
import type { MaterialRequest, PurchaseRequest } from '../../types/operations';
import { projects } from '../../data/projects';
import { inventory } from '../../data/inventory';
import { materialRequests, purchaseRequests } from '../../data/procurement';
import { cancelMaterialRequest } from '../operations/engine';
import {
  consolidateMaterialLines,
  decideSubstitute,
  listConsolidationLines,
  proposeSubstitute
} from '../operations/engine/materialLines';
import { boqRemaining } from './boqCover';
import { issuedByLine, lineStatus } from './mrLines';
import { shortageLines } from './quotes';

const STOREKEEPER = 'emp-43';
const OFFICER = 'emp-14';
const TECH_MANAGER = 'emp-11';
const GM = 'emp-2';
const REQUESTER = 'emp-12';

let serial = 0;
function request(projectId: string, model: string, qty: number, over: Partial<MaterialRequest> = {}): MaterialRequest {
  serial += 1;
  const mr: MaterialRequest = {
    id: `mr-t${serial}`,
    code: `MR-T${serial}`,
    projectId,
    requestedBy: REQUESTER,
    neededBy: '2027-02-01',
    createdAt: '2026-12-01T08:00:00.000Z',
    status: 'pending',
    currency: 'AED',
    priority: 'normal',
    lines: [
      {
        id: `ml-t${serial}`,
        system: 'masonry',
        name: { en: 'Item', ar: 'صنف' },
        brand: 'Brand',
        model,
        qty,
        unitCost: 10
      }
    ],
    ...over
  };
  materialRequests.unshift(mr);
  return mr;
}

function purchase(mr: MaterialRequest): PurchaseRequest {
  const pr: PurchaseRequest = {
    id: `pr-${mr.id}`,
    code: `PR-${mr.code}`,
    mrId: mr.id,
    projectId: mr.projectId,
    status: 'pending',
    createdAt: mr.createdAt,
    currency: 'AED',
    value: 50,
    requestedBy: mr.requestedBy
  };
  purchaseRequests.unshift(pr);
  return pr;
}

describe('PRJ-05: line status', () => {
  it('follows the request and what was issued of the line', () => {
    const line = { qty: 4 };
    expect(lineStatus('pending', line, 0)).toBe('requested');
    expect(lineStatus('reserved', line, 0)).toBe('approved');
    expect(lineStatus('inProcurement', { ...line, substitute: { status: 'approved' } as never }, 0)).toBe(
      'substituted'
    );
    expect(lineStatus('reserved', line, 1)).toBe('partlyIssued');
    expect(lineStatus('allocated', line, 4)).toBe('issued');
    expect(lineStatus('cancelled', line, 0)).toBe('cancelled');
    expect(lineStatus('rejected', line, 0)).toBe('cancelled');
  });

  it('counts issues of the request by model and issues of a consolidated purchase per project', () => {
    const a: Pick<MaterialRequest, 'id' | 'projectId' | 'lines'> = {
      id: 'a',
      projectId: 'p1',
      lines: [{ id: 'l1', model: 'X', qty: 5 } as never, { id: 'l2', model: 'X', qty: 3 } as never]
    };
    const merged: Pick<MaterialRequest, 'id' | 'projectId' | 'lines'> = {
      id: 'c',
      projectId: '',
      lines: [
        {
          id: 'cl',
          model: 'x',
          qty: 3,
          sources: [{ mrId: 'a', mrCode: 'MR-A', lineId: 'l2', projectId: 'p1', qty: 3 }]
        } as never
      ]
    };
    const issued = issuedByLine(
      [a],
      [a, merged],
      [
        { mrId: 'a', projectId: 'p1', date: '2026-12-01', code: 'ISS-1', lines: [{ model: 'X', qty: 4 } as never] },
        { mrId: 'c', projectId: 'p1', date: '2026-12-02', code: 'ISS-2', lines: [{ model: 'X', qty: 2 } as never] },
        { mrId: 'c', projectId: 'p2', date: '2026-12-02', code: 'ISS-3', lines: [{ model: 'X', qty: 9 } as never] }
      ]
    );
    expect(issued.get('a|l1')).toBe(4);
    expect(issued.get('a|l2')).toBe(2);
  });
});

describe('PRJ-05: substitutes', () => {
  it('is proposed by the requester or the store and decided like the request; the BOQ counts the original', () => {
    const p = projects.find((x) => x.status === 'execution' && x.boqItems.length > 0)!;
    const original = p.boqItems[0].model;
    const other = inventory.find((i) => i.model.toLowerCase() !== original.toLowerCase())!;
    const mr = request(p.id, original, 2);
    const lineId = mr.lines[0].id;
    const before = boqRemaining(p, materialRequests).get(original.toLowerCase());

    expect(() => proposeSubstitute(mr.id, lineId, { model: other.model, reason: 'Out of stock' }, OFFICER)).toThrow(
      'common.forbiddenAction'
    );
    expect(() => proposeSubstitute(mr.id, lineId, { model: other.model, reason: 'x' }, STOREKEEPER)).toThrow(
      'proc.sub.err.reason'
    );
    expect(() => proposeSubstitute(mr.id, lineId, { model: 'NO-SUCH-1', reason: 'Unknown' }, STOREKEEPER)).toThrow(
      'proc.sub.err.item'
    );
    proposeSubstitute(mr.id, lineId, { model: other.model, reason: 'Newer model' }, REQUESTER);
    expect(mr.lines[0].substitute?.status).toBe('proposed');
    expect(() => proposeSubstitute(mr.id, lineId, { model: other.model, reason: 'Again' }, STOREKEEPER)).toThrow(
      'proc.sub.err.pending'
    );

    expect(() => decideSubstitute(mr.id, lineId, true, STOREKEEPER)).toThrow('common.forbiddenAction');
    expect(() => decideSubstitute(mr.id, lineId, false, GM)).toThrow('validation.rejectReason');
    decideSubstitute(mr.id, lineId, true, TECH_MANAGER);
    expect(mr.lines[0]).toMatchObject({
      model: other.model,
      original: { model: original },
      substitute: { status: 'approved', decidedBy: TECH_MANAGER }
    });
    expect(lineStatus(mr.status, mr.lines[0], 0)).toBe('substituted');
    // Still counted on the BOQ line it replaced.
    expect(boqRemaining(p, materialRequests).get(original.toLowerCase())).toBe(before);
    expect(() => decideSubstitute(mr.id, lineId, true, GM)).toThrow('proc.rules.alreadyDecided');
  });
});

describe('PRJ-05: consolidation', () => {
  it('buys open lines of one item from several requests together, each project keeping its share', () => {
    const [p1, p2] = projects.filter((x) => x.status === 'execution');
    const model = 'TEST-CONSOLIDATE-1';
    const a = request(p1.id, model, 3, { status: 'inProcurement' });
    const b = request(p2.id, model, 5, { status: 'inProcurement', priority: 'urgent' });
    const prA = purchase(a);
    const prB = purchase(b);

    const group = listConsolidationLines().find((g) => g.model === model)!;
    expect(group.qty).toBe(8);
    const refs = group.lines.map((l) => ({ mrId: l.mrId, lineId: l.lineId }));
    expect(() => consolidateMaterialLines([refs[0]], OFFICER)).toThrow('proc.consolidate.err.lines');
    expect(() => consolidateMaterialLines([refs[0], { mrId: a.id, lineId: 'nope' }], OFFICER)).toThrow(
      'proc.consolidate.err.notOpen'
    );

    const pr = consolidateMaterialLines(refs, OFFICER, 'One order for both sites');
    expect(pr).toMatchObject({ consolidated: true, status: 'pending', value: 80 });
    const merged = materialRequests.find((m) => m.id === pr.mrId)!;
    expect(merged.priority).toBe('urgent');
    expect(merged.lines[0].allocations?.map((r) => [r.projectId, r.qty])).toEqual(
      expect.arrayContaining([
        [p1.id, 3],
        [p2.id, 5]
      ])
    );
    expect([prA.status, prB.status]).toEqual(['merged', 'merged']);
    expect(a.lines[0].consolidatedInto?.prId).toBe(pr.id);
    expect(shortageLines(a)).toEqual([]);
    expect(shortageLines(merged)[0].sources).toBeUndefined();
    expect(listConsolidationLines().find((g) => g.model === model)).toBeUndefined();
    expect(() => cancelMaterialRequest(a.id, 'Not needed', TECH_MANAGER)).toThrow('proc.mr.err.ordered');
  });
});
