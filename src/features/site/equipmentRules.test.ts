import { describe, expect, it } from 'vitest';
import type { Equipment, EquipmentLog, EquipmentMovement } from '../../types/site';
import {
  chargedDays,
  costByProject,
  equipmentAlerts,
  logProblem,
  movesFor,
  planMove,
  projectOn,
  usageCost,
  type LogInput
} from './equipmentRules';

const TODAY = '2026-12-15';
const arrived: EquipmentMovement = {
  id: 'm1',
  kind: 'allocate',
  date: '2026-12-01',
  projectId: 'prj-1',
  by: 'emp-12',
  at: '2026-12-01T04:00:00.000Z'
};
const plant = (patch: Partial<Equipment> = {}): Equipment => ({
  id: 'eqp-1',
  code: 'EQP-001',
  name: { en: 'Excavator', ar: 'حفارة' },
  category: 'excavator',
  make: 'Caterpillar',
  model: '320',
  plateOrSerial: 'SN-1',
  ownership: 'owned',
  dailyRate: 1600,
  hourMeter: 100,
  status: 'onSite',
  projectId: 'prj-1',
  movements: [arrived],
  createdBy: 'emp-12',
  createdAt: '2026-11-30T05:00:00.000Z',
  ...patch
});
const log = (patch: Partial<LogInput> = {}): LogInput => ({
  equipmentId: 'eqp-1',
  projectId: 'prj-1',
  date: '2026-12-14',
  hoursWorked: 8,
  idleHours: 1,
  fuelLitres: 120,
  ...patch
});

describe('cost of a day of plant', () => {
  it('charges the hours worked ÷ 8, at least half a day once it worked, nothing for an idle day', () => {
    expect([8, 4, 12, 2, 0.5, 0, -1].map(chargedDays)).toEqual([1, 0.5, 1.5, 0.5, 0.5, 0, 0]);
    expect(chargedDays(7)).toBe(0.875);
    expect(usageCost(1600, 8)).toBe(1600);
    expect(usageCost(1600, 7)).toBe(1400);
    expect(usageCost(1600, 2)).toBe(800);
    expect(usageCost(950, 10)).toBe(1187.5);
    expect(usageCost(333.33, 6)).toBe(250);
    expect(usageCost(4500, 0)).toBe(0);
  });
});

