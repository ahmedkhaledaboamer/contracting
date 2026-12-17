import { describe, expect, it } from 'vitest';
import type { BoqItem } from '../../types/domain';
import type { SiteSurvey } from '../../types/records';
import type { BoqDocument } from '../../data/boq';
import { boqRevisions, revisionSummary, surveyTurnaround, turnaroundByEngineer, turnaroundSummary } from './reports';

const now = new Date('2026-11-17T10:00:00Z');

function survey(over: Partial<SiteSurvey>): SiteSurvey {
  return {
    id: 'ss-1',
    code: 'SS-1',
    title: { en: 'Villa', ar: 'فيلا' },
    clientId: 'cl-1',
    dealId: 'dl-1',
    ownerId: 'emp-4',
    engineerId: 'emp-10',
    cityId: 'dubai',
    systems: ['plumbing'],
    status: 'completed',
    requestedAt: '2026-11-01T08:00:00Z',
    floors: 1,
    areaSqm: 300,
    points: {},
    ...over
  };
}

const item = (qty: number, unitCost: number): BoqItem => ({
  id: `li-${qty}-${unitCost}`,
  system: 'plumbing',
  name: { en: 'Basin mixer', ar: 'خلاط مغسلة' },
  brand: 'X',
  model: 'Y',
  qty,
  unitCost,
  margin: 20
});

function boq(over: Partial<BoqDocument>): BoqDocument {
  return {
    code: 'BOQ-1',
    version: 1,
    title: { en: 'Villa', ar: 'فيلا' },
    clientId: 'cl-1',
    workflowId: '',
    dealId: 'dl-1',
    ownerId: 'emp-4',
    status: 'draft',
    discount: 0,
    serviceMargin: 30,
    surveyCode: 'SS-1',
    surveyBy: 'emp-10',
    surveyDate: '2026-11-04T08:00:00Z',
    currency: 'AED',
    vat: 5,
    targetMargin: 25,
    costs: { labor: 1000, programming: 0, other: 0 },
    items: [item(10, 100)],
    history: [],
    ...over
  };
}

describe('survey turnaround', () => {
  it('counts calendar days from request to completion and from completion to the first BOQ submission', () => {
    const [row] = surveyTurnaround(
      [survey({ requestedAt: '2026-11-01T08:00:00Z', completedAt: '2026-11-03T16:00:00Z' })],
      [{ code: 'BOQ-1', surveyCode: 'SS-1', firstSubmittedAt: '2026-11-07T09:00:00Z' }],
      3,
      now
    );
    expect(row.requestToComplete).toBe(2);
    expect(row.completeToBoq).toBe(4);
    expect(row.boqCode).toBe('BOQ-1');
    expect(row.overTarget).toBe(false);
  });

  it('flags a survey over the target, and an open survey by the days it has waited so far', () => {
    const rows = surveyTurnaround(
      [
        survey({ id: 'a', code: 'SS-A', completedAt: '2026-11-06T08:00:00Z' }),
        survey({ id: 'b', code: 'SS-B', status: 'scheduled', requestedAt: '2026-11-10T08:00:00Z' })
      ],
      [],
      3,
      now
    );
    expect(rows[0]).toMatchObject({ requestToComplete: 5, elapsed: 5, overTarget: true });
    expect(rows[0].completeToBoq).toBeUndefined();
    expect(rows[1]).toMatchObject({ requestToComplete: undefined, elapsed: 7, overTarget: true });
    // Exactly on target is not over it.
    const [onTarget] = surveyTurnaround([survey({ completedAt: '2026-11-04T08:00:00Z' })], [], 3, now);
    expect(onTarget).toMatchObject({ elapsed: 3, overTarget: false });
  });

  it('averages completed surveys only, overall and per engineer', () => {
    const rows = surveyTurnaround(
      [
        survey({ id: 'a', code: 'SS-A', engineerId: 'emp-10', completedAt: '2026-11-03T08:00:00Z' }),
        survey({ id: 'b', code: 'SS-B', engineerId: 'emp-10', completedAt: '2026-11-07T08:00:00Z' }),
        survey({
          id: 'c',
          code: 'SS-C',
          engineerId: 'emp-18',
          status: 'requested',
          requestedAt: '2026-11-16T08:00:00Z'
        })
      ],
      [],
      3,
      now
    );
    expect(turnaroundSummary(rows)).toMatchObject({ surveys: 3, completed: 2, avgRequestToComplete: 4, overTarget: 1 });
    const byEngineer = turnaroundByEngineer(rows);
    expect(byEngineer.find((e) => e.engineerId === 'emp-10')).toMatchObject({
      surveys: 2,
      completed: 2,
      open: 0,
      avgRequestToComplete: 4,
      overTarget: 1
    });
    expect(byEngineer.find((e) => e.engineerId === 'emp-18')).toMatchObject({
      open: 1,
      avgRequestToComplete: undefined,
      overTarget: 0
    });
  });
});

