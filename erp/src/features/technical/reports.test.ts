import { describe, expect, it } from 'vitest';
import type { BoqItem } from '../../types/domain';
import type { CheckItem, Checklist, Project, ProgressSubmission, TechTask } from '../../types/operations';
import {
  countFailedBy,
  executedQuantities,
  failedTests,
  progressBySystem,
  projectedProgress,
  technicalProgress
} from './reports';

const now = new Date('2026-11-17T10:00:00Z');
const label = { en: 'Test', ar: 'اختبار' };

function list(over: Partial<Checklist>, items: CheckItem[]): Checklist {
  return {
    id: 'tc-1',
    code: 'TC-1',
    kind: 'testing',
    projectId: 'p-1',
    system: 'concrete',
    title: label,
    inspectorId: 'emp-30',
    date: '2026-11-10T08:00:00Z',
    items,
    ...over
  };
}

describe('failed tests', () => {
  it('keeps an item that is still failing open and counts the days since it failed', () => {
    const [row] = failedTests(
      [
        list({}, [
          {
            id: 'i1',
            label,
            mandatory: true,
            state: 'fail',
            history: [{ state: 'fail', at: '2026-11-12T08:00:00Z', by: 'emp-31' }]
          }
        ])
      ],
      now
    );
    expect(row).toMatchObject({ status: 'open', daysOpen: 5, recordedBy: 'emp-31', blocksCompletion: true });
  });

  it('closes an item retested and passed on the pass date, and it no longer blocks completion', () => {
    const [row] = failedTests(
      [
        list({}, [
          {
            id: 'i1',
            label,
            mandatory: true,
            state: 'pass',
            history: [
              { state: 'pass', at: '2026-11-01T08:00:00Z' },
              { state: 'fail', at: '2026-11-08T08:00:00Z', by: 'emp-31' },
              { state: 'pending', at: '2026-11-09T08:00:00Z' },
              { state: 'pass', at: '2026-11-11T08:00:00Z', by: 'emp-32' }
            ]
          }
        ])
      ],
      now
    );
    expect(row).toMatchObject({
      status: 'passed',
      failedAt: '2026-11-08T08:00:00Z',
      passedAt: '2026-11-11T08:00:00Z',
      daysOpen: 3,
      blocksCompletion: false
    });
  });

  it('treats a failed item reset to pending as awaiting retest, still open and blocking if mandatory', () => {
    const [row] = failedTests(
      [
        list({}, [
          {
            id: 'i1',
            label,
            mandatory: true,
            state: 'pending',
            history: [
              { state: 'fail', at: '2026-11-15T08:00:00Z' },
              { state: 'pending', at: '2026-11-16T08:00:00Z' }
            ]
          }
        ])
      ],
      now
    );
    expect(row).toMatchObject({ status: 'retest', daysOpen: 2, blocksCompletion: true });
  });

  it('skips items that never failed and falls back to the checklist for older fail records', () => {
    const rows = failedTests(
      [
        list({ kind: 'qc', id: 'qc-1', code: 'QC-1' }, [
          { id: 'ok', label, mandatory: false, state: 'pass' },
          { id: 'pend', label, mandatory: false, state: 'pending' },
          { id: 'old', label, mandatory: false, state: 'fail' }
        ])
      ],
      now
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source: 'qc',
      failedAt: '2026-11-10T08:00:00Z',
      recordedBy: 'emp-30',
      daysOpen: 7,
      blocksCompletion: false
    });
  });

  it('adds one row per project for a rejected QC review and counts by project and system', () => {
    const rows = failedTests(
      [
        list(
          {
            id: 'a',
            reviewStatus: 'rejected',
            reviewedBy: 'emp-11',
            reviewedAt: '2026-11-16T08:00:00Z',
            rejectionReason: 'Redo'
          },
          [{ id: 'x', label, mandatory: true, state: 'fail' }]
        ),
        list({ id: 'b', system: 'hvac', reviewStatus: 'rejected', reviewedAt: '2026-11-16T08:00:00Z' }, []),
        list({ id: 'c', projectId: 'p-2', system: 'hvac' }, [
          {
            id: 'y',
            label,
            mandatory: false,
            state: 'pass',
            history: [
              { state: 'fail', at: '2026-11-14T08:00:00Z' },
              { state: 'pass', at: '2026-11-15T08:00:00Z' }
            ]
          }
        ])
      ],
      now
    );
    const reviews = rows.filter((r) => r.source === 'review');
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({
      projectId: 'p-1',
      reason: 'Redo',
      recordedBy: 'emp-11',
      blocksCompletion: true
    });
    expect(countFailedBy(rows, 'projectId')).toEqual([
      { key: 'p-1', total: 2, open: 2, blocking: 2 },
      { key: 'p-2', total: 1, open: 0, blocking: 0 }
    ]);
    expect(countFailedBy(rows, 'system').find((g) => g.key === 'hvac')).toEqual({
      key: 'hvac',
      total: 1,
      open: 0,
      blocking: 0
    });
  });
});

