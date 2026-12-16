import { describe, expect, it } from 'vitest';
import type { AppNotification } from '../types/domain';
import { getRole } from '../lib/permissions';
import { mayCall } from '../lib/accessPolicy';
import { contentPosts, designRequests } from '../data/marketing';
import {
  calendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  eventEntries,
  updateCalendarEvent,
  type CalendarEventInput
} from './workspace/engine';
import { deleteReport, saveReport, updateReport } from './insights/engine';
import { assignRole, isAccountActive, setUserActive, userAccounts } from './security/engine';
import {
  applyNotificationPrefs,
  notificationPrefsOf,
  setNotificationPrefs,
  markNotificationsRead,
  withReadState
} from './insights/notificationPrefs';
import { cancelDesignRequest, deletePost, updateDesignRequest, updatePost } from './marketing/engine';

const CEO = getRole('ceo').userId;
const PM = getRole('projectManager').userId;
const SALES = getRole('salesEngineer').userId;
const ADMIN = getRole('systemAdmin').userId;

const event = (over: Partial<CalendarEventInput> = {}): CalendarEventInput => ({
  title: 'Design review',
  type: 'meeting',
  date: '2026-12-01',
  start: '10:00',
  end: '11:00',
  attendeeIds: [SALES],
  ...over
});

describe('calendar events', () => {
  it('validates times and attendees', () => {
    expect(() => createCalendarEvent(event({ end: '09:00' }), PM)).toThrow('calendar.event.blocked.endBeforeStart');
    expect(() => createCalendarEvent(event({ start: '', end: '11:00' }), PM)).toThrow('calendar.event.blocked.time');
    expect(() => createCalendarEvent(event({ attendeeIds: ['nobody'] }), PM)).toThrow(
      'calendar.event.blocked.attendee'
    );
  });

  it('is seen by its creator, attendees and executives, and changed only by its creator or CEO / GM', () => {
    const created = createCalendarEvent(event(), PM);
    expect(eventEntries(SALES).some((e) => e.id === created.id)).toBe(true);
    expect(eventEntries(CEO).some((e) => e.id === created.id)).toBe(true);
    expect(eventEntries(ADMIN).some((e) => e.id === created.id)).toBe(false);
    expect(() => updateCalendarEvent(created.id, event({ title: 'Moved' }), SALES)).toThrow(
      'calendar.event.blocked.notOwner'
    );
    // An all-day edit clears the times.
    expect(updateCalendarEvent(created.id, event({ start: '', end: '' }), CEO)).toMatchObject({
      start: undefined,
      end: undefined
    });
    expect(eventEntries(PM).find((e) => e.id === created.id)?.allDay).toBe(true);
    expect(() => deleteCalendarEvent(created.id, SALES)).toThrow('calendar.event.blocked.notOwner');
    deleteCalendarEvent(created.id, PM);
    expect(calendarEvents.some((e) => e.id === created.id)).toBe(false);
  });

  it('is open to every role at the endpoint', () => {
    expect(mayCall('salesEngineer', 'workspace', 'createEvent', false)).toBe(true);
    expect(mayCall('salesEngineer', 'workspace', 'deleteEvent', false)).toBe(true);
  });
});

describe('saved reports', () => {
  const layout = {
    module: 'invoices',
    fields: ['code'],
    filterField: '',
    filterValue: '',
    groupBy: '',
    chart: 'bar' as const
  };

  it('renames, refuses duplicates and deletes', () => {
    const a = saveReport({ id: 'rp-a', name: 'Open invoices', ...layout });
    saveReport({ id: 'rp-b', name: 'Paid invoices', ...layout });
    expect(() => updateReport(a.id, { name: 'paid  invoices', ...layout })).toThrow('insights.blocked.duplicate');
    expect(updateReport(a.id, { name: 'Overdue invoices', ...layout, chart: 'pie' })).toMatchObject({
      name: 'Overdue invoices',
      chart: 'pie'
    });
    expect(() => updateReport(a.id, { name: 'X', ...layout })).toThrow('insights.blocked.name');
    deleteReport(a.id);
    deleteReport('rp-b');
    expect(() => deleteReport(a.id)).toThrow('not found');
  });

  it('is limited to CEO, GM and the System Administrator', () => {
    expect(mayCall('systemAdmin', 'insights', 'deleteReport', false)).toBe(true);
    expect(mayCall('salesManager', 'insights', 'updateReport', false)).toBe(false);
  });
});