describe('BOQ cost & revisions', () => {
  it('compares the first version on record with the current cost', () => {
    const doc = boq({
      version: 3,
      status: 'quoted',
      items: [item(12, 100)],
      costs: { labor: 1200, programming: 0, other: 0 },
      history: [
        {
          version: 2,
          replacedAt: '2026-11-08T08:00:00Z',
          status: 'rejected',
          items: [item(11, 100)],
          costs: { labor: 1000, programming: 0, other: 0 },
          discount: 0,
          serviceMargin: 30
        },
        {
          version: 1,
          replacedAt: '2026-11-06T08:00:00Z',
          status: 'draft',
          items: [item(10, 100)],
          costs: { labor: 1000, programming: 0, other: 0 },
          discount: 0,
          serviceMargin: 30
        }
      ],
      firstSubmittedAt: '2026-11-05T08:00:00Z',
      approvedAt: '2026-11-09T12:00:00Z',
      approvedBy: 'emp-11',
      rejections: [{ version: 2, at: '2026-11-07T08:00:00Z', by: 'emp-11', reason: 'Labour too low' }]
    });
    const [row] = boqRevisions([doc]);
    // v1: 10 × 100 + 1,000 = 2,000 · current: 12 × 100 + 1,200 = 2,400.
    expect(row).toMatchObject({
      versions: 3,
      firstVersion: 1,
      firstCost: 2000,
      currentCost: 2400,
      change: 400,
      changePct: 20,
      approvedBy: 'emp-11',
      daysToApproval: 4
    });
    expect(row.rejections).toEqual([
      { version: 2, at: '2026-11-07T08:00:00Z', by: 'emp-11', reason: 'Labour too low' }
    ]);
  });

  it('has no change for a BOQ never revised, and no approval time until it is approved', () => {
    const [row] = boqRevisions([boq({ status: 'submitted', firstSubmittedAt: '2026-11-05T08:00:00Z' })]);
    expect(row).toMatchObject({ versions: 1, change: 0, changePct: 0, rejections: [] });
    expect(row.daysToApproval).toBeUndefined();
    expect(row.approvedBy).toBeUndefined();
  });

  it('derives rejections on older records from versions saved while rejected, plus a current rejection', () => {
    const [row] = boqRevisions([
      boq({
        version: 2,
        status: 'rejected',
        rejectionReason: 'Missing UPS',
        history: [
          {
            version: 1,
            replacedAt: '2026-11-06T08:00:00Z',
            status: 'rejected',
            items: [item(10, 100)],
            costs: { labor: 1000, programming: 0, other: 0 },
            discount: 0,
            serviceMargin: 30
          }
        ]
      })
    ]);
    expect(row.rejections.map((r) => [r.version, r.reason])).toEqual([
      [1, ''],
      [2, 'Missing UPS']
    ]);
  });

  it('summarises revised BOQs and the average cost change of revised ones only', () => {
    const revised = boq({
      code: 'B-2',
      version: 2,
      items: [item(15, 100)],
      history: [
        {
          version: 1,
          replacedAt: '2026-11-06T08:00:00Z',
          status: 'draft',
          items: [item(10, 100)],
          costs: { labor: 1000, programming: 0, other: 0 },
          discount: 0,
          serviceMargin: 30
        }
      ]
    });
    const summary = revisionSummary(boqRevisions([boq({}), revised]));
    expect(summary).toMatchObject({ boqs: 2, revised: 1, rejected: 0, avgChangePct: 25 });
  });
});