describe('equipment movements', () => {
  it('reads from the history which project the plant was on during a day', () => {
    const history = plant({
      movements: [
        { ...arrived, id: 'm4', kind: 'allocate', date: '2026-12-10', projectId: 'prj-3', fromProjectId: 'prj-2' },
        { ...arrived, id: 'm3', kind: 'allocate', date: '2026-12-06', projectId: 'prj-2' },
        { ...arrived, id: 'm2', kind: 'maintenance', date: '2026-12-04', projectId: undefined },
        arrived
      ]
    });
    expect(
      ['2026-11-30', '2026-12-01', '2026-12-03', '2026-12-04', '2026-12-06', '2026-12-09', '2026-12-10', TODAY].map(
        (day) => projectOn(history, day)
      )
    ).toEqual([undefined, 'prj-1', 'prj-1', undefined, 'prj-2', 'prj-2', 'prj-3', 'prj-3']);
  });

  it('offers the moves of each status: off-hire for rented plant, retire for owned plant once back in the yard', () => {
    expect(movesFor({ status: 'available', ownership: 'owned' })).toEqual(['allocate', 'maintenance', 'retire']);
    expect(movesFor({ status: 'available', ownership: 'rented' })).toEqual(['allocate', 'maintenance', 'offHire']);
    expect(movesFor({ status: 'onSite', ownership: 'owned' })).toEqual(['allocate', 'return', 'maintenance']);
    expect(movesFor({ status: 'onSite', ownership: 'rented' })).toContain('offHire');
    expect(movesFor({ status: 'maintenance', ownership: 'owned' })).toEqual(['allocate', 'return', 'retire']);
    expect(movesFor({ status: 'offHired', ownership: 'rented' })).toEqual([]);
    expect(movesFor({ status: 'retired', ownership: 'owned' })).toEqual([]);
  });

  it('moves plant between the yard, projects and maintenance', () => {
    const inYard = plant({ status: 'available', projectId: undefined });
    expect(planMove(inYard, { kind: 'allocate', projectId: 'prj-2', date: TODAY }, TODAY)).toEqual({
      status: 'onSite',
      projectId: 'prj-2'
    });
    expect(planMove(plant(), { kind: 'allocate', projectId: 'prj-2', date: TODAY }, TODAY)).toEqual({
      status: 'onSite',
      projectId: 'prj-2'
    });
    expect(planMove(plant(), { kind: 'return', date: TODAY }, TODAY)).toEqual({ status: 'available' });
    expect(planMove(plant(), { kind: 'maintenance', date: TODAY }, TODAY)).toEqual({ status: 'maintenance' });
    expect(planMove(plant({ ownership: 'rented' }), { kind: 'offHire', date: TODAY }, TODAY)).toEqual({
      status: 'offHired'
    });
    expect(planMove(inYard, { kind: 'retire', date: TODAY, note: 'Beyond repair' }, TODAY)).toEqual({
      status: 'retired'
    });
  });

  it('refuses a move out of order, to the same project, without a project or a reason, or not open to the status', () => {
    const inYard = plant({ status: 'available', projectId: undefined });
    expect(() => planMove(plant(), { kind: 'return', date: '2026-12-16' }, TODAY)).toThrow('siteOps.err.futureDate');
    expect(() => planMove(plant(), { kind: 'return', date: '2026-12-32' }, TODAY)).toThrow('siteOps.err.date');
    expect(() => planMove(plant(), { kind: 'return', date: '2026-11-30' }, TODAY)).toThrow(
      'siteOps.equipment.err.beforeLastMove'
    );
    expect(() => planMove(plant(), { kind: 'return', date: '2026-12-01' }, TODAY)).not.toThrow();
    expect(() => planMove(plant(), { kind: 'allocate', projectId: 'prj-1', date: TODAY }, TODAY)).toThrow(
      'siteOps.equipment.err.sameProject'
    );
    expect(() => planMove(inYard, { kind: 'allocate', date: TODAY }, TODAY)).toThrow('siteOps.err.project');
    expect(() => planMove(inYard, { kind: 'retire', date: TODAY, note: ' ' }, TODAY)).toThrow('siteOps.err.reason');
    expect(() => planMove(inYard, { kind: 'return', date: TODAY }, TODAY)).toThrow('siteOps.equipment.err.move');
    expect(() => planMove(plant(), { kind: 'retire', date: TODAY, note: 'Old' }, TODAY)).toThrow(
      'siteOps.equipment.err.move'
    );
    expect(() => planMove(plant(), { kind: 'offHire', date: TODAY }, TODAY)).toThrow('siteOps.equipment.err.move');
  });
});

describe('usage logs', () => {
  it('accepts a day of plant on its project, from its arrival up to today', () => {
    expect(logProblem(plant(), log(), [], TODAY)).toBeUndefined();
    expect(logProblem(plant(), log({ date: '2026-12-01' }), [], TODAY)).toBeUndefined();
    expect(logProblem(plant(), log({ date: TODAY, hoursWorked: 0, idleHours: 8 }), [], TODAY)).toBeUndefined();
  });

  it('refuses plant that is not on that project, a day outside its stay, a second log for the day and bad hours', () => {
    const onOther = log({ projectId: 'prj-2' });
    expect(logProblem(plant(), onOther, [], TODAY)).toBe('siteOps.equipment.err.notOnProject');
    expect(logProblem(plant({ status: 'maintenance', projectId: undefined }), log(), [], TODAY)).toBe(
      'siteOps.equipment.err.notOnProject'
    );
    expect(logProblem(plant(), log({ date: '2026-12-16' }), [], TODAY)).toBe('siteOps.err.futureDate');
    expect(logProblem(plant(), log({ date: '14/12/2026' }), [], TODAY)).toBe('siteOps.err.date');
    expect(logProblem(plant(), log({ date: '2026-11-30' }), [], TODAY)).toBe('siteOps.equipment.err.beforeArrival');
    expect(logProblem(plant(), log(), [{ equipmentId: 'eqp-1', date: '2026-12-14' }], TODAY)).toBe(
      'siteOps.equipment.err.duplicateLog'
    );
    expect(logProblem(plant(), log(), [{ equipmentId: 'eqp-2', date: '2026-12-14' }], TODAY)).toBeUndefined();
    expect(logProblem(plant(), log({ hoursWorked: 20, idleHours: 5 }), [], TODAY)).toBe('siteOps.equipment.err.hours');
    expect(logProblem(plant(), log({ hoursWorked: 0, idleHours: 0 }), [], TODAY)).toBe('siteOps.equipment.err.hours');
    expect(logProblem(plant(), log({ hoursWorked: -1 }), [], TODAY)).toBe('siteOps.equipment.err.hours');
    expect(logProblem(plant(), log({ fuelLitres: -5 }), [], TODAY)).toBe('siteOps.equipment.err.fuel');
  });
});