const boqItem = (id: string, system: BoqItem['system'], qty: number): BoqItem => ({
  id,
  system,
  name: label,
  brand: 'B',
  model: 'M',
  qty,
  unitCost: 10,
  margin: 20
});

const sub = (over: Partial<ProgressSubmission>): ProgressSubmission => ({
  id: `s-${Math.random()}`,
  projectId: 'p-1',
  areaId: 'a1',
  reportedPercent: 0,
  reportedBy: 'emp-19',
  reportedAt: '2026-11-01T08:00:00Z',
  status: 'approved',
  ...over
});

function project(over: Partial<Project>): Project {
  return {
    id: 'p-1',
    code: 'PRJ-1',
    title: label,
    clientId: 'cl-1',
    ownerId: 'emp-4',
    pmId: 'emp-12',
    engineerId: 'emp-19',
    supervisorId: 'emp-20',
    technicianIds: [],
    consultantId: '',
    contractorId: '',
    surveyCode: '',
    boqCode: '',
    quotationCode: '',
    contractCode: '',
    currency: 'AED',
    value: 100000,
    systems: ['concrete', 'hvac'],
    boqItems: [boqItem('b1', 'concrete', 40), boqItem('b2', 'hvac', 60)],
    paymentTerms: [],
    status: 'execution',
    health: 'onTrack',
    startDate: '2026-10-01',
    endDate: '2026-12-31',
    phases: [],
    milestones: [],
    areas: [
      { id: 'a1', system: 'concrete', floor: label, zone: label, percent: 0 },
      { id: 'a2', system: 'hvac', floor: label, zone: label, percent: 0 }
    ],
    progressSubmissions: [
      sub({ areaId: 'a1', reportedPercent: 60, boqItemId: 'b1', executedQty: 20 }),
      sub({ areaId: 'a2', reportedPercent: 20, boqItemId: 'b2', executedQty: 6 }),
      // Waiting for the PM: raises a2 from 20 to 50 and adds 9 executed units.
      sub({
        areaId: 'a2',
        reportedPercent: 50,
        boqItemId: 'b2',
        executedQty: 9,
        status: 'pending',
        reportedAt: '2026-11-15T08:00:00Z'
      }),
      // Rejected reports never count.
      sub({
        areaId: 'a1',
        reportedPercent: 100,
        boqItemId: 'b1',
        executedQty: 20,
        status: 'rejected',
        reportedAt: '2026-11-16T08:00:00Z'
      })
    ],
    variations: [],
    budget: { material: 0, labor: 0, subcontract: 0, other: 0 } as Project['budget'],
    received: 0,
    logs: [],
    issues: [],
    events: [],
    documents: [],
    ...over
  };
}