describe('user accounts', () => {
  const employeeWithoutAccount = 'emp-20';

  it('assigns a role to an employee and keeps demo accounts and the admin protected', () => {
    expect(userAccounts.some((a) => a.employeeId === employeeWithoutAccount)).toBe(false);
    expect(assignRole(employeeWithoutAccount, 'accountant', ADMIN)).toMatchObject({ role: 'accountant', active: true });
    expect(assignRole(employeeWithoutAccount, 'projectManager', ADMIN).role).toBe('projectManager');
    expect(() => assignRole(PM, 'accountant', ADMIN)).toThrow('security.users.blocked.builtIn');
    expect(() => setUserActive(ADMIN, false, ADMIN)).toThrow('security.users.blocked.self');
  });

  it('never removes the last active System Administrator', () => {
    const second = 'emp-21';
    assignRole(second, 'systemAdmin', ADMIN);
    setUserActive(second, false, ADMIN);
    // Only the built-in admin is active now; nobody else may deactivate it.
    expect(() => setUserActive(ADMIN, false, CEO)).toThrow('security.users.blocked.lastAdmin');
    setUserActive(second, true, ADMIN);
    setUserActive(ADMIN, false, second);
    expect(isAccountActive(ADMIN)).toBe(false);
    expect(() => assignRole(second, 'gm', CEO)).toThrow('security.users.blocked.lastAdmin');
    setUserActive(ADMIN, true, second);
    expect(isAccountActive(ADMIN)).toBe(true);
  });

  it('is changed by the System Administrator only; CEO and GM may view the accounts', () => {
    expect(mayCall('systemAdmin', 'security', 'assignRole', false)).toBe(true);
    expect(mayCall('ceo', 'security', 'setUserActive', false)).toBe(false);
    expect(mayCall('ceo', 'security', 'listUserAccounts', true)).toBe(true);
    expect(mayCall('salesManager', 'security', 'listUserAccounts', true)).toBe(false);
  });
});

describe('notification preferences', () => {
  const note = (id: string, type: AppNotification['type']): AppNotification => ({
    id,
    type,
    dept: 'sales',
    title: { en: id, ar: id },
    body: { en: id, ar: id },
    time: '2026-11-01T00:00:00.000Z',
    read: false
  });

  it('mutes kinds per user but never approvals', () => {
    expect(() => setNotificationPrefs(SALES, { inApp: ['lead'], email: [], digest: false, quiet: null })).toThrow(
      'notifications.prefs.blocked.mandatory'
    );
    setNotificationPrefs(SALES, {
      inApp: ['approval', 'lead'],
      email: ['approval'],
      digest: true,
      quiet: { from: 22, to: 6 }
    });
    expect(notificationPrefsOf(SALES).quiet).toEqual({ from: 22, to: 6 });
    const list = [note('a', 'approval'), note('b', 'stock'), note('c', 'lead')];
    expect(applyNotificationPrefs(SALES, list).map((n) => n.id)).toEqual(['a', 'c']);
    expect(applyNotificationPrefs(PM, list)).toHaveLength(3);
    expect(notificationPrefsOf(SALES).email).toEqual(['approval']);
    expect(() =>
      setNotificationPrefs(SALES, { inApp: ['approval'], email: [], digest: false, quiet: { from: 8, to: 8 } })
    ).toThrow('notifications.prefs.blocked.quiet');
    // INT-01: reading one leaves it unread for everyone else.
    markNotificationsRead(SALES, ['a']);
    expect(withReadState(SALES, list).map((n) => n.read)).toEqual([true, false, false]);
    expect(withReadState(PM, list).every((n) => !n.read)).toBe(true);
  });
});

describe('content posts and design requests', () => {
  it('edits and deletes only unpublished posts', () => {
    const published = contentPosts.find((p) => p.status === 'published');
    const open = contentPosts.find((p) => p.status !== 'published');
    if (!published || !open) throw new Error('fixture');
    const changes = { title: 'New title', platform: 'Instagram', campaignId: open.campaignId, publishAt: '2026-12-10' };
    expect(() => updatePost(published.id, changes)).toThrow('crmForms.blocked.postPublished');
    expect(() => deletePost(published.id)).toThrow('crmForms.blocked.postPublished');
    expect(updatePost(open.id, changes).title.en).toBe('New title');
    deletePost(open.id);
    expect(contentPosts.some((p) => p.id === open.id)).toBe(false);
  });

  it('withdraws only design requests not started', () => {
    const started = designRequests.find((d) => d.status !== 'open');
    const open = designRequests.find((d) => d.status === 'open');
    if (!started || !open) throw new Error('fixture');
    expect(() => cancelDesignRequest(started.id)).toThrow('crmForms.blocked.designStarted');
    expect(
      updateDesignRequest(open.id, {
        title: 'Brochure',
        kind: 'Print',
        campaignId: open.campaignId,
        priority: 'high',
        dueDate: '2026-12-20'
      }).priority
    ).toBe('high');
    cancelDesignRequest(open.id);
    expect(designRequests.some((d) => d.id === open.id)).toBe(false);
  });
});
