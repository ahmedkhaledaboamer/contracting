import { describe, expect, it } from 'vitest';
import { decideLeaveStep, documentExpiryAlerts, leaveChain } from './complianceEngine';

describe('HR compliance flows', () => {
  it('requires Department Manager before HR approval', () => {
    const request = {
      id: 'l1',
      code: 'LV-1',
      employeeId: 'emp-4',
      type: 'annual' as const,
      from: '',
      to: '',
      days: 1,
      status: 'pending' as const,
      approvalStage: 'departmentManager' as const
    };
    const hr = { id: 'emp-15', role: 'hrManager' as const };
    const chain = leaveChain('emp-4', 'emp-3');
    expect(() => decideLeaveStep(request, hr, chain, true)).toThrow('hr.leave.departmentManagerOnly');
    const departmentApproved = decideLeaveStep(request, { id: 'emp-3', role: 'salesManager' }, chain, true);
    expect(departmentApproved.approvalStage).toBe('hr');
    expect(decideLeaveStep(departmentApproved, hr, chain, true).status).toBe('approved');
    // A manager with no account leaves the decision to HR.
    expect(decideLeaveStep(request, hr, leaveChain('emp-4', 'emp-999'), true).status).toBe('approved');
    // Nobody decides their own: the HR Manager's leave goes to the GM / CEO, finally.
    const own = { ...request, employeeId: 'emp-15' };
    const ofHr = leaveChain('emp-15', undefined);
    expect(() => decideLeaveStep(own, hr, ofHr, true)).toThrow('finance.blocked.ownRequest');
    expect(decideLeaveStep(own, { id: 'emp-2', role: 'gm' }, ofHr, true).status).toBe('approved');
  });
  it('puts each document in its tightest alert stage: <=30, <=15, <=7 days and expired', () => {
    const now = new Date('2026-11-16T00:00:00Z');
    const docs = [45, 30, 20, 15, 7, 6, 0, -3].map((days) => ({
      id: `d${days}`,
      employeeId: 'emp-1',
      kind: 'contract' as const,
      number: String(days),
      expiry: new Date(now.getTime() + days * 86_400_000).toISOString()
    }));
    expect(documentExpiryAlerts(docs, now).map((item) => item.days)).toEqual([30, 30, 15, 7, 7, 0, 0]);
  });
});