const task = (over: Partial<TechTask>): TechTask => ({
  id: `t-${Math.random()}`,
  code: 'T',
  title: label,
  projectId: 'p-1',
  system: 'concrete',
  assigneeId: 'emp-30',
  priority: 'medium',
  status: 'todo',
  due: '2026-11-20T08:00:00Z',
  ...over
});

describe('technical progress', () => {
  it('aggregates approved progress, the pending uplift and executed quantities', () => {
    const p = project({});
    expect(projectedProgress(p)).toBe(55);
    expect(executedQuantities(p)).toEqual({ boqQty: 100, executedQty: 26, pendingQty: 9 });
    expect(executedQuantities(p, 'hvac')).toEqual({ boqQty: 60, executedQty: 6, pendingQty: 9 });
    const [row] = technicalProgress([p], [], [], now);
    expect(row).toMatchObject({ approvedPercent: 40, pendingPercent: 15, pendingReports: 1, executedPct: 26 });
  });

  it('breaks progress down by system', () => {
    const rows = progressBySystem([project({})]);
    expect(rows.map((r) => [r.system, r.approvedPercent, r.executedQty, r.boqQty])).toEqual([
      ['concrete', 60, 20, 40],
      ['hvac', 20, 6, 60]
    ]);
  });

  it('counts tasks, overdue ones and the planned vs actual variance', () => {
    const tasks = [
      // Finished 2 days late.
      task({
        status: 'done',
        plannedFinish: '2026-11-05T08:00:00Z',
        actualFinish: '2026-11-07T08:00:00Z',
        plannedStart: '2026-11-01T08:00:00Z',
        actualStart: '2026-11-02T08:00:00Z'
      }),
      // Finished 1 day early.
      task({ status: 'done', plannedFinish: '2026-11-10T08:00:00Z', actualFinish: '2026-11-09T08:00:00Z' }),
      // Open, 4 days past its planned finish.
      task({ status: 'inProgress', due: '2026-11-13T08:00:00Z' }),
      // Open and on time.
      task({ status: 'todo', due: '2026-11-25T08:00:00Z' }),
      // Another project.
      task({ projectId: 'p-9', status: 'todo', due: '2026-11-01T08:00:00Z' })
    ];
    const [row] = technicalProgress([project({})], tasks, [], now);
    expect(row).toMatchObject({
      tasksTotal: 4,
      tasksDone: 2,
      tasksOpen: 2,
      tasksOverdue: 1,
      tasksLate: 2,
      avgStartVariance: 1
    });
    // (+2 − 1 + 4) / 3
    expect(row.avgFinishVariance).toBeCloseTo(5 / 3);
  });

  it('lists open delay records with their causes and counts failed mandatory tests', () => {
    const delay = (id: string, status: 'open' | 'resolved', cause: 'client' | 'supplierDelay') => ({
      id,
      taskId: 't',
      projectId: 'p-1',
      cause,
      detail: label,
      ownerId: 'emp-19',
      correctiveAction: label,
      targetDate: '2026-11-20',
      status,
      escalation: 'projectManager' as const,
      createdBy: 'emp-12',
      createdAt: '2026-11-10',
      updatedAt: '2026-11-10',
      history: []
    });
    const p = project({
      delayRecords: [
        delay('d1', 'open', 'client'),
        delay('d2', 'open', 'client'),
        delay('d3', 'resolved', 'supplierDelay')
      ]
    });
    const lists = [
      list({}, [
        { id: 'm1', label, mandatory: true, state: 'fail' },
        { id: 'm2', label, mandatory: true, state: 'pending' },
        { id: 'o1', label, mandatory: false, state: 'fail' }
      ]),
      list({ kind: 'qc' }, [{ id: 'q1', label, mandatory: true, state: 'fail' }])
    ];
    const [row] = technicalProgress([p], [], lists, now);
    expect(row).toMatchObject({ openDelays: 2, delayCauses: ['client'], failedMandatory: 1 });
  });
});
