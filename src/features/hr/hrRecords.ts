import type { AssetKind, CompanyAsset, LeaveRequest, TrainingRecord } from '../../types/backoffice';
import { companyAssets, leaveRequests, profileOf, trainingRecords } from '../../data/hr';
import { employees } from '../../data/employees';
import { roleOfUser } from '../../lib/permissions';
import { auditSensitive } from '../security/audit';
import { must, nextSerial } from '../engineUtils';
import { nextCode } from '../../data/settings';
import { leaveCancelBlocker } from './leaveCancel';

/* HR record edits outside the payroll and approval chains: training, the asset register and leave cancellation. */

const ASSET_KINDS: AssetKind[] = ['laptop', 'phone', 'vehicle', 'tool', 'other'];

const validDay = (value?: string) => Boolean(value) && !Number.isNaN(new Date(value as string).getTime());
const roleOf = (actorId: string) => roleOfUser(actorId);

/* ---------- training ---------- */

export interface TrainingChanges {
  employeeId: string;
  course: string;
  provider: string;
  date: string;
  hours: number;
}

const trainingOf = (id: string) =>
  must(
    trainingRecords.find((x) => x.id === id),
    'Training'
  );

/** HR corrects a planned course. A completed one stays as recorded, as it counts for the employee. */
export function updateTraining(id: string, input: TrainingChanges): TrainingRecord {
  const row = trainingOf(id);
  if (row.status === 'completed') throw new Error('hr.trn.blocked.completed');
  if (!employees.some((e) => e.id === input.employeeId)) throw new Error('hr.edit.unknownEmployee');
  const course = input.course?.trim();
  if (!course || !input.provider?.trim()) throw new Error('hr.trn.blocked.details');
  if (!validDay(input.date)) throw new Error('validation.date');
  if (!(input.hours >= 1 && input.hours <= 500)) throw new Error('hr.trn.blocked.hours');
  row.employeeId = input.employeeId;
  if (course !== row.course.en && course !== row.course.ar) row.course = { en: course, ar: course };
  row.provider = input.provider.trim();
  row.date = new Date(input.date).toISOString();
  row.hours = input.hours;
  return row;
}

/** Removes a planned course that will not take place. Completed training cannot be deleted. */
export function deleteTraining(id: string, actorId: string): void {
  const row = trainingOf(id);
  if (row.status === 'completed') throw new Error('hr.trn.blocked.completed');
  trainingRecords.splice(trainingRecords.indexOf(row), 1);
  auditSensitive(actorId, 'employee', `deleted planned training ${row.course.en}`, row.employeeId);
}

/* ---------- asset register ---------- */

export interface AssetInput {
  kind: AssetKind;
  name: string;
  serial: string;
  purchaseDate?: string;
  notes?: string;
}

const assetOf = (id: string) =>
  must(
    companyAssets.find((x) => x.id === id),
    'Asset'
  );

function checkAsset(input: AssetInput, id?: string) {
  if (!ASSET_KINDS.includes(input.kind)) throw new Error('hr.asset.blocked.kind');
  if (!input.name?.trim()) throw new Error('hr.asset.blocked.name');
  const serial = input.serial?.trim().toUpperCase();
  if (!serial) throw new Error('hr.asset.blocked.serial');
  if (companyAssets.some((a) => a.id !== id && a.serial.trim().toUpperCase() === serial))
    throw new Error('hr.asset.blocked.duplicateSerial');
  if (input.purchaseDate && !validDay(input.purchaseDate)) throw new Error('validation.date');
}

/** HR registers equipment that can be handed to staff: laptops, phones, vehicles, tools. It starts available. */
export function addAsset(input: AssetInput): CompanyAsset {
  checkAsset(input);
  const n = nextSerial();
  const row: CompanyAsset = {
    id: `as-${n}`,
    code: nextCode('asset'),
    kind: input.kind,
    name: input.name.trim(),
    serial: input.serial.trim(),
    purchaseDate: input.purchaseDate || undefined,
    notes: input.notes?.trim() || undefined,
    status: 'available'
  };
  companyAssets.unshift(row);
  return row;
}

/** Corrects an asset's details. Who holds it changes by assign / return only. */
export function updateAsset(id: string, input: AssetInput): CompanyAsset {
  const row = assetOf(id);
  if (row.status === 'retired') throw new Error('hr.asset.blocked.retired');
  checkAsset(input, id);
  Object.assign(row, {
    kind: input.kind,
    name: input.name.trim(),
    serial: input.serial.trim(),
    purchaseDate: input.purchaseDate || undefined,
    notes: input.notes?.trim() || undefined
  });
  return row;
}

/** Disposes of, writes off or records the loss of an asset. It must be returned first; it stays in the register. */
export function retireAsset(id: string, reason: string, actorId: string): CompanyAsset {
  const row = assetOf(id);
  if (row.status === 'retired') throw new Error('hr.asset.blocked.retired');
  if (row.status === 'assigned' || row.employeeId) throw new Error('hr.asset.blocked.assigned');
  if (!reason?.trim() || reason.trim().length < 3) throw new Error('hr.asset.blocked.reason');
  row.status = 'retired';
  row.retirement = { by: actorId, at: new Date().toISOString(), reason: reason.trim() };
  return row;
}

/** Assignment is refused for a retired asset (checked before `assignAsset`). */
export function assertAssignable(id: string) {
  if (assetOf(id).status === 'retired') throw new Error('hr.asset.blocked.retired');
}

/* ---------- leave ---------- */

/**
 * The employee withdraws their own leave request: a pending one, or an approved one that has not started yet (its days
 * go back to the balance). HR may cancel any such request for the employee.
 */
export function cancelLeave(id: string, actorId: string, reason?: string, today = new Date()): LeaveRequest {
  const row = must(
    leaveRequests.find((l) => l.id === id),
    'Leave'
  );
  const isHr = roleOf(actorId) === 'hrManager';
  if (row.employeeId !== actorId && !isHr) throw new Error('hr.leave.cancel.notOwn');
  const blocker = leaveCancelBlocker(row, today.toISOString().slice(0, 10));
  if (blocker) throw new Error(`hr.leave.cancel.${blocker}`);
  if (row.status === 'approved') {
    const profile = profileOf(row.employeeId);
    // A type without a balance gives nothing back.
    if (profile?.balances[row.type] !== undefined) profile.balances[row.type] += row.days;
  }
  row.status = 'cancelled';
  row.cancellation = { by: actorId, at: today.toISOString(), reason: reason?.trim() || undefined };
  auditSensitive(actorId, 'leave', 'cancelled leave request', row.code);
  return row;
}
