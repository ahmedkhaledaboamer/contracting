import type {
  Equipment,
  EquipmentCostLine,
  EquipmentCostRow,
  EquipmentCosts,
  EquipmentLog,
  EquipmentMoveKind,
  EquipmentStatus
} from '../../types/site';
import { round2 } from '../../utils/money';
import { daysBetween, isDay } from './siteDates';

/**
 * The rules of the equipment register: what a day's use costs, where a movement may take the plant, which usage logs
 * are accepted, the service and paper alerts, and the cost per project. Pure: the engine passes the records in.
 */

/** A day of plant hire is 8 hours worked. */
export const HOURS_PER_DAY = 8;
/** Plant that worked at all is charged at least half a day. */
export const MIN_CHARGED_DAYS = 0.5;
/** Service, insurance and registration dates alert this many days ahead (and stay red once passed). */
export const ALERT_WINDOW_DAYS = 30;

/**
 * Days of hire a day's use is charged: the hours worked ÷ 8, never less than half a day once the plant worked.
 * A day it only stood idle is not charged here: idle hours are logged to show utilisation, not to cost the project.
 */
export function chargedDays(hoursWorked: number): number {
  if (!(hoursWorked > 0)) return 0;
  return Math.max(MIN_CHARGED_DAYS, hoursWorked / HOURS_PER_DAY);
}

/** What a day's use costs the project: the daily rate × the charged days, to the fils. */
export const usageCost = (dailyRate: number, hoursWorked: number): number =>
  round2(dailyRate * chargedDays(hoursWorked));

/** Plant the company no longer holds (handed back or disposed of): read-only, no alerts, no logs. */
export const isGone = (status: EquipmentStatus): boolean => status === 'offHired' || status === 'retired';

/* ---------- movements ---------- */

/**
 * The project the plant was on during a day, read from its movements (newest first): the last move made on or before
 * that day decides. Undefined when it was in the yard, in maintenance, gone, or not yet registered.
 */
export function projectOn(e: Pick<Equipment, 'movements'>, day: string): string | undefined {
  const last = e.movements.find((m) => m.date <= day);
  return last?.kind === 'allocate' ? last.projectId : undefined;
}

/**
 * The moves open to plant in each status. Plant on a project may move straight to another one; it goes back to the
 * yard before it is retired. Only rented plant is off-hired, only owned plant is retired.
 */
export function movesFor(e: Pick<Equipment, 'status' | 'ownership'>): EquipmentMoveKind[] {
  const end: EquipmentMoveKind = e.ownership === 'rented' ? 'offHire' : 'retire';
  switch (e.status) {
    case 'available':
      return ['allocate', 'maintenance', end];
    case 'onSite':
      return e.ownership === 'rented'
        ? ['allocate', 'return', 'maintenance', 'offHire']
        : ['allocate', 'return', 'maintenance'];
    case 'maintenance':
      return ['allocate', 'return', end];
    default:
      return [];
  }
}

export interface MoveInput {
  kind: EquipmentMoveKind;
  /** Allocate: the project it goes to. */
  projectId?: string;
  date: string;
  note?: string;
}

const statusAfter: Record<Exclude<EquipmentMoveKind, 'allocate'>, EquipmentStatus> = {
  return: 'available',
  maintenance: 'maintenance',
  offHire: 'offHired',
  retire: 'retired'
};

/**
 * Where a move leaves the plant: its status and project. The movement history stays in order (no move dated before
 * the last one, none in the future), and retiring needs the reason. Throws the rule it breaks.
 */
export function planMove(
  e: Pick<Equipment, 'status' | 'ownership' | 'projectId' | 'movements'>,
  input: MoveInput,
  today: string
): { status: EquipmentStatus; projectId?: string } {
  if (!isDay(input.date)) throw new Error('siteOps.err.date');
  if (input.date > today) throw new Error('siteOps.err.futureDate');
  const last = e.movements[0];
  if (last && input.date < last.date) throw new Error('siteOps.equipment.err.beforeLastMove');
  if (!movesFor(e).includes(input.kind)) throw new Error('siteOps.equipment.err.move');
  if (input.kind === 'retire' && (input.note?.trim().length ?? 0) < 3) throw new Error('siteOps.err.reason');
  if (input.kind !== 'allocate') return { status: statusAfter[input.kind] };
  if (!input.projectId) throw new Error('siteOps.err.project');
  if (e.status === 'onSite' && e.projectId === input.projectId) throw new Error('siteOps.equipment.err.sameProject');
  return { status: 'onSite', projectId: input.projectId };
}

/* ---------- usage logs ---------- */

export interface LogInput {
  equipmentId: string;
  projectId: string;
  date: string;
  hoursWorked: number;
  idleHours: number;
  fuelLitres: number;
  operatorId?: string;
  note?: string;
}

