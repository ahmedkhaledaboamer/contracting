import { beforeEach, describe, expect, it } from 'vitest';
import { computeAutomaticAlerts, resetAutomaticAlertsForTests } from '../alerts/engine';
import { profileOf } from '../../data/hr';
import { roles } from '../../lib/permissions';
import type { AppNotification } from '../../types/domain';
import type { LeaveRequest } from '../../types/backoffice';

const HR_MANAGER = roles.find((r) => r.id === 'hrManager')?.userId;
const now = new Date('2026-11-20T08:00:00Z');
const run = (notifications: AppNotification[], leaves: LeaveRequest[]) =>
  computeAutomaticAlerts({ now, tasks: [], projects: [], invoices: [], amcs: [], notifications, leads: [], leaves });

const leave = (over: Partial<LeaveRequest>): LeaveRequest => ({
  id: 'lv-test',
  code: 'LR-900',
  employeeId: 'emp-4',
  type: 'annual',
  from: '2026-11-18T00:00:00.000Z',
  to: '2026-11-19T00:00:00.000Z',
  days: 2,
  status: 'pending',
  approvalStage: 'departmentManager',
  ...over
});

describe('pending leave whose start date passed', () => {
  beforeEach(() => resetAutomaticAlertsForTests());

  it('alerts the department manager and the HR Manager once, with a link to the request', () => {
    const notifications: AppNotification[] = [];
    run(notifications, [leave({})]);
    const manager = profileOf('emp-4')?.managerId;
    expect(notifications.map((n) => n.recipientId).sort()).toEqual([manager, HR_MANAGER].sort());
    expect(notifications[0]).toMatchObject({ dept: 'hr', type: 'overdue', link: '/hr/leave?open=lv-test' });
    expect(notifications[0].title.en).toBe('Leave LR-900 started without a decision');
    run(notifications, [leave({})]);
    expect(notifications).toHaveLength(2);
  });

  it('at the HR stage only HR is alerted; decided or future leave raises nothing', () => {
    const notifications: AppNotification[] = [];
    run(notifications, [
      leave({ id: 'lv-hr', approvalStage: 'hr' }),
      leave({ id: 'lv-ok', status: 'approved', approvalStage: 'complete' }),
      leave({ id: 'lv-later', from: '2026-12-01T00:00:00.000Z' })
    ]);
    expect(notifications.map((n) => [n.recipientId, n.link])).toEqual([[HR_MANAGER, '/hr/leave?open=lv-hr']]);
  });
});
