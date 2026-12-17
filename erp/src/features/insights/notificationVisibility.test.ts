import { describe, expect, it } from 'vitest';
import type { AppNotification, NotificationType, RoleId } from '../../types/domain';
import { roles } from '../../lib/permissions';
import {
  canOpenLink,
  fallbackLink,
  isNotificationVisible,
  notificationLink,
  visibleNotifications,
  worksIn,
  prioritizeNotifications,
  waitingDays
} from './notificationVisibility';

const userOf = (role: RoleId) => roles.find((r) => r.id === role)?.userId ?? '';
const note = (over: Partial<AppNotification>): AppNotification => ({
  id: 'n',
  type: 'approval',
  dept: 'procurement',
  title: { en: 't', ar: 't' },
  body: { en: 'b', ar: 'b' },
  time: '2026-11-17T08:00:00Z',
  read: false,
  ...over
});
const sees = (n: AppNotification, role: RoleId) => isNotificationVisible(n, role, userOf(role));

describe('notification visibility', () => {
  it('opens a link only when the route guard would let the role in, query strings included', () => {
    expect(canOpenLink('procurementOfficer', '/store/alerts?item=inv-1')).toBe(true);
    expect(canOpenLink('accountant', '/store/alerts?item=inv-1')).toBe(false);
    expect(canOpenLink('projectManager', '/store/alerts?item=inv-1')).toBe(false);
    expect(canOpenLink('hrManager', '/hr/employees/emp-3?tab=documents')).toBe(true);
    expect(canOpenLink('maintenanceManager', '/service/amc?q=AMC-1')).toBe(true);
    expect(canOpenLink('ceo', '/approvals?quotation=QT-1')).toBe(true);
  });

  it('hides a department notification from roles that only read that department', () => {
    const lowStock = note({ type: 'stock', link: '/store/alerts?item=inv-1' });
    expect(worksIn('accountant', 'procurement')).toBe(false);
    expect(sees(lowStock, 'accountant')).toBe(false);
    expect(sees(lowStock, 'projectManager')).toBe(false);
    expect(sees(lowStock, 'procurementManager')).toBe(true);
    expect(sees(lowStock, 'ceo')).toBe(true);
  });

  it('never shows a notification whose page the role cannot open', () => {
    // System Admin works in "management" but cannot open Approvals.
    const gmApproval = note({ dept: 'management', link: '/approvals?quotation=QT-1' });
    expect(sees(gmApproval, 'systemAdmin')).toBe(false);
    expect(sees(gmApproval, 'gm')).toBe(true);
    // Sales may not open the AMC register, so an AMC reminder for Sales opens the customer instead.
    const amcForSales = note({ dept: 'sales', recipientId: userOf('salesEngineer'), link: '/service/amc?q=AMC-1' });
    expect(sees(amcForSales, 'salesEngineer')).toBe(false);
    expect(sees({ ...amcForSales, link: '/clients/c-1' }, 'salesEngineer')).toBe(true);
  });

  it('shows a personal notification to its recipient (and the CEO) only', () => {
    const docs = note({
      type: 'sla',
      dept: 'hr',
      recipientId: userOf('hrManager'),
      link: '/hr/employees/emp-3?tab=documents'
    });
    expect(sees(docs, 'hrManager')).toBe(true);
    expect(sees(docs, 'ceo')).toBe(true);
    expect(sees(docs, 'gm')).toBe(false);
    const delay = note({
      type: 'overdue',
      dept: 'projects',
      recipientId: userOf('projectManager'),
      link: '/technical/tasks?task=TASK-001'
    });
    expect(sees(delay, 'projectManager')).toBe(true);
    expect(sees(delay, 'technicalManager')).toBe(false);
  });

  it('gives each role the notifications meant for it', () => {
    const list = [
      note({ id: 'stock', type: 'stock', dept: 'procurement', link: '/store/alerts?item=inv-1' }),
      note({ id: 'pay', type: 'payment', dept: 'finance', link: '/finance/payments?payment=PAY-1' }),
      note({ id: 'ticket', type: 'sla', dept: 'maintenance', link: '/service/tickets?ticket=tkt-1' }),
      note({ id: 'leave', dept: 'hr', link: '/hr/leave?request=LV-1' }),
      note({ id: 'team', dept: 'technical', link: '/projects/prj-1?tab=team' })
    ];
    const ids = (role: RoleId) => visibleNotifications(list, role, userOf(role)).map((n) => n.id);
    expect(ids('accountant')).toEqual(['pay']);
    expect(ids('hrManager')).toEqual(['leave']);
    expect(ids('maintenanceManager')).toEqual(['ticket']);
    expect(ids('customerServiceAgent')).toEqual(['ticket']);
    expect(ids('procurementOfficer')).toEqual(['stock']);
    expect(ids('technicalManager')).toEqual(['team']);
    expect(ids('ceo')).toEqual(['stock', 'pay', 'ticket', 'leave', 'team']);
  });

  it('sends an older notification without a link to the department page the role can open', () => {
    expect(fallbackLink('accountant', 'finance')).toMatch(/^\/finance\//);
    expect(canOpenLink('accountant', fallbackLink('accountant', 'finance'))).toBe(true);
    expect(fallbackLink('hrManager', 'sales')).toBe('/approvals');
    const old = note({ dept: 'finance', type: 'payment' });
    expect(notificationLink(old, 'accountant')).toBe(fallbackLink('accountant', 'finance'));
    expect(notificationLink({ ...old, link: '/finance/invoices?invoice=INV-1' }, 'accountant')).toBe(
      '/finance/invoices?invoice=INV-1'
    );
  });
});

describe('notification priority and aging (badge 99+ vs approvals)', () => {
  const at = (daysAgo: number) => new Date(Date.parse('2026-12-01T09:00:00Z') - daysAgo * 86_400_000).toISOString();
  const n = (id: string, type: NotificationType, read: boolean, daysAgo: number) => ({
    id,
    type,
    read,
    time: at(daysAgo)
  });

  it('lists unread first, decisions and late items before information, newest first', () => {
    const sorted = prioritizeNotifications([
      n('lead-new', 'lead', false, 0),
      n('approval-read', 'approval', true, 0),
      n('approval-old', 'approval', false, 5),
      n('sla', 'sla', false, 1),
      n('approval-new', 'approval', false, 1)
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['approval-new', 'approval-old', 'sla', 'lead-new', 'approval-read']);
  });

  it('counts the days an unread notification has waited', () => {
    const now = Date.parse('2026-12-01T09:00:00Z');
    expect(waitingDays(n('a', 'approval', false, 5), now)).toBe(5);
    expect(waitingDays(n('b', 'approval', true, 5), now)).toBe(0);
  });
});