describe('service and paper alerts', () => {
  it('flags dates due within 30 days and those already passed, not later ones', () => {
    const due = plant({
      nextServiceDate: '2026-12-27',
      insuranceExpiry: '2027-01-15',
      registrationExpiry: '2026-12-12'
    });
    expect(equipmentAlerts(due, TODAY)).toEqual([
      { kind: 'service', date: '2026-12-27', days: 12 },
      { kind: 'registration', date: '2026-12-12', days: -3 }
    ]);
    // The 30th day is in the window, the 31st only in a wider one.
    expect(equipmentAlerts({ ...due, insuranceExpiry: '2027-01-14' }, TODAY).map((a) => a.kind)).toContain('insurance');
    expect(equipmentAlerts(due, TODAY, 31).map((a) => a.kind)).toContain('insurance');
    expect(equipmentAlerts(plant({ nextServiceDate: TODAY }), TODAY)).toEqual([
      { kind: 'service', date: TODAY, days: 0 }
    ]);
  });

  it('raises nothing for plant handed back or retired, or without dates', () => {
    expect(equipmentAlerts(plant({ status: 'offHired', insuranceExpiry: '2026-12-01' }), TODAY)).toEqual([]);
    expect(equipmentAlerts(plant({ status: 'retired', nextServiceDate: '2026-12-01' }), TODAY)).toEqual([]);
    expect(equipmentAlerts(plant(), TODAY)).toEqual([]);
  });
});

describe('cost by project', () => {
  const entry = (equipmentId: string, projectId: string, date: string, hoursWorked: number, rate: number) =>
    ({
      id: `${equipmentId}-${date}`,
      code: '',
      equipmentId,
      projectId,
      date,
      hoursWorked,
      idleHours: 1,
      fuelLitres: 10,
      rate,
      days: chargedDays(hoursWorked),
      cost: usageCost(rate, hoursWorked),
      by: 'emp-19',
      at: ''
    }) satisfies EquipmentLog;
  const logs = [
    entry('eqp-1', 'prj-1', '2026-12-10', 8, 1600),
    entry('eqp-1', 'prj-1', '2026-12-11', 4, 1600),
    entry('eqp-2', 'prj-1', '2026-12-11', 10, 950),
    entry('eqp-3', 'prj-2', '2026-12-11', 6, 4500),
    entry('eqp-1', 'prj-2', '2026-12-14', 2, 1600)
  ];

  it('totals the logged cost, hours and days per project and per piece of plant, the dearest first', () => {
    const costs = costByProject(logs);
    expect(costs.rows.map((r) => [r.projectId, r.cost, r.hours, r.days, r.logs])).toEqual([
      ['prj-2', 4175, 8, 1.25, 2],
      ['prj-1', 3587.5, 22, 2.75, 3]
    ]);
    expect(costs.rows[1].equipment).toEqual([
      { equipmentId: 'eqp-1', logs: 2, hours: 12, idleHours: 2, fuelLitres: 20, days: 1.5, cost: 2400 },
      { equipmentId: 'eqp-2', logs: 1, hours: 10, idleHours: 1, fuelLitres: 10, days: 1.25, cost: 1187.5 }
    ]);
    expect(costs.totalCost).toBe(7762.5);
    expect(costs.totalHours).toBe(30);
    // The cost stored on each log stands: a later rate is not applied backwards.
    expect(costs.rows[0].equipment.map((x) => x.cost)).toEqual([3375, 800]);
  });

  it('keeps to the days asked for', () => {
    expect(costByProject(logs, { from: '2026-12-11', to: '2026-12-11' }).totalCost).toBe(800 + 1187.5 + 3375);
    expect(costByProject([], {})).toEqual({ rows: [], totalCost: 0, totalHours: 0 });
  });
});