/**
 * Why a usage log is refused, as a translation key; undefined when it may be recorded. A log is for plant that is on
 * that project now, dated from the day it arrived there up to today, one per piece of plant and day, and the hours
 * of the day add up to 24 at most.
 */
export function logProblem(
  e: Pick<Equipment, 'id' | 'status' | 'projectId' | 'movements'>,
  input: LogInput,
  logs: readonly Pick<EquipmentLog, 'equipmentId' | 'date'>[],
  today: string
): string | undefined {
  if (e.status !== 'onSite' || e.projectId !== input.projectId) return 'siteOps.equipment.err.notOnProject';
  if (!isDay(input.date)) return 'siteOps.err.date';
  if (input.date > today) return 'siteOps.err.futureDate';
  // On site now, so the newest movement is its arrival on this project.
  if (e.movements[0] && input.date < e.movements[0].date) return 'siteOps.equipment.err.beforeArrival';
  const { hoursWorked, idleHours, fuelLitres } = input;
  if (!(hoursWorked >= 0 && idleHours >= 0 && hoursWorked + idleHours > 0 && hoursWorked + idleHours <= 24))
    return 'siteOps.equipment.err.hours';
  if (!(fuelLitres >= 0 && fuelLitres <= 5000)) return 'siteOps.equipment.err.fuel';
  if (logs.some((l) => l.equipmentId === e.id && l.date === input.date)) return 'siteOps.equipment.err.duplicateLog';
  return undefined;
}

/* ---------- alerts ---------- */

export type EquipmentAlertKind = 'service' | 'insurance' | 'registration';

export interface EquipmentAlert {
  kind: EquipmentAlertKind;
  date: string;
  /** Days left; 0 is today, negative once passed. */
  days: number;
}

/**
 * The service, insurance and registration dates due within the window (30 days by default) or already passed: the
 * badges of the register. Plant the company no longer holds raises none.
 */
export function equipmentAlerts(
  e: Pick<Equipment, 'status' | 'nextServiceDate' | 'insuranceExpiry' | 'registrationExpiry'>,
  today: string,
  windowDays = ALERT_WINDOW_DAYS
): EquipmentAlert[] {
  if (isGone(e.status)) return [];
  const dates: [EquipmentAlertKind, string | undefined][] = [
    ['service', e.nextServiceDate],
    ['insurance', e.insuranceExpiry],
    ['registration', e.registrationExpiry]
  ];
  return dates.flatMap(([kind, date]) => {
    if (!date || !isDay(date)) return [];
    const days = daysBetween(today, date);
    return days <= windowDays ? [{ kind, date, days }] : [];
  });
}

/* ---------- cost by project ---------- */

const ZERO = { logs: 0, hours: 0, idleHours: 0, fuelLitres: 0, days: 0, cost: 0 };

/** The totals with one more log added; sums are kept to two decimals so they never drift. */
function addLog<T extends Omit<EquipmentCostLine, 'equipmentId'>>(line: T, log: EquipmentLog): T {
  return {
    ...line,
    logs: line.logs + 1,
    hours: round2(line.hours + log.hoursWorked),
    idleHours: round2(line.idleHours + log.idleHours),
    fuelLitres: round2(line.fuelLitres + log.fuelLitres),
    days: round2(line.days + log.days),
    cost: round2(line.cost + log.cost)
  };
}

/**
 * The logged cost and hours per project, and per piece of plant within it, from the cost stored on each log (the
 * rate of its day). Optionally limited to the days from `from` to `to`. Projects with the highest cost come first.
 */
export function costByProject(
  logs: readonly EquipmentLog[],
  range: { from?: string; to?: string } = {}
): EquipmentCosts {
  const rows = new Map<string, EquipmentCostRow>();
  logs
    .filter((l) => (!range.from || l.date >= range.from) && (!range.to || l.date <= range.to))
    .forEach((log) => {
      const row: EquipmentCostRow = rows.get(log.projectId) ?? { ...ZERO, projectId: log.projectId, equipment: [] };
      const at = row.equipment.findIndex((x) => x.equipmentId === log.equipmentId);
      const line = addLog(at >= 0 ? row.equipment[at] : { ...ZERO, equipmentId: log.equipmentId }, log);
      const equipment = at >= 0 ? row.equipment.map((x, i) => (i === at ? line : x)) : [...row.equipment, line];
      rows.set(log.projectId, { ...addLog(row, log), equipment });
    });
  const list = [...rows.values()]
    .map((r) => ({ ...r, equipment: [...r.equipment].sort((a, b) => b.cost - a.cost) }))
    .sort((a, b) => b.cost - a.cost || a.projectId.localeCompare(b.projectId));
  return {
    rows: list,
    totalCost: round2(list.reduce((s, r) => s + r.cost, 0)),
    totalHours: round2(list.reduce((s, r) => s + r.hours, 0))
  };
}
