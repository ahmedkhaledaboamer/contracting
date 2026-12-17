import { afterEach, describe, expect, it, vi } from 'vitest';
import { devices } from '../data/finance';
import { clients } from '../data/clients';
import { inventory } from '../data/inventory';
import { purchaseOrders } from '../data/procurement';
import { projects, techTasks } from '../data/projects';
import {
  deleteReportSchedule,
  reportSchedules,
  runReportSchedules,
  saveReportSchedule,
  updateReportSchedule,
  visibleSchedules
} from '../features/insights/engine';
import { applyNotificationPrefs } from '../features/insights/notificationPrefs';
import { nextRun, type ReportScheduleInput } from '../features/insights/reportSchedules';
import { sensitiveAuditLog } from '../features/security/audit';
import { roleOfUser } from '../lib/permissions';
import { auditLogFor, HIDDEN, watchChanges } from './auditDiff';
import { myDay, scan } from './myDay';
import './handlers';

const CEO = 'emp-1';
const PM = 'emp-12';
const ACCOUNTANT = 'emp-13';
const TECHNICAL_MANAGER = 'emp-11';
const SALES_ENGINEER = 'emp-4';
const STOREKEEPER = 'emp-43';

afterEach(() => vi.useRealTimers());

describe('my day', () => {
  it('lists only the person’s own open tasks, up to a week ahead', () => {
    const task = techTasks[0];
    const before = { ...task };
    Object.assign(task, { assigneeId: TECHNICAL_MANAGER, status: 'todo', due: new Date().toISOString() });
    expect(myDay(TECHNICAL_MANAGER).some((x) => x.kind === 'task' && x.id === task.id)).toBe(true);
    expect(myDay(CEO).some((x) => x.id === task.id)).toBe(false);
    task.due = new Date(Date.now() + 20 * 86_400_000).toISOString();
    expect(myDay(TECHNICAL_MANAGER).some((x) => x.id === task.id)).toBe(false);
    Object.assign(task, before);
  });

  it('shows deliveries only to those who receive or chase them', () => {
    const order = purchaseOrders[0];
    const before = { ...order };
    Object.assign(order, { status: 'approved', delivery: 'ordered', eta: new Date().toISOString() });
    expect(myDay(STOREKEEPER).some((x) => x.kind === 'delivery' && x.id === order.id)).toBe(true);
    expect(myDay(ACCOUNTANT).some((x) => x.kind === 'delivery')).toBe(false);
    Object.assign(order, before);
  });
});

describe('scan', () => {
  it('finds an item by its printed label, in any case', () => {
    const item = inventory[0];
    expect(scan(` ${item.sku.toLowerCase()}|${item.model}`, STOREKEEPER)).toContainEqual(
      expect.objectContaining({ kind: 'item', to: `/store/inventory?open=${item.id}` })
    );
    expect(scan('NO-SUCH-CODE', CEO)).toEqual([]);
    expect(scan('', CEO)).toEqual([]);
  });

  it('never opens a list the role may not read', () => {
    expect(scan(inventory[0].sku, SALES_ENGINEER)).toEqual([]);
    expect(scan(projects[0].code, SALES_ENGINEER)).toEqual([]);
    const other = projects.find((p) => p.pmId !== PM);
    if (other) expect(scan(other.code, PM)).toEqual([]);
    if (devices[0]) expect(scan(devices[0].serial, CEO).some((x) => x.kind === 'device')).toBe(true);
  });
});

describe('scheduled reports', () => {
  const input: ReportScheduleInput = {
    report: 'finance',
    frequency: 'daily',
    hour: 8,
    recipientIds: [ACCOUNTANT],
    email: false,
    active: true
  };
  afterEach(() => reportSchedules.splice(0));

  it('refuses a report or a recipient outside the role', () => {
    expect(() => saveReportSchedule(input, SALES_ENGINEER)).toThrow('insights.schedule.err.report');
    expect(() => saveReportSchedule({ ...input, recipientIds: [SALES_ENGINEER] }, ACCOUNTANT)).toThrow(
      'insights.schedule.err.recipient'
    );
    expect(() => saveReportSchedule({ ...input, recipientIds: [] }, ACCOUNTANT)).toThrow(
      'insights.schedule.err.recipients'
    );
    expect(() => saveReportSchedule({ ...input, frequency: 'weekly', day: 7 }, ACCOUNTANT)).toThrow(
      'insights.schedule.err.time'
    );
  });

  it('belongs to whoever made it, and to CEO and GM', () => {
    const { id } = saveReportSchedule(input, ACCOUNTANT);
    expect(visibleSchedules(SALES_ENGINEER)).toEqual([]);
    expect(visibleSchedules(CEO)).toHaveLength(1);
    expect(updateReportSchedule(id, input, SALES_ENGINEER)).toBeNull();
    expect(deleteReportSchedule(id, SALES_ENGINEER)).toBe(false);
    expect(deleteReportSchedule(id, CEO)).toBe(true);
  });

  it('sends once when due, only to those who may still read it', () => {
    const s = saveReportSchedule(input, ACCOUNTANT);
    s.recipientIds = [ACCOUNTANT, SALES_ENGINEER];
    const due = Date.parse(s.nextRunAt);
    const before = runReportSchedules(due - 1).length;
    const sent = runReportSchedules(due).filter((n) => n.id.startsWith(s.id));
    expect(sent.map((n) => n.recipientId)).toEqual([ACCOUNTANT]);
    expect(runReportSchedules(due)).toHaveLength(before + 1);
    expect(applyNotificationPrefs(ACCOUNTANT, sent)).toHaveLength(1);
    s.createdBy = SALES_ENGINEER;
    runReportSchedules(Date.parse(s.nextRunAt));
    expect(s.active).toBe(false);
  });

  it('works out the next time in UAE time', () => {
    const now = Date.parse('2026-12-11T06:00:00Z'); // Friday 10:00 in Dubai
    expect(nextRun({ frequency: 'daily', hour: 8 }, now)).toBe('2026-12-12T04:00:00.000Z');
    expect(nextRun({ frequency: 'daily', hour: 11 }, now)).toBe('2026-12-11T07:00:00.000Z');
    expect(nextRun({ frequency: 'weekly', day: 5, hour: 8 }, now)).toBe('2026-12-18T04:00:00.000Z');
    expect(nextRun({ frequency: 'monthly', day: 1, hour: 0 }, now)).toBe('2026-12-31T20:00:00.000Z');
  });
});

describe('audit log before and after', () => {
  it('keeps each changed field, masks secrets, and hides values from the System Administrator', () => {
    const client = clients[0] as unknown as Record<string, unknown> & { id: string };
    const { phone } = client;
    const log = watchChanges(CEO, { id: client.id, reason: 'Corrected' });
    client.phone = '+971 50 000 0000';
    client.bankAccount = 'AE99';
    log();
    client.phone = phone;
    delete client.bankAccount;
    const own = (role: ReturnType<typeof roleOfUser>) => auditLogFor(role)[0];
    expect(own('ceo')).toMatchObject({ area: 'sales', action: 'client.updated', reason: 'Corrected' });
    expect(own('ceo').changes).toContainEqual({ field: 'phone', from: String(phone ?? ''), to: '+971 50 000 0000' });
    expect(JSON.stringify(own('ceo'))).not.toContain('AE99');
    expect(own('systemAdmin').changes?.every((c) => c.from === HIDDEN && c.to === HIDDEN)).toBe(true);
    const count = sensitiveAuditLog.length;
    watchChanges(CEO, { id: client.id })();
    expect(sensitiveAuditLog).toHaveLength(count);
  });
});
