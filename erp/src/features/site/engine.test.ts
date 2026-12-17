import { describe, expect, it } from 'vitest';
import { systems } from '../../config/systems';
import {
  dailyReports,
  equipment,
  equipmentLogs,
  hseIncidents,
  inspections,
  ncrs,
  permits,
  toolboxTalks
} from '../../data/site';
import { projects } from '../../data/projects';
import { suppliers } from '../../data/suppliers';
import { mayCall } from '../../lib/accessPolicy';
import type { DailyReportContent, EquipmentDetails } from '../../types/site';
import { businessDay } from '../../utils/periods';
import { contentProblem, submitProblem } from './dailyReportRules';
import {
  addEquipmentLog,
  cancelInspection,
  closeIncident,
  closeNcr,
  closePermit,
  createDailyReport,
  createEquipment,
  createInspection,
  createNcr,
  decideInspection,
  decidePermit,
  equipmentCosts,
  listDailyReports,
  listEquipment,
  listEquipmentLogs,
  listSiteProjects,
  listToolboxTalks,
  moveEquipment,
  recordToolboxTalk,
  reportIncident,
  requestPermit,
  reviewDailyReport,
  submitDailyReport,
  updateDailyReport,
  updateEquipment,
  updateIncident,
  updateNcr
} from './engine';
import { activePermitCount, daysSinceLostTime, incidentProblem, permitState, permitWindowProblem } from './hseRules';
import { isNcrOverdue, passRates } from './inspectionRules';
import { projectOn } from './equipmentRules';
import { addDays } from './siteDates';

const [PM, TM, ENGINEER, FOREMAN, ACCOUNTANT] = ['emp-12', 'emp-11', 'emp-19', 'emp-24', 'emp-13'];
const today = businessDay(Date.now());
const open = projects.filter((p) => p.status !== 'completed');
const [siteA, siteB] = open;
const closed = projects.find((p) => p.status === 'completed');

const details = (patch: Partial<EquipmentDetails> = {}): EquipmentDetails => ({
  name: { en: 'Skid steer loader', ar: '' },
  category: 'loader',
  make: 'Bobcat',
  model: 'S650',
  plateOrSerial: `SN-TEST-${Math.random().toString(36).slice(2, 8)}`,
  ownership: 'owned',
  dailyRate: 640,
  hourMeter: 1200,
  ...patch
});

