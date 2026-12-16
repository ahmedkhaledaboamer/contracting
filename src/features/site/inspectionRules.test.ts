import { describe, expect, it } from 'vitest';
import type { InspectionRequest } from '../../types/site';
import {
  decisionProblem,
  isNcrOverdue,
  ncrCloseProblem,
  ncrState,
  ncrStatusAfterUpdate,
  passRate,
  passRates,
  reinspectionProblem
} from './inspectionRules';

type Decided = Pick<InspectionRequest, 'id' | 'projectId' | 'status' | 'reinspectionOf'>;
const ir = (id: string, projectId: string, status: InspectionRequest['status'], reinspectionOf?: string): Decided => ({
  id,
  projectId,
  status,
  ...(reinspectionOf ? { reinspectionOf } : {})
});

describe('first-time pass rate', () => {
  const requests = [
    ir('ir-1', 'prj-1', 'approved'),
    ir('ir-2', 'prj-1', 'approvedWithComments'),
    ir('ir-3', 'prj-1', 'approved'),
    ir('ir-4', 'prj-1', 'rejected'),
    ir('ir-5', 'prj-1', 'approved', 'ir-4'),
    ir('ir-6', 'prj-1', 'pending'),
    ir('ir-7', 'prj-1', 'cancelled'),
    ir('ir-8', 'prj-2', 'rejected'),
    ir('ir-9', 'prj-2', 'pending', 'ir-8'),
    ir('ir-10', 'prj-3', 'pending')
  ];

  it('is the approvals of first requests over every decided request, per project', () => {
    expect(passRates(requests)).toEqual([
      // 3 first-time approvals; decided: 3 approvals, the rejection and its re-inspection.
      { projectId: 'prj-1', decided: 5, firstTimeApprovals: 3, rate: 60 },
      { projectId: 'prj-2', decided: 1, firstTimeApprovals: 0, rate: 0 }
    ]);
    expect(passRate(requests)).toBe(50);
    expect(passRate(requests.filter((r) => r.projectId === 'prj-3'))).toBeNull();
    expect(passRate([ir('a', 'p', 'approved'), ir('b', 'p', 'approved'), ir('c', 'p', 'rejected')])).toBe(66.7);
  });
});

describe('inspection requests', () => {
  it('records the decision of a pending request, with comments unless plainly approved', () => {
    const pending = { status: 'pending' as const };
    expect(decisionProblem(pending, 'approved')).toBeUndefined();
    expect(decisionProblem(pending, 'approvedWithComments', 'Add spacers')).toBeUndefined();
    expect(decisionProblem(pending, 'rejected', ' ')).toBe('siteOps.inspections.err.comments');
    expect(decisionProblem(pending, 'approvedWithComments')).toBe('siteOps.inspections.err.comments');
    expect(decisionProblem(pending, 'cancelled')).toBe('validation.invalid');
    expect(decisionProblem({ status: 'approved' }, 'rejected', 'Late')).toBe('siteOps.inspections.err.notPending');
  });

  it('re-inspects a rejected request once, on the same project', () => {
    const rejected = { id: 'ir-4', status: 'rejected' as const, projectId: 'prj-1' };
    expect(reinspectionProblem(rejected, 'prj-1', [])).toBeUndefined();
    expect(reinspectionProblem(rejected, 'prj-2', [])).toBe('siteOps.inspections.err.otherProject');
    expect(reinspectionProblem({ ...rejected, status: 'approved' }, 'prj-1', [])).toBe(
      'siteOps.inspections.err.notRejected'
    );
    expect(reinspectionProblem(undefined, 'prj-1', [])).toBe('siteOps.inspections.err.notRejected');
    expect(reinspectionProblem(rejected, 'prj-1', [{ status: 'pending', reinspectionOf: 'ir-4' }])).toBe(
      'siteOps.inspections.err.alreadyReinspected'
    );
    expect(reinspectionProblem(rejected, 'prj-1', [{ status: 'cancelled', reinspectionOf: 'ir-4' }])).toBeUndefined();
  });
});

describe('non-conformance reports', () => {
  it('is overdue while not closed after its due date', () => {
    const today = '2026-12-15';
    expect(isNcrOverdue({ status: 'open', dueDate: '2026-12-14' }, today)).toBe(true);
    expect(isNcrOverdue({ status: 'actionProposed', dueDate: '2026-12-14' }, today)).toBe(true);
    expect(isNcrOverdue({ status: 'open', dueDate: '2026-12-15' }, today)).toBe(false);
    expect(isNcrOverdue({ status: 'closed', dueDate: '2026-12-01' }, today)).toBe(false);
    expect(ncrState({ status: 'open', dueDate: '2026-12-01' }, today)).toBe('overdue');
    expect(ncrState({ status: 'actionProposed', dueDate: '2026-12-20' }, today)).toBe('actionProposed');
  });

  it('moves to action proposed with a corrective action, and closes only with one', () => {
    expect(ncrStatusAfterUpdate('open', {})).toBe('open');
    expect(ncrStatusAfterUpdate('open', { correctiveAction: 'Grout repair' })).toBe('actionProposed');
    expect(
      ncrCloseProblem({ status: 'actionProposed', correctiveAction: 'Grout repair to the columns' })
    ).toBeUndefined();
    expect(ncrCloseProblem({ status: 'open' })).toBe('siteOps.inspections.err.correctiveAction');
    expect(ncrCloseProblem({ status: 'closed', correctiveAction: 'Done before' })).toBe(
      'siteOps.inspections.err.ncrClosed'
    );
  });
});
