import { describe, expect, it } from 'vitest';
import { addTraining, assignAsset, completeTraining, requestLeave, returnAsset } from '../backoffice/engine';
import { companyAssets, profileOf, trainingRecords } from '../../data/hr';
import { employees } from '../../data/employees';
import { roles } from '../../lib/permissions';
import {
  addAsset,
  assertAssignable,
  cancelLeave,
  deleteTraining,
  retireAsset,
  updateAsset,
  updateTraining
} from './hrRecords';
import { leaveCancelBlocker } from './leaveCancel';

const hrId = roles.find((r) => r.id === 'hrManager')!.userId;
const [first, second] = employees.filter((e) => e.id !== hrId && profileOf(e.id));
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

describe('training edit and delete', () => {
  it('edits and deletes planned training; completed training stays', () => {
    const planned = {
      employeeId: first.id,
      course: { en: 'Scaffold safety basics', ar: 'أساسيات سلامة السقالات' },
      provider: 'Dunes Safety Training Centre',
      date: inDays(10),
      hours: 8,
      status: 'planned' as const
    };
    const row = addTraining(planned);
    const edited = updateTraining(row.id, {
      employeeId: second.id,
      course: 'Scaffold safety advanced',
      provider: 'Dunes Safety Training Centre',
      date: inDays(12).slice(0, 10),
      hours: 16
    });
    expect(edited).toMatchObject({ employeeId: second.id, hours: 16, course: { en: 'Scaffold safety advanced' } });
    expect(() =>
      updateTraining(row.id, { employeeId: second.id, course: 'x', provider: 'p', date: inDays(1), hours: 0 })
    ).toThrow('hr.trn.blocked.hours');
    completeTraining(row.id);
    expect(() => deleteTraining(row.id, hrId)).toThrow('hr.trn.blocked.completed');

    const other = addTraining(planned);
    deleteTraining(other.id, hrId);
    expect(trainingRecords.some((x) => x.id === other.id)).toBe(false);
  });
});

describe('asset register', () => {
  it('adds, edits and retires assets; serials stay unique and assigned assets cannot retire', () => {
    const asset = addAsset({ kind: 'laptop', name: 'Dell Latitude 7450', serial: 'TEST-LT-001' });
    expect(asset.status).toBe('available');
    expect(() => addAsset({ kind: 'phone', name: 'Phone', serial: ' test-lt-001 ' })).toThrow(
      'hr.asset.blocked.duplicateSerial'
    );
    expect(updateAsset(asset.id, { kind: 'laptop', name: 'Dell Latitude 7450 i7', serial: 'TEST-LT-001' }).name).toBe(
      'Dell Latitude 7450 i7'
    );
    assignAsset(asset.id, first.id);
    expect(() => retireAsset(asset.id, 'Screen broken', hrId)).toThrow('hr.asset.blocked.assigned');
    returnAsset(asset.id);
    expect(() => retireAsset(asset.id, 'x', hrId)).toThrow('hr.asset.blocked.reason');
    expect(retireAsset(asset.id, 'Screen broken beyond repair', hrId).status).toBe('retired');
    expect(() => assertAssignable(asset.id)).toThrow('hr.asset.blocked.retired');
    expect(companyAssets.some((a) => a.id === asset.id)).toBe(true);
  });
});

describe('leave cancellation', () => {
  it('lets the requester cancel a pending request, and nobody else but HR', () => {
    const request = requestLeave({ employeeId: first.id, type: 'annual', from: inDays(20), to: inDays(21), days: 2 });
    expect(() => cancelLeave(request.id, second.id)).toThrow('hr.leave.cancel.notOwn');
    expect(cancelLeave(request.id, first.id, 'Plans changed')).toMatchObject({
      status: 'cancelled',
      cancellation: { by: first.id, reason: 'Plans changed' }
    });
    expect(() => cancelLeave(request.id, first.id)).toThrow('hr.leave.cancel.closed');
  });

  it('gives back the days of approved leave that has not started; started leave stays', () => {
    const profile = profileOf(first.id)!;
    const future = requestLeave({ employeeId: first.id, type: 'annual', from: inDays(30), to: inDays(32), days: 3 });
    future.status = 'approved';
    profile.balances.annual -= 3;
    const before = profile.balances.annual;
    cancelLeave(future.id, hrId);
    expect(profile.balances.annual).toBe(before + 3);

    const started = requestLeave({ employeeId: first.id, type: 'annual', from: inDays(-1), to: inDays(1), days: 3 });
    started.status = 'approved';
    expect(leaveCancelBlocker(started)).toBe('started');
    expect(() => cancelLeave(started.id, first.id)).toThrow('hr.leave.cancel.started');
  });
});