describe('equipment register', () => {
  it('registers plant in the yard or straight on an open project, with the next code', () => {
    const before = equipment.length;
    const yard = createEquipment(details(), PM);
    expect(yard).toMatchObject({ status: 'available', movements: [], createdBy: PM });
    expect(yard.code).toMatch(/^EQP-\d{3}$/);
    expect(yard.name.ar).toBe('Skid steer loader');
    const onSite = createEquipment({ ...details(), projectId: siteA.id }, TM);
    expect(onSite).toMatchObject({ status: 'onSite', projectId: siteA.id });
    expect(onSite.movements).toEqual([expect.objectContaining({ kind: 'allocate', date: today, projectId: siteA.id })]);
    expect(equipment.length).toBe(before + 2);
    const codes = equipment.map((e) => e.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('checks the details: hire company and a rate for rented plant, a unique plate or serial, the hour meter', () => {
    expect(() => createEquipment(details({ ownership: 'rented' }), PM)).toThrow('siteOps.equipment.err.supplier');
    expect(() =>
      createEquipment(details({ ownership: 'rented', supplierId: suppliers[0].id, dailyRate: 0 }), PM)
    ).toThrow('siteOps.equipment.err.rate');
    expect(() => createEquipment(details({ plateOrSerial: equipment[0].plateOrSerial.toLowerCase() }), PM)).toThrow(
      'siteOps.equipment.err.duplicatePlate'
    );
    expect(() => createEquipment(details({ name: { en: ' ', ar: '' } }), PM)).toThrow('siteOps.equipment.err.name');
    expect(() => createEquipment(details({ operatorId: 'emp-nobody' }), PM)).toThrow('siteOps.err.employee');
    expect(() => createEquipment(details({ nextServiceDate: '2026-02-30' }), PM)).toThrow('siteOps.err.date');
    if (closed)
      expect(() => createEquipment({ ...details(), projectId: closed.id }, PM)).toThrow('siteOps.err.projectClosed');

    const rented = createEquipment(details({ ownership: 'rented', supplierId: suppliers[0].id, dailyRate: 800 }), PM);
    expect(rented.supplierName).toEqual(suppliers[0].name);
    const edited = updateEquipment(rented.id, { ...rented, hourMeter: 1250, insuranceExpiry: addDays(today, 10) }, PM);
    expect(edited).toMatchObject({ hourMeter: 1250, insuranceExpiry: addDays(today, 10) });
    expect(() => updateEquipment(rented.id, { ...edited, hourMeter: 1000 }, PM)).toThrow(
      'siteOps.equipment.err.hourMeter'
    );
    expect(() => updateEquipment(rented.id, { ...edited, ownership: 'owned' }, PM)).toThrow(
      'siteOps.equipment.err.ownership'
    );
  });

  it('moves plant and keeps every move as its history; plant handed back is read-only', () => {
    const e = createEquipment(details({ ownership: 'rented', supplierId: suppliers[0].id, dailyRate: 300 }), PM);
    moveEquipment(e.id, { kind: 'allocate', projectId: siteA.id, date: today }, PM);
    const moved = moveEquipment(e.id, { kind: 'allocate', projectId: siteB.id, date: today, note: 'Transfer' }, TM);
    expect(moved).toMatchObject({ status: 'onSite', projectId: siteB.id });
    expect(moved.movements[0]).toMatchObject({
      kind: 'allocate',
      projectId: siteB.id,
      fromProjectId: siteA.id,
      by: TM
    });
    if (closed)
      expect(() => moveEquipment(e.id, { kind: 'allocate', projectId: closed.id, date: today }, PM)).toThrow(
        'siteOps.err.projectClosed'
      );
    const inShop = moveEquipment(e.id, { kind: 'maintenance', date: today, note: 'Hydraulic leak' }, PM);
    expect(inShop).toMatchObject({ status: 'maintenance', projectId: undefined });
    const gone = moveEquipment(e.id, { kind: 'offHire', date: today }, PM);
    expect(gone.status).toBe('offHired');
    expect(gone.movements.map((m) => m.kind)).toEqual(['offHire', 'maintenance', 'allocate', 'allocate']);
    expect(() => moveEquipment(e.id, { kind: 'allocate', projectId: siteA.id, date: today }, PM)).toThrow(
      'siteOps.equipment.err.gone'
    );
    expect(() => updateEquipment(e.id, details({ ownership: 'rented', supplierId: suppliers[0].id }), PM)).toThrow(
      'siteOps.equipment.err.gone'
    );
  });
});

describe('equipment usage logs', () => {
  it('costs a day of plant on its project from its rate, and adds the hours to the meter', () => {
    const e = createEquipment({ ...details({ dailyRate: 1600, hourMeter: 500 }), projectId: siteA.id }, PM);
    const log = addEquipmentLog(
      { equipmentId: e.id, projectId: siteA.id, date: today, hoursWorked: 6, idleHours: 1.5, fuelLitres: 90 },
      ENGINEER
    );
    expect(equipmentLogs.find((l) => l.id === log.id)).toMatchObject({
      rate: 1600,
      days: 0.75,
      cost: 1200,
      by: ENGINEER
    });
    // The site engineer who logged it sees the hours, not the money.
    expect(log).toMatchObject({ rate: 0, days: 0.75, cost: 0 });
    expect(log.code).toMatch(/^EQL-\d{3}$/);
    expect(equipment.find((x) => x.id === e.id)?.hourMeter).toBe(506);
    expect(() =>
      addEquipmentLog(
        { equipmentId: e.id, projectId: siteA.id, date: today, hoursWorked: 2, idleHours: 0, fuelLitres: 0 },
        FOREMAN
      )
    ).toThrow('siteOps.equipment.err.duplicateLog');
    expect(() =>
      addEquipmentLog(
        { equipmentId: e.id, projectId: siteB.id, date: today, hoursWorked: 2, idleHours: 0, fuelLitres: 0 },
        FOREMAN
      )
    ).toThrow('siteOps.equipment.err.notOnProject');
    expect(() =>
      addEquipmentLog(
        {
          equipmentId: e.id,
          projectId: siteA.id,
          date: addDays(today, -1),
          hoursWorked: 2,
          idleHours: 0,
          fuelLitres: 0
        },
        FOREMAN
      )
    ).toThrow('siteOps.equipment.err.beforeArrival');
  });

  it('shows rates and costs only to the roles that see cost', () => {
    expect(listEquipment(FOREMAN).every((e) => e.dailyRate === 0)).toBe(true);
    expect(listEquipment(PM).some((e) => e.dailyRate > 0)).toBe(true);
    expect(listEquipmentLogs(ENGINEER).every((l) => l.cost === 0 && l.rate === 0)).toBe(true);
    expect(listEquipmentLogs(ACCOUNTANT).some((l) => l.cost > 0)).toBe(true);
    expect(mayCall('technicalEngineer', 'site', 'equipmentCosts', true)).toBe(false);
    expect(mayCall('accountant', 'site', 'equipmentCosts', true)).toBe(true);
  });

  it('totals the logged cost per project', () => {
    const costs = equipmentCosts();
    const logged = equipmentLogs.reduce((s, l) => s + l.cost, 0);
    expect(costs.totalCost).toBeCloseTo(logged, 2);
    costs.rows.forEach((r) =>
      expect(r.cost).toBeCloseTo(
        r.equipment.reduce((s, x) => s + x.cost, 0),
        2
      )
    );
  });
});

describe('seeded plant', () => {
  it('is consistent with the rules: plant on site sits on its last allocation, logs fall in a stay, one a day', () => {
    equipment.forEach((e) => {
      const [last] = e.movements;
      if (e.status === 'onSite') expect(last).toMatchObject({ kind: 'allocate', projectId: e.projectId });
      else expect(e.projectId).toBeUndefined();
      const dates = e.movements.map((m) => m.date);
      expect([...dates].sort().reverse()).toEqual(dates);
    });
    const keys = equipmentLogs.map((l) => `${l.equipmentId}:${l.date}`);
    expect(new Set(keys).size).toBe(keys.length);
    equipmentLogs.forEach((l) => {
      const e = equipment.find((x) => x.id === l.equipmentId);
      const arrival = e?.movements.find(
        (m) => m.kind === 'allocate' && m.projectId === l.projectId && m.date <= l.date
      );
      expect(arrival, l.code).toBeDefined();
      expect(l.date <= today).toBe(true);
    });
    expect(equipment.filter((e) => e.status === 'onSite').length).toBeGreaterThanOrEqual(5);
    expect(equipmentLogs.length).toBeGreaterThan(30);
  });

  it('lists projects for the pickers without money', () => {
    const list = listSiteProjects();
    expect(list.length).toBe(projects.length);
    expect(Object.keys(list[0]).sort()).toEqual(['code', 'id', 'open', 'status', 'title']);
    if (closed) expect(list.find((p) => p.id === closed.id)?.open).toBe(false);
  });

  it('lets the plant managers keep the register and the site team log usage', () => {
    expect(mayCall('procurementManager', 'site', 'moveEquipment', false)).toBe(true);
    expect(mayCall('technicalEngineer', 'site', 'moveEquipment', false)).toBe(false);
    expect(mayCall('technician', 'site', 'addEquipmentLog', false)).toBe(true);
    expect(mayCall('procurementOfficer', 'site', 'addEquipmentLog', false)).toBe(false);
    expect(mayCall('procurementOfficer', 'site', 'listEquipment', true)).toBe(true);
    expect(mayCall('storekeeper', 'site', 'listEquipment', true)).toBe(false);
  });
});

/* ---------- daily site reports ---------- */

const reportContent = (patch: Partial<DailyReportContent> = {}): DailyReportContent => ({
  weather: 'sunny',
  temperature: 26,
  workingHours: 10,
  stoppageHours: 0,
  manpower: [{ trade: 'concrete', own: 9, subcontractor: 12, subcontractorName: 'Test Formwork' }],
  equipment: [],
  activities: [{ trade: 'concrete', location: 'Level 2', description: 'Column shuttering and rebar' }],
  photos: [],
  ...patch
});
/** The demo's reports, before the tests add theirs. */
const seeded = [...dailyReports];
/** Plant on an open project, and the days since it arrived that have no report yet, today first. */
const plantOnSite = equipment.find((e) => e.status === 'onSite' && open.some((p) => p.id === e.projectId))!;
const site = plantOnSite.projectId!;
const freeDays = () => {
  const days: string[] = [];
  for (let d = today; d >= plantOnSite.movements[0].date; d = addDays(d, -1))
    if (!dailyReports.some((r) => r.projectId === site && r.date === d)) days.push(d);
  return days;
};

describe('daily site reports', () => {
  it('starts one report per project and day, today or earlier, with plant that was on that project', () => {
    const [day] = freeDays();
    const before = dailyReports.length;
    const draft = createDailyReport(
      {
        projectId: site,
        date: day,
        ...reportContent({
          equipment: [
            { equipmentId: plantOnSite.id, hours: 6 },
            { name: 'Supplier concrete pump', hours: 4 }
          ],
          stoppageReason: 'kept only with a stoppage'
        })
      },
      ENGINEER
    );
    expect(draft).toMatchObject({ status: 'draft', authorId: ENGINEER, projectId: site, date: day });
    expect(draft.code).toMatch(/^DSR-\d{3}$/);
    expect(draft.stoppageReason).toBeUndefined();
    expect(draft.history).toEqual([expect.objectContaining({ status: 'draft', by: ENGINEER })]);
    expect(dailyReports.length).toBe(before + 1);
    expect(listDailyReports()[0].date >= day).toBe(true);

    const input = { projectId: site, date: day, ...reportContent() };
    expect(() => createDailyReport(input, FOREMAN)).toThrow('siteOps.daily.err.duplicate');
    expect(() => createDailyReport({ ...input, date: addDays(today, 1) }, FOREMAN)).toThrow('siteOps.err.futureDate');
    expect(() => createDailyReport({ ...input, date: '2026-02-30' }, FOREMAN)).toThrow('siteOps.err.date');
    if (closed)
      expect(() => createDailyReport({ ...input, projectId: closed.id }, FOREMAN)).toThrow('siteOps.err.projectClosed');
    const [other] = freeDays();
    const elsewhere = equipment.find((e) => projectOn(e, other) !== site)!;
    expect(() =>
      createDailyReport({ ...input, date: other, equipment: [{ equipmentId: elsewhere.id, hours: 3 }] }, FOREMAN)
    ).toThrow('siteOps.daily.err.equipmentNotOnProject');
    // Submitting at once needs the workers on site; a refused report is not kept.
    expect(() => createDailyReport({ ...input, date: other, manpower: [], submit: true }, FOREMAN)).toThrow(
      'siteOps.daily.err.noManpower'
    );
    expect(dailyReports.length).toBe(before + 1);
    const sent = createDailyReport({ ...input, date: other, submit: true }, FOREMAN);
    expect(sent).toMatchObject({ status: 'submitted', submittedAt: expect.any(String) });
    expect(sent.history.map((h) => h.status)).toEqual(['draft', 'submitted']);
  });

  it('is written and submitted by its author while it is a draft or returned, then reviewed by someone else', () => {
    const [day] = freeDays();
    const r = createDailyReport({ projectId: site, date: day, ...reportContent({ activities: [] }) }, ENGINEER);
    expect(() => updateDailyReport(r.id, reportContent(), FOREMAN)).toThrow('siteOps.daily.err.authorOnly');
    expect(() => submitDailyReport(r.id, ENGINEER)).toThrow('siteOps.daily.err.noActivity');
    expect(updateDailyReport(r.id, reportContent({ temperature: 31 }), ENGINEER).temperature).toBe(31);
    expect(submitDailyReport(r.id, ENGINEER).status).toBe('submitted');
    expect(() => updateDailyReport(r.id, reportContent(), ENGINEER)).toThrow('siteOps.daily.err.notEditable');

    expect(() => reviewDailyReport(r.id, { approve: false, reason: ' ' }, PM)).toThrow('siteOps.err.reason');
    const back = reviewDailyReport(r.id, { approve: false, reason: 'Add the blockwork gang' }, PM);
    expect(back).toMatchObject({ status: 'returned', returnReason: 'Add the blockwork gang', reviewedBy: PM });
    expect(back.history[back.history.length - 1]).toMatchObject({
      status: 'returned',
      by: PM,
      note: 'Add the blockwork gang'
    });
    const again = updateDailyReport(r.id, { ...reportContent({ temperature: 30 }), submit: true }, ENGINEER);
    expect(again).toMatchObject({ status: 'submitted', temperature: 30 });
    expect(again.returnReason).toBeUndefined();
    expect(reviewDailyReport(r.id, { approve: true }, TM)).toMatchObject({ status: 'approved', reviewedBy: TM });
    expect(() => reviewDailyReport(r.id, { approve: true }, PM)).toThrow('siteOps.daily.err.notSubmitted');
    expect(
      listDailyReports()
        .find((x) => x.id === r.id)
        ?.history.map((h) => h.status)
    ).toEqual(['draft', 'submitted', 'returned', 'submitted', 'approved']);

    // A project manager who writes a report cannot approve it.
    const [own] = freeDays();
    const mine = createDailyReport({ projectId: site, date: own, ...reportContent(), submit: true }, PM);
    expect(() => reviewDailyReport(mine.id, { approve: true }, PM)).toThrow('siteOps.daily.err.ownReport');
  });

  it('seeds a draft, a returned report, reports waiting for approval and approved ones, by the rules', () => {
    const keys = dailyReports.map((r) => `${r.projectId}:${r.date}`);
    expect(new Set(keys).size).toBe(keys.length);
    const statuses = new Set(seeded.map((r) => r.status));
    ['draft', 'submitted', 'approved', 'returned'].forEach((s) => expect(statuses.has(s as never)).toBe(true));
    const trades = systems.map((x) => x.id);
    seeded.forEach((r) => {
      expect(contentProblem(r, trades), r.code).toBeUndefined();
      if (r.status !== 'draft') expect(submitProblem(r), r.code).toBeUndefined();
      if (r.status === 'returned') expect(r.returnReason).toBeTruthy();
      expect(r.reviewedBy === undefined || r.reviewedBy !== r.authorId).toBe(true);
      expect(r.date <= today).toBe(true);
      r.equipment
        .filter((l) => l.equipmentId)
        .forEach((l) => {
          const e = equipment.find((x) => x.id === l.equipmentId)!;
          expect(projectOn(e, r.date), `${r.code} ${e.code}`).toBe(r.projectId);
        });
    });
  });

  it('lets the site team write reports and the managers approve them', () => {
    expect(mayCall('technician', 'site', 'createDailyReport', false)).toBe(true);
    expect(mayCall('technicalManager', 'site', 'createDailyReport', false)).toBe(false);
    expect(mayCall('technicalManager', 'site', 'reviewDailyReport', false)).toBe(true);
    expect(mayCall('technicalEngineer', 'site', 'reviewDailyReport', false)).toBe(false);
    expect(mayCall('ceo', 'site', 'listDailyReports', true)).toBe(true);
    expect(mayCall('hrManager', 'site', 'listDailyReports', true)).toBe(false);
    expect(mayCall('procurementOfficer', 'site', 'listDailyReports', true)).toBe(false);
  });
});

/* ---------- HSE ---------- */

const HSE = 'emp-15';
const HOUR = 3_600_000;
const seededIncidents = [...hseIncidents];
const seededTalks = [...toolboxTalks];
const seededPermits = [...permits];

describe('HSE', () => {
  const incidentInput = {
    projectId: siteA.id,
    occurredAt: new Date(Date.now() - HOUR).toISOString(),
    kind: 'firstAid' as const,
    severity: 'low' as const,
    location: 'Level 3 stairs',
    description: 'Twisted ankle on loose formwork offcuts',
    personsInjured: 1,
    lostDays: 0
  };

  it('reports an incident, records its investigation and closes it with the corrective action', () => {
    const r = reportIncident(incidentInput, FOREMAN);
    expect(r).toMatchObject({ status: 'open', reportedBy: FOREMAN, projectId: siteA.id });
    expect(r.code).toMatch(/^INC-\d{3}$/);
    expect(() => closeIncident(r.id, PM)).toThrow('siteOps.hse.err.correctiveAction');
    const investigated = updateIncident(
      r.id,
      { ...incidentInput, rootCause: 'Offcuts left on the stairs', correctiveAction: 'Stairs cleared at every break' },
      HSE
    );
    expect(investigated.status).toBe('investigating');
    const closedIncident = closeIncident(r.id, PM);
    expect(closedIncident).toMatchObject({ status: 'closed', closedBy: PM });
    expect(closedIncident.history.map((h) => h.status)).toEqual(['open', 'investigating', 'closed']);
    expect(() => updateIncident(r.id, incidentInput, HSE)).toThrow('siteOps.hse.err.closed');
    expect(() =>
      reportIncident({ ...incidentInput, occurredAt: new Date(Date.now() + HOUR).toISOString() }, FOREMAN)
    ).toThrow('siteOps.err.futureDate');
    expect(() => reportIncident({ ...incidentInput, kind: 'lostTime' }, FOREMAN)).toThrow('siteOps.hse.err.lostDays');
    if (closed)
      expect(() => reportIncident({ ...incidentInput, projectId: closed.id }, FOREMAN)).toThrow(
        'siteOps.err.projectClosed'
      );
  });

  it('records the toolbox talks given on site', () => {
    const input = {
      projectId: siteA.id,
      date: today,
      topic: 'Heat stress: water, rest and shade',
      conductedBy: FOREMAN,
      attendees: 25,
      durationMinutes: 15
    };
    const talk = recordToolboxTalk(input, FOREMAN);
    expect(talk).toMatchObject({ projectId: siteA.id, attendees: 25, createdBy: FOREMAN });
    expect(talk.code).toMatch(/^TBT-\d{3}$/);
    expect(listToolboxTalks()[0].date).toBe(today);
    expect(() => recordToolboxTalk({ ...input, attendees: 0 }, FOREMAN)).toThrow('siteOps.hse.err.attendees');
    expect(() => recordToolboxTalk({ ...input, durationMinutes: 2 }, FOREMAN)).toThrow('siteOps.hse.err.duration');
    expect(() => recordToolboxTalk({ ...input, topic: 'PP' }, FOREMAN)).toThrow('siteOps.hse.err.topic');
    expect(() => recordToolboxTalk({ ...input, conductedBy: 'emp-0' }, FOREMAN)).toThrow('siteOps.err.employee');
    expect(() => recordToolboxTalk({ ...input, date: addDays(today, 1) }, FOREMAN)).toThrow('siteOps.err.futureDate');
  });

  it('asks for a permit, approved by someone else, and closes it once the work is done', () => {
    const base = {
      projectId: siteA.id,
      type: 'hotWork' as const,
      description: 'Cutting of the old steel door frames',
      validFrom: new Date(Date.now() + HOUR).toISOString(),
      validTo: new Date(Date.now() + 10 * HOUR).toISOString()
    };
    const p = requestPermit(base, ENGINEER);
    expect(p).toMatchObject({ status: 'requested', requestedBy: ENGINEER });
    expect(p.code).toMatch(/^PTW-\d{3}$/);
    expect(() => decidePermit(p.id, { approve: true }, ENGINEER)).toThrow('siteOps.hse.err.ownPermit');
    expect(() => closePermit(p.id, {}, PM)).toThrow('siteOps.hse.err.notApproved');
    expect(decidePermit(p.id, { approve: true }, TM)).toMatchObject({ status: 'approved', decidedBy: TM });
    expect(closePermit(p.id, { note: 'Work done, area clear' }, PM)).toMatchObject({
      status: 'closed',
      closedBy: PM,
      closingNote: 'Work done, area clear'
    });
    const q = requestPermit({ ...base, type: 'confinedSpace' }, FOREMAN);
    expect(() => decidePermit(q.id, { approve: false }, PM)).toThrow('siteOps.err.reason');
    expect(decidePermit(q.id, { approve: false, reason: 'No gas test' }, PM)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'No gas test'
    });
    expect(() =>
      requestPermit({ ...base, validTo: new Date(Date.now() + 8 * 24 * HOUR).toISOString() }, ENGINEER)
    ).toThrow('siteOps.hse.err.windowLength');
    expect(() =>
      requestPermit(
        {
          ...base,
          validFrom: new Date(Date.now() - 9 * HOUR).toISOString(),
          validTo: new Date(Date.now() - HOUR).toISOString()
        },
        ENGINEER
      )
    ).toThrow('siteOps.hse.err.windowPast');
  });

  it('seeds incidents, toolbox talks and permits by the rules', () => {
    const kinds = new Set(seededIncidents.map((i) => i.kind));
    ['nearMiss', 'firstAid', 'lostTime'].forEach((k) => expect(kinds.has(k as never), k).toBe(true));
    const statuses = new Set(seededIncidents.map((i) => i.status));
    ['open', 'closed'].forEach((st) => expect(statuses.has(st as never), st).toBe(true));
    seededIncidents.forEach((i) => {
      expect(incidentProblem(i, Date.now()), i.code).toBeUndefined();
      if (i.status === 'closed') expect(i.correctiveAction, i.code).toBeTruthy();
    });
    expect(daysSinceLostTime(seededIncidents, today)).toBeGreaterThanOrEqual(30);
    expect(seededTalks.length).toBeGreaterThanOrEqual(6);
    seededTalks.forEach((talk) => expect(talk.date <= today, talk.code).toBe(true));
    seededPermits.forEach((p) => {
      expect(permitWindowProblem(p.validFrom, p.validTo, 0), p.code).toBeUndefined();
      expect(p.decidedBy === undefined || p.decidedBy !== p.requestedBy).toBe(true);
    });
    const states = new Set(seededPermits.map((p) => permitState(p, Date.now())));
    ['active', 'expired', 'requested', 'closed'].forEach((st) => expect(states.has(st as never), st).toBe(true));
    expect(activePermitCount(seededPermits, Date.now())).toBeGreaterThanOrEqual(1);
  });

  it('lets the site team and HSE report, and the managers close incidents and decide permits', () => {
    expect(mayCall('hrManager', 'site', 'reportIncident', false)).toBe(true);
    expect(mayCall('hrManager', 'site', 'closeIncident', false)).toBe(false);
    expect(mayCall('projectManager', 'site', 'closeIncident', false)).toBe(true);
    expect(mayCall('technicalManager', 'site', 'decidePermit', false)).toBe(true);
    expect(mayCall('technician', 'site', 'decidePermit', false)).toBe(false);
    expect(mayCall('technician', 'site', 'requestPermit', false)).toBe(true);
    expect(mayCall('hrManager', 'site', 'listPermits', true)).toBe(true);
    expect(mayCall('accountant', 'site', 'listIncidents', true)).toBe(false);
  });
});

/* ---------- inspection requests and NCRs ---------- */

const seededInspections = [...inspections];
const seededNcrs = [...ncrs];

describe('inspection requests and NCRs', () => {
  const irInput = {
    projectId: siteA.id,
    kind: 'work' as const,
    trade: 'concrete' as const,
    location: 'Level 2 slab',
    description: 'Reinforcement of the level 2 slab before the pour',
    requestedFor: addDays(today, 1)
  };

  it('asks for an inspection, records the decision and re-inspects a rejection once', () => {
    const ir = createInspection(irInput, ENGINEER);
    expect(ir).toMatchObject({ status: 'pending', requestedBy: ENGINEER });
    expect(ir.code).toMatch(/^IR-\d{3}$/);
    expect(() => decideInspection(ir.id, { status: 'rejected' }, ENGINEER)).toThrow('siteOps.inspections.err.comments');
    const rejected = decideInspection(ir.id, { status: 'rejected', comments: 'Cover to the bottom bars short' }, PM);
    expect(rejected).toMatchObject({ status: 'rejected', decidedBy: PM });
    expect(() => decideInspection(ir.id, { status: 'approved' }, PM)).toThrow('siteOps.inspections.err.notPending');
    const again = createInspection({ ...irInput, reinspectionOf: ir.id }, ENGINEER);
    expect(again.reinspectionOf).toBe(ir.id);
    expect(() => createInspection({ ...irInput, reinspectionOf: ir.id }, ENGINEER)).toThrow(
      'siteOps.inspections.err.alreadyReinspected'
    );
    expect(() => createInspection({ ...irInput, projectId: siteB.id, reinspectionOf: ir.id }, ENGINEER)).toThrow(
      'siteOps.inspections.err.otherProject'
    );
    expect(() => cancelInspection(again.id, {}, ENGINEER)).toThrow('siteOps.err.reason');
    expect(cancelInspection(again.id, { reason: 'Pour postponed' }, ENGINEER)).toMatchObject({
      status: 'cancelled',
      comments: 'Pour postponed'
    });
    // A cancelled re-inspection may be asked for again.
    expect(createInspection({ ...irInput, reinspectionOf: ir.id }, ENGINEER).status).toBe('pending');
  });

  it('raises an NCR, records the corrective action and closes it', () => {
    const input = {
      projectId: siteA.id,
      raisedBy: 'consultant' as const,
      trade: 'concrete' as const,
      location: 'Level 1 columns',
      description: 'Honeycombing at the base of three columns',
      severity: 'high' as const,
      dueDate: addDays(today, 7)
    };
    const n = createNcr(input, ENGINEER);
    expect(n).toMatchObject({ status: 'open', createdBy: ENGINEER });
    expect(n.code).toMatch(/^NCR-\d{3}$/);
    expect(() => closeNcr(n.id, PM)).toThrow('siteOps.inspections.err.correctiveAction');
    const proposed = updateNcr(
      n.id,
      { ...input, correctiveAction: 'Break out and repair with non-shrink grout' },
      ENGINEER
    );
    expect(proposed.status).toBe('actionProposed');
    expect(closeNcr(n.id, TM)).toMatchObject({ status: 'closed', closedBy: TM });
    expect(() => updateNcr(n.id, input, ENGINEER)).toThrow('siteOps.inspections.err.ncrClosed');
    expect(() => createNcr({ ...input, dueDate: addDays(today, -1) }, ENGINEER)).toThrow(
      'siteOps.inspections.err.dueDate'
    );
    const elsewhere = seededInspections.find((r) => r.projectId !== siteA.id);
    if (elsewhere)
      expect(() => createNcr({ ...input, inspectionId: elsewhere.id }, ENGINEER)).toThrow(
        'siteOps.inspections.err.linkedInspection'
      );
  });

  it('seeds mixed requests with a re-inspection, and NCRs with one overdue', () => {
    const statuses = new Set(seededInspections.map((r) => r.status));
    ['pending', 'approved', 'approvedWithComments', 'rejected'].forEach((st) =>
      expect(statuses.has(st as never)).toBe(true)
    );
    const reinspection = seededInspections.find((r) => r.reinspectionOf);
    const original = seededInspections.find((r) => r.id === reinspection?.reinspectionOf);
    expect(original).toMatchObject({ status: 'rejected', projectId: reinspection?.projectId });
    seededInspections
      .filter((r) => r.status === 'rejected' || r.status === 'approvedWithComments')
      .forEach((r) => expect(r.comments, r.code).toBeTruthy());
    expect(passRates(seededInspections).length).toBeGreaterThan(0);
    expect(seededNcrs.filter((n) => isNcrOverdue(n, today)).length).toBe(1);
    seededNcrs.forEach((n) => {
      if (n.status !== 'open') expect(n.correctiveAction, n.code).toBeTruthy();
      if (n.inspectionId) expect(seededInspections.find((r) => r.id === n.inspectionId)?.projectId).toBe(n.projectId);
    });
  });

  it('lets the site engineer and the managers keep inspections and NCRs; the foreman reads them', () => {
    expect(mayCall('technicalEngineer', 'site', 'createInspection', false)).toBe(true);
    expect(mayCall('technician', 'site', 'createInspection', false)).toBe(false);
    expect(mayCall('technician', 'site', 'listInspections', true)).toBe(true);
    expect(mayCall('technicalManager', 'site', 'closeNcr', false)).toBe(true);
    expect(mayCall('hrManager', 'site', 'listNcrs', true)).toBe(false);
    expect(mayCall('gm', 'site', 'decideInspection', false)).toBe(true);
  });
});
