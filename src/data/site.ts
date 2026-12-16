import type { L, SystemId } from '../types/domain';
import type {
  DailyReport,
  DailyReportContent,
  DailyReportEvent,
  DailyReportStatus,
  Equipment,
  EquipmentCategory,
  EquipmentLog,
  EquipmentMoveKind,
  EquipmentOwnership,
  EquipmentStatus,
  HseIncident,
  IncidentDetails,
  IncidentStatus,
  InspectionKind,
  InspectionRequest,
  InspectionStatus,
  Ncr,
  NcrDetails,
  NcrStatus,
  PermitStatus,
  PermitToWork,
  PermitType,
  ReportEquipmentLine,
  ToolboxTalk
} from '../types/site';
import { chargedDays, projectOn, usageCost } from '../features/site/equipmentRules';
import { dubaiInstant } from '../features/site/siteDates';
import { businessDay } from '../utils/periods';
import { projects } from './projects';
import { between } from './seed';
import { nextCode } from './settings';

/**
 * Demo records of Site Operations (src/features/site). Dates are counted back from today in Dubai, so the demo always
 * shows a recent fortnight of plant logs and reports. Projects, suppliers and employees are referred to by id.
 */

const DAY_MS = 86_400_000;
/** The business day `n` days before today (after it when negative). */
const ago = (n: number) => businessDay(Date.now() - n * DAY_MS);
/** The sites rest on Sundays. */
const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
const PM = 'emp-12';
const TM = 'emp-11';
const PROCUREMENT_MANAGER = 'emp-46';
const SITE_ENGINEER = 'emp-19';
const SITE_FOREMAN = 'emp-24';

/** Live jobs: plant, reports and inspections belong on sites where work is going on. */
const live = projects.filter((p) => ['execution', 'testing', 'handover'].includes(p.status));
/** The demo's five sites: these projects while they are live, otherwise the next live ones. */
const SITES = ['prj-1', 'prj-8', 'prj-9', 'prj-100', 'prj-101'].map((id, i) =>
  live.some((p) => p.id === id) ? id : (live[i % Math.max(live.length, 1)]?.id ?? id)
);

/* ---------- equipment and plant ---------- */

interface EquipmentSeed {
  name: L;
  category: EquipmentCategory;
  make: string;
  model: string;
  plateOrSerial: string;
  ownership: EquipmentOwnership;
  supplierId?: string;
  dailyRate: number;
  operatorId?: string;
  hourMeter: number;
  /** Days from today to the next service, the insurance and the registration expiry. */
  service?: number;
  insurance?: number;
  registration?: number;
  /** Litres of fuel per hour worked. */
  fuelPerHour: number;
  /** Oldest first: what happened, how many days ago, the site (index into SITES) and a note. */
  moves: [EquipmentMoveKind, number, number?, string?][];
}

const seeds: EquipmentSeed[] = [
  {
    name: { en: 'Backhoe loader JCB 3CX', ar: 'لودر حفار (باكهو) JCB 3CX' },
    category: 'loader',
    make: 'JCB',
    model: '3CX Eco',
    plateOrSerial: 'DXB 3 41275',
    ownership: 'owned',
    dailyRate: 950,
    operatorId: 'emp-25',
    hourMeter: 4820,
    service: 47,
    insurance: 160,
    registration: 160,
    fuelPerHour: 7,
    moves: [['allocate', 40, 0]]
  },
  {
    name: { en: 'Excavator 20 t CAT 320', ar: 'حفارة 20 طن كاتربيلر 320' },
    category: 'excavator',
    make: 'Caterpillar',
    model: '320 GC',
    plateOrSerial: 'SN CAT0320GKZE01842',
    ownership: 'owned',
    dailyRate: 1600,
    operatorId: 'emp-26',
    hourMeter: 7315,
    service: 12,
    insurance: 210,
    fuelPerHour: 15,
    moves: [
      ['allocate', 95, 3, 'Bulk excavation'],
      ['return', 42],
      ['allocate', 30, 1, 'Basement excavation and backfilling']
    ]
  },
  {
    name: { en: 'Mobile crane 70 t Liebherr LTM 1070', ar: 'رافعة متحركة 70 طن ليبهير LTM 1070' },
    category: 'crane',
    make: 'Liebherr',
    model: 'LTM 1070-4.2',
    plateOrSerial: 'DXB 5 90318',
    ownership: 'rented',
    supplierId: 'sup-17',
    dailyRate: 4500,
    hourMeter: 11840,
    insurance: 95,
    registration: 95,
    fuelPerHour: 12,
    moves: [['allocate', 18, 2, 'Lifting of precast stair flights and roof steel']]
  },
  {
    name: { en: 'Concrete mixer truck 9 m³', ar: 'شاحنة خلاطة خرسانة 9 م³' },
    category: 'concreteMixer',
    make: 'Mercedes-Benz',
    model: 'Actros 3336 / Liebherr HTM 904',
    plateOrSerial: 'DXB 2 67113',
    ownership: 'owned',
    dailyRate: 1100,
    hourMeter: 9632,
    service: 64,
    insurance: 120,
    registration: -3,
    fuelPerHour: 9,
    moves: [
      ['allocate', 70, 0, 'Raft pour'],
      ['return', 21]
    ]
  },
  {
    name: { en: 'Generator 100 kVA', ar: 'مولد كهرباء 100 ك.ف.أ' },
    category: 'generator',
    make: 'Cummins',
    model: 'C110 D5',
    plateOrSerial: 'SN K160812345',
    ownership: 'rented',
    supplierId: 'sup-18',
    dailyRate: 350,
    hourMeter: 6210,
    service: 26,
    fuelPerHour: 14,
    moves: [['allocate', 35, 0, 'Temporary power until DEWA connection']]
  },
  {
    name: { en: 'Scaffolding set (600 m²)', ar: 'طقم سقالات (600 م²)' },
    category: 'scaffolding',
    make: 'Layher',
    model: 'Allround',
    plateOrSerial: 'SET-LAY-0600-07',
    ownership: 'rented',
    supplierId: 'sup-18',
    dailyRate: 420,
    hourMeter: 0,
    fuelPerHour: 0,
    moves: [['allocate', 26, 3, 'Facade plaster and paint']]
  },
  {
    name: { en: 'Dewatering pump 6"', ar: 'مضخة نزح مياه 6 بوصة' },
    category: 'waterPump',
    make: 'Godwin',
    model: 'CD150M',
    plateOrSerial: 'SN GD150-77821',
    ownership: 'owned',
    dailyRate: 280,
    hourMeter: 3388,
    service: 3,
    fuelPerHour: 4,
    moves: [
      ['allocate', 60, 4, 'Excavation below the water table'],
      ['maintenance', 6, undefined, 'Impeller worn; seal leaking']
    ]
  },
  {
    name: { en: 'Tipper truck 20 m³', ar: 'قلاب 20 م³' },
    category: 'truck',
    make: 'Volvo',
    model: 'FMX 440 6x4',
    plateOrSerial: 'DXB 4 55290',
    ownership: 'owned',
    dailyRate: 900,
    operatorId: 'emp-27',
    hourMeter: 15902,
    service: 40,
    insurance: 20,
    registration: 20,
    fuelPerHour: 11,
    moves: [['allocate', 28, 1, 'Cart away of excavated material']]
  },
  {
    name: { en: 'Air compressor 185 cfm', ar: 'ضاغط هواء 185 قدم³/دقيقة' },
    category: 'compressor',
    make: 'Atlas Copco',
    model: 'XAS 88',
    plateOrSerial: 'SN ACX-88-30419',
    ownership: 'rented',
    supplierId: 'sup-17',
    dailyRate: 260,
    hourMeter: 2210,
    fuelPerHour: 5,
    moves: [
      ['allocate', 45, 2, 'Breaking of the old slab'],
      ['offHire', 10, undefined, 'Breaking finished']
    ]
  }
];

const statusAfter: Record<EquipmentMoveKind, EquipmentStatus> = {
  allocate: 'onSite',
  return: 'available',
  maintenance: 'maintenance',
  offHire: 'offHired',
  retire: 'retired'
};

let movementNo = 0;
export const equipment: Equipment[] = seeds.map((s, i) => {
  const id = `eqp-${i + 1}`;
  const by = i % 3 === 2 ? PROCUREMENT_MANAGER : i % 2 ? TM : PM;
  let projectId: string | undefined;
  const movements = s.moves.map(([kind, days, site, note]) => {
    const date = ago(days);
    const fromProjectId = projectId;
    projectId = kind === 'allocate' && site !== undefined ? SITES[site] : undefined;
    return {
      id: `eqm-${++movementNo}`,
      kind,
      date,
      ...(kind === 'allocate' ? { projectId } : {}),
      ...(fromProjectId ? { fromProjectId } : {}),
      ...(note ? { note } : {}),
      by,
      at: dubaiInstant(date, '07:30')
    };
  });
  const last = s.moves[s.moves.length - 1][0];
  const firstDay = ago(s.moves[0][1] + 2);
  return {
    id,
    code: nextCode('equipment'),
    name: s.name,
    category: s.category,
    make: s.make,
    model: s.model,
    plateOrSerial: s.plateOrSerial,
    ownership: s.ownership,
    ...(s.supplierId ? { supplierId: s.supplierId } : {}),
    dailyRate: s.dailyRate,
    ...(s.operatorId ? { operatorId: s.operatorId } : {}),
    ...(s.service !== undefined ? { nextServiceDate: ago(-s.service) } : {}),
    ...(s.insurance !== undefined ? { insuranceExpiry: ago(-s.insurance) } : {}),
    ...(s.registration !== undefined ? { registrationExpiry: ago(-s.registration) } : {}),
    hourMeter: s.hourMeter,
    status: statusAfter[last],
    ...(projectId ? { projectId } : {}),
    movements: movements.reverse(),
    createdBy: by,
    createdAt: dubaiInstant(firstDay, '09:00')
  };
});

/**
 * Daily usage of the plant on site over the last two weeks (Sundays off), from the day each piece arrived; the
 * compressor's logs stop when it was off-hired. Scaffolding stands all day, so it is logged as a full day.
 */
function seedLogs(): EquipmentLog[] {
  const rows: Omit<EquipmentLog, 'code'>[] = [];
  seeds.forEach((s, i) => {
    const e = equipment[i];
    const stays = [...e.movements]
      .reverse()
      .flatMap((m, k, list) =>
        m.kind === 'allocate' && m.projectId ? [{ projectId: m.projectId, from: m.date, to: list[k + 1]?.date }] : []
      );
    for (let back = 14; back >= 1; back--) {
      const date = ago(back);
      const stay = stays.find((x) => x.from <= date && (!x.to || date < x.to));
      if (!stay || isSunday(date)) continue;
      const seed = i * 31 + back;
      const standing = s.category === 'scaffolding';
      const hoursWorked = standing ? 8 : between(seed, 4, 10);
      const idleHours = standing ? 0 : between(seed + 7, 0, 2);
      rows.push({
        id: `eql-${rows.length + 1}`,
        equipmentId: e.id,
        projectId: stay.projectId,
        date,
        hoursWorked,
        idleHours,
        fuelLitres: Math.round(hoursWorked * s.fuelPerHour + idleHours * s.fuelPerHour * 0.3),
        ...(e.operatorId ? { operatorId: e.operatorId } : {}),
        rate: e.dailyRate,
        days: chargedDays(hoursWorked),
        cost: usageCost(e.dailyRate, hoursWorked),
        by: SITE_ENGINEER,
        at: dubaiInstant(date, '17:30')
      });
    }
  });
  // Codes follow the days, as they would have been entered.
  return rows
    .sort((a, b) => a.date.localeCompare(b.date) || a.equipmentId.localeCompare(b.equipmentId))
    .map((r) => ({ ...r, code: nextCode('equipmentLog') }));
}

/** Newest first. */
export const equipmentLogs: EquipmentLog[] = seedLogs().reverse();

/* ---------- daily site reports ---------- */

const loadedAt = new Date().toISOString();
/** Seed times later today have not happened yet: they are moved back to the moment the demo loaded. */
const notAfterNow = (iso: string) => (iso < loadedAt ? iso : loadedAt);
/** The working days before today, the most recent first. */
const workdays = Array.from({ length: 14 }, (_, k) => ago(k + 1)).filter((day) => !isSunday(day));
/** Hours a piece of plant worked on a day, from its usage log; a full day when nothing is logged yet. */
const loggedHours = (equipmentId: string, date: string) =>
  equipmentLogs.find((l) => l.equipmentId === equipmentId && l.date === date)?.hoursWorked ?? 8;

interface ReportSeed {
  /** Index into SITES. */
  site: number;
  /** The working day: 0 is the last one before today; today when undefined. */
  day?: number;
  status: DailyReportStatus;
  author: string;
  reviewer?: string;
  returnReason?: string;
  content: Omit<DailyReportContent, 'equipment' | 'photos'>;
  /** Register plant on that site (its hours come from that day's usage log) and plant described in words. */
  plant: (string | [string, number])[];
}

const reportSeeds: ReportSeed[] = [
  {
    site: 0,
    day: 2,
    status: 'approved',
    author: SITE_FOREMAN,
    content: {
      weather: 'sunny',
      temperature: 27,
      workingHours: 10,
      stoppageHours: 0,
      manpower: [
        { trade: 'concrete', own: 14, subcontractor: 0 },
        { trade: 'masonry', own: 2, subcontractor: 18, subcontractorName: 'Al Waha Blockwork' },
        { trade: 'electrical', own: 0, subcontractor: 4, subcontractorName: 'Bright Line Electromechanical' }
      ],
      activities: [
        {
          trade: 'concrete',
          location: 'First-floor slab',
          description: 'Reinforcement and shuttering of the first-floor slab completed, ready for the pour inspection'
        },
        {
          trade: 'masonry',
          location: 'Ground floor – internal walls',
          description: '200 mm blockwork to internal partitions, about 85 m²'
        },
        {
          trade: 'electrical',
          location: 'First-floor slab',
          description: 'Conduits and boxes laid in the slab before the pour'
        }
      ],
      materialsReceived: 'Reinforcement steel 12 t (T12–T20) with mill certificates; 4,000 solid blocks 200 mm',
      visitors: "Consultant's inspector: rebar inspection of the first-floor slab, approved with comments",
      hseNotes: 'Toolbox talk on working at height; no incidents'
    },
    plant: ['eqp-1', 'eqp-5']
  },
  {
    site: 0,
    day: 1,
    status: 'approved',
    author: SITE_FOREMAN,
    content: {
      weather: 'fog',
      temperature: 24,
      workingHours: 10,
      stoppageHours: 1.5,
      stoppageReason: 'Dense morning fog: the pump and the mixers waited at the gate until visibility cleared',
      manpower: [
        { trade: 'concrete', own: 18, subcontractor: 0 },
        { trade: 'masonry', own: 2, subcontractor: 18, subcontractorName: 'Al Waha Blockwork' }
      ],
      activities: [
        {
          trade: 'concrete',
          location: 'First-floor slab',
          description: 'Poured the first-floor slab and beams, 92 m³ C40 by pump; curing started'
        },
        { trade: 'masonry', location: 'Ground floor – internal walls', description: 'Blockwork continued, about 70 m²' }
      ],
      materialsReceived: 'Ready-mix concrete C40: 92 m³ in 11 trucks; 6 sets of cubes taken',
      visitors: "The consultant's resident engineer attended the pour",
      hseNotes: 'Pour area barricaded; a banksman guided the pump boom'
    },
    plant: ['eqp-1', 'eqp-5', ['Concrete pump 42 m (ready-mix supplier)', 6]]
  },
  {
    site: 0,
    day: 0,
    status: 'submitted',
    author: SITE_FOREMAN,
    content: {
      weather: 'sunny',
      temperature: 26,
      workingHours: 10,
      stoppageHours: 0,
      manpower: [
        { trade: 'concrete', own: 8, subcontractor: 0 },
        { trade: 'masonry', own: 2, subcontractor: 20, subcontractorName: 'Al Waha Blockwork' },
        { trade: 'plumbing', own: 0, subcontractor: 5, subcontractorName: 'Blue Gulf Plumbing' }
      ],
      activities: [
        {
          trade: 'concrete',
          location: 'First-floor slab',
          description: 'Curing of the slab; column shutters stripped'
        },
        {
          trade: 'masonry',
          location: 'Ground floor – external walls',
          description: 'Blockwork to the external walls, about 90 m²'
        },
        {
          trade: 'plumbing',
          location: 'Ground floor – toilets',
          description: 'Drainage sleeves and first-fix pipework'
        }
      ],
      issues: "Waiting for the consultant's approval of the revised plumbing shop drawing (toilet block)",
      hseNotes: 'Housekeeping round; two blocked access routes cleared'
    },
    plant: ['eqp-1', 'eqp-5']
  },
  {
    site: 1,
    day: 1,
    status: 'returned',
    author: SITE_ENGINEER,
    returnReason: "The cart-away gang and the tipper's hours are missing: add them and submit again.",
    content: {
      weather: 'dusty',
      temperature: 25,
      workingHours: 10,
      stoppageHours: 2,
      stoppageReason: 'Strong wind and dust from 13:00: excavation stopped for safety',
      manpower: [{ trade: 'earthworks', own: 6, subcontractor: 0 }],
      activities: [
        {
          trade: 'earthworks',
          location: 'Basement – zone B',
          description: 'Excavation towards formation level, about 380 m³'
        }
      ],
      issues: 'Seepage at the north-east corner of the excavation; dewatering to be arranged'
    },
    plant: ['eqp-2']
  },
  {
    site: 1,
    status: 'draft',
    author: SITE_ENGINEER,
    content: {
      weather: 'sunny',
      temperature: 26,
      workingHours: 10,
      stoppageHours: 0,
      manpower: [{ trade: 'earthworks', own: 6, subcontractor: 8, subcontractorName: 'Desert Rock Excavation' }],
      activities: [
        {
          trade: 'earthworks',
          location: 'Basement – zone B',
          description: 'Trimming and compaction of the formation; plate load test booked'
        }
      ]
    },
    plant: ['eqp-2', 'eqp-8']
  },
  {
    site: 2,
    day: 0,
    status: 'submitted',
    author: SITE_ENGINEER,
    content: {
      weather: 'sunny',
      temperature: 27,
      workingHours: 9,
      stoppageHours: 0,
      manpower: [
        { trade: 'concrete', own: 10, subcontractor: 0 },
        { trade: 'waterproofing', own: 0, subcontractor: 6, subcontractorName: 'Shield Waterproofing' }
      ],
      activities: [
        { trade: 'concrete', location: 'Stair cores 1 and 2', description: 'Lifted and set 6 precast stair flights' },
        {
          trade: 'waterproofing',
          location: 'Roof',
          description: 'Primer and the first layer of the bitumen membrane, about 220 m²'
        }
      ],
      visitors: "Lifting plan reviewed with the consultant's HSE engineer",
      hseNotes: 'Lifting permit in place; exclusion zone set up under the crane'
    },
    plant: ['eqp-3']
  },
  {
    site: 3,
    day: 0,
    status: 'approved',
    author: SITE_ENGINEER,
    reviewer: TM,
    content: {
      weather: 'windy',
      temperature: 25,
      workingHours: 10,
      stoppageHours: 1,
      stoppageReason: 'Gusts above 38 km/h: work on the upper scaffold lifts stopped',
      manpower: [
        { trade: 'finishes', own: 4, subcontractor: 16, subcontractorName: 'Prime Finishes' },
        { trade: 'joinery', own: 0, subcontractor: 6, subcontractorName: 'Al Sahel Aluminium' }
      ],
      activities: [
        {
          trade: 'finishes',
          location: 'Facade – north and east elevations',
          description: 'Second coat of external plaster; primer on the east elevation'
        },
        { trade: 'joinery', location: 'First floor', description: '14 aluminium window frames installed' }
      ],
      materialsReceived: 'Exterior primer, 40 pails',
      hseNotes: 'Scaffold inspected and tagged green by the HSE officer'
    },
    plant: ['eqp-6']
  }
];

function seedReports(): DailyReport[] {
  const rows: Omit<DailyReport, 'code'>[] = [];
  reportSeeds.forEach((s, i) => {
    const projectId = SITES[s.site];
    const date = s.day === undefined ? ago(0) : workdays[s.day];
    // One report per project and day, should two demo sites fall on the same project.
    if (rows.some((r) => r.projectId === projectId && r.date === date)) return;
    const reviewer = s.reviewer ?? PM;
    const plant = s.plant.flatMap((p): ReportEquipmentLine[] => {
      if (typeof p !== 'string') return [{ name: p[0], hours: p[1] }];
      const e = equipment.find((x) => x.id === p);
      return e && projectOn(e, date) === projectId ? [{ equipmentId: p, hours: loggedHours(p, date) }] : [];
    });
    const history: DailyReportEvent[] = [
      { status: 'draft', by: s.author, at: notAfterNow(dubaiInstant(date, '07:00')) }
    ];
    if (s.status !== 'draft') history.push({ status: 'submitted', by: s.author, at: dubaiInstant(date, '18:00') });
    if (s.status === 'approved' || s.status === 'returned')
      history.push({
        status: s.status,
        by: reviewer,
        at: dubaiInstant(date, '20:30'),
        ...(s.returnReason ? { note: s.returnReason } : {})
      });
    rows.push({
      id: `dsr-${i + 1}`,
      projectId,
      date,
      status: s.status,
      ...s.content,
      equipment: plant,
      photos: [],
      authorId: s.author,
      createdAt: history[0].at,
      ...(history[1] ? { submittedAt: history[1].at } : {}),
      ...(history[2] ? { reviewedBy: reviewer, reviewedAt: history[2].at } : {}),
      ...(s.returnReason ? { returnReason: s.returnReason } : {}),
      history
    });
  });
  return rows
    .sort((a, b) => a.date.localeCompare(b.date) || a.projectId.localeCompare(b.projectId))
    .map((r) => ({ ...r, code: nextCode('dailyReport') }));
}

/** Newest first. */
export const dailyReports: DailyReport[] = seedReports().reverse();

/* ---------- HSE: incidents, toolbox talks, permits to work ---------- */

const HSE_MANAGER = 'emp-15';

interface IncidentSeed {
  site: number;
  daysAgo: number;
  /** Dubai time it happened. */
  time: string;
  details: Omit<IncidentDetails, 'occurredAt'>;
  status: IncidentStatus;
  reportedBy: string;
  closedBy?: string;
  /** Days after the incident that it was closed. */
  closedAfter?: number;
}

const incidentSeeds: IncidentSeed[] = [
  {
    site: 1,
    daysAgo: 96,
    time: '10:20',
    details: {
      kind: 'lostTime',
      severity: 'high',
      location: 'Block B – ground floor, column formwork',
      description:
        'A carpenter stepped back off a mobile scaffold platform (1.8 m) while fixing column formwork and fractured his wrist.',
      personsInjured: 1,
      lostDays: 12,
      immediateAction: 'First aid on site, then taken to hospital; the scaffold was taken out of use.',
      rootCause: 'Guardrail missing on one side of the platform; castor brakes not locked.',
      correctiveAction:
        'Every mobile scaffold inspected and tagged; guardrails on all sides; the foreman checks the tags each morning; toolbox talk on mobile scaffolds.'
    },
    status: 'closed',
    reportedBy: SITE_ENGINEER,
    closedBy: PM,
    closedAfter: 9
  },
  {
    site: 0,
    daysAgo: 40,
    time: '08:45',
    details: {
      kind: 'firstAid',
      severity: 'low',
      location: 'Block A – block cutting area',
      description: 'Cut to the left hand while cutting blocks with a disc cutter without gloves.',
      personsInjured: 1,
      lostDays: 0,
      immediateAction: 'Wound cleaned and dressed by the site first-aider; the worker went back to work.',
      rootCause: 'Gloves not worn; the block was not clamped on the cutting bench.',
      correctiveAction:
        'Cut-resistant gloves issued; a cutting bench with a clamp set up; check at the start of each shift.'
    },
    status: 'closed',
    reportedBy: SITE_FOREMAN,
    closedBy: TM,
    closedAfter: 3
  },
  {
    site: 2,
    daysAgo: 6,
    time: '11:10',
    details: {
      kind: 'nearMiss',
      severity: 'medium',
      location: 'Stair core 2 – lifting zone',
      description:
        'A bundle of reinforcement bars slipped in the sling during a crane lift and fell about 2 m inside the exclusion zone; nobody was under the load.',
      personsInjured: 0,
      lostDays: 0,
      immediateAction: 'Lifting stopped; the exclusion zone checked again; the bundle re-slung with two legs.',
      rootCause: 'A single-leg sling was used on a long bundle, without a tag line.'
    },
    status: 'investigating',
    reportedBy: SITE_ENGINEER
  },
  {
    site: 1,
    daysAgo: 2,
    time: '15:40',
    details: {
      kind: 'propertyDamage',
      severity: 'low',
      location: 'Site entrance – office fence',
      description: 'The tipper truck reversed into the site office fence and bent two fence panels.',
      personsInjured: 0,
      lostDays: 0,
      immediateAction: 'Area cordoned off; a banksman now guides every reversing vehicle.'
    },
    status: 'open',
    reportedBy: HSE_MANAGER
  }
];

function seedIncidents(): HseIncident[] {
  return incidentSeeds.map((s, i) => {
    const day = ago(s.daysAgo);
    const occurredAt = dubaiInstant(day, s.time);
    const reportedAt = new Date(Date.parse(occurredAt) + 3_600_000).toISOString();
    const history: HseIncident['history'] = [{ status: 'open', by: s.reportedBy, at: notAfterNow(reportedAt) }];
    if (s.status !== 'open')
      history.push({
        status: 'investigating',
        by: s.reportedBy,
        at: notAfterNow(dubaiInstant(ago(s.daysAgo - 1), '09:00'))
      });
    const closedAt = s.closedBy ? dubaiInstant(ago(s.daysAgo - (s.closedAfter ?? 1)), '16:00') : undefined;
    if (s.closedBy && closedAt) history.push({ status: 'closed', by: s.closedBy, at: closedAt });
    return {
      id: `inc-${i + 1}`,
      code: nextCode('hseIncident'),
      projectId: SITES[s.site],
      occurredAt,
      ...s.details,
      status: s.status,
      reportedBy: s.reportedBy,
      reportedAt: history[0].at,
      ...(s.closedBy ? { closedBy: s.closedBy, closedAt } : {}),
      history
    };
  });
}

/** Newest first. */
export const hseIncidents: HseIncident[] = seedIncidents().reverse();

/** [site, working day (0 = the last one before today), topic, given by, attendees, minutes, notes]. */
const talkSeeds: [number, number, string, string, number, number, string?][] = [
  [4, 9, 'Dust and eye protection on windy days', SITE_ENGINEER, 14, 15],
  [1, 7, 'Reversing vehicles and banksmen', SITE_FOREMAN, 16, 15, 'After the fence was hit at the entrance'],
  [0, 6, 'Housekeeping and clear access routes', SITE_FOREMAN, 30, 15],
  [3, 3, 'Using scaffolds and reading the inspection tag', SITE_ENGINEER, 26, 15],
  [1, 2, 'Excavation safety: edge protection and safe access', SITE_ENGINEER, 18, 20],
  [
    2,
    1,
    'Lifting operations: slings, tag lines and the exclusion zone',
    SITE_ENGINEER,
    22,
    25,
    'Lessons of the rebar near miss'
  ],
  [0, 0, 'Working at height: harnesses and edge protection', SITE_FOREMAN, 34, 20]
];

export const toolboxTalks: ToolboxTalk[] = talkSeeds
  .map(([site, day, topic, conductedBy, attendees, durationMinutes, notes], i) => {
    const date = workdays[day];
    return {
      id: `tbt-${i + 1}`,
      code: nextCode('toolboxTalk'),
      projectId: SITES[site],
      date,
      topic,
      conductedBy,
      attendees,
      durationMinutes,
      ...(notes ? { notes } : {}),
      createdBy: conductedBy,
      createdAt: dubaiInstant(date, '07:30')
    };
  })
  .reverse();

interface PermitSeed {
  site: number;
  type: PermitType;
  description: string;
  /** [days ago, Dubai time] of the window's start and end (negative days: after today). */
  from: [number, string];
  to: [number, string];
  status: PermitStatus;
  /** Days ago it was asked for. */
  requested: number;
  decidedBy?: string;
  closedBy?: string;
  closingNote?: string;
}

const permitSeeds: PermitSeed[] = [
  {
    site: 1,
    type: 'excavation',
    description: 'Excavation of basement zone B to formation level (−4.2 m) next to the boundary wall',
    from: [9, '07:00'],
    to: [3, '18:00'],
    status: 'closed',
    requested: 10,
    decidedBy: TM,
    closedBy: PM,
    closingNote: 'Excavation finished; edge protection left in place.'
  },
  {
    site: 3,
    type: 'workAtHeight',
    description: 'Facade plastering from the scaffold, above 2 m',
    from: [4, '07:00'],
    to: [1, '18:00'],
    status: 'approved',
    requested: 5,
    decidedBy: PM
  },
  {
    site: 2,
    type: 'hotWork',
    description: 'Welding of the roof steel frame and the stair handrails; fire watch and extinguishers at each point',
    from: [1, '07:00'],
    to: [-1, '18:00'],
    status: 'approved',
    requested: 2,
    decidedBy: PM
  },
  {
    site: 2,
    type: 'lifting',
    description: 'Lift of the roof water tank with the 70 t mobile crane',
    from: [-1, '07:00'],
    to: [-1, '15:00'],
    status: 'requested',
    requested: 0
  }
];

export const permits: PermitToWork[] = permitSeeds
  .map((s, i) => {
    const requestedAt = notAfterNow(dubaiInstant(ago(s.requested), '08:00'));
    const decidedAt = s.decidedBy ? notAfterNow(dubaiInstant(ago(s.requested), '16:30')) : undefined;
    return {
      id: `ptw-${i + 1}`,
      code: nextCode('permitToWork'),
      projectId: SITES[s.site],
      type: s.type,
      description: s.description,
      validFrom: dubaiInstant(ago(s.from[0]), s.from[1]),
      validTo: dubaiInstant(ago(s.to[0]), s.to[1]),
      status: s.status,
      requestedBy: SITE_ENGINEER,
      requestedAt,
      ...(s.decidedBy ? { decidedBy: s.decidedBy, decidedAt } : {}),
      ...(s.closedBy
        ? { closedBy: s.closedBy, closedAt: dubaiInstant(ago(s.to[0]), '18:30'), closingNote: s.closingNote }
        : {})
    };
  })
  .reverse();

/* ---------- Inspection requests and NCRs ---------- */

interface InspectionSeed {
  site: number;
  kind: InspectionKind;
  trade: SystemId;
  location: string;
  description: string;
  /** Days from today to the inspection day (negative: before today). */
  inspectOn: number;
  consultantRef?: string;
  status: InspectionStatus;
  comments?: string;
  /** Index of the rejected request this one inspects again. */
  reinspects?: number;
  requestedBy: string;
}

const inspectionSeeds: InspectionSeed[] = [
  {
    site: 1,
    kind: 'work',
    trade: 'earthworks',
    location: 'Basement – zone A',
    description: 'Formation level and compaction of zone A before the blinding',
    inspectOn: -9,
    consultantRef: 'CONS/IR/0388',
    status: 'rejected',
    comments: 'Field density below 95%: re-compact the north half and test again.',
    requestedBy: SITE_ENGINEER
  },
  {
    site: 1,
    kind: 'work',
    trade: 'earthworks',
    location: 'Basement – zone A',
    description: 'Formation level and compaction of zone A: re-inspection after re-compaction',
    inspectOn: -6,
    consultantRef: 'CONS/IR/0395',
    status: 'approved',
    reinspects: 0,
    requestedBy: SITE_ENGINEER
  },
  {
    site: 0,
    kind: 'material',
    trade: 'masonry',
    location: 'Site store',
    description: '200 mm solid blocks delivered: sample and test certificates',
    inspectOn: -5,
    consultantRef: 'CONS/MIR/0098',
    status: 'approved',
    requestedBy: SITE_FOREMAN
  },
  {
    site: 0,
    kind: 'work',
    trade: 'concrete',
    location: 'First-floor slab',
    description: 'Reinforcement and formwork of the first-floor slab and beams before the pour',
    inspectOn: -3,
    consultantRef: 'CONS/IR/0412',
    status: 'approvedWithComments',
    comments: 'Add spacer blocks at the cantilever edge and tie the loose top bars before the pour.',
    requestedBy: SITE_ENGINEER
  },
  {
    site: 3,
    kind: 'work',
    trade: 'finishes',
    location: 'Facade – north elevation',
    description: 'External plaster, first coat, with the mesh at the block and concrete joints',
    inspectOn: -2,
    consultantRef: 'CONS/IR/0417',
    status: 'approved',
    requestedBy: SITE_ENGINEER
  },
  {
    site: 4,
    kind: 'material',
    trade: 'electrical',
    location: 'Site store',
    description: 'Cables and conduits delivered: check against the approved material submittal',
    inspectOn: -1,
    status: 'cancelled',
    comments: 'Delivery postponed by the supplier; to be asked for again.',
    requestedBy: SITE_ENGINEER
  },
  {
    site: 0,
    kind: 'work',
    trade: 'plumbing',
    location: 'Ground floor – toilets',
    description: 'First-fix drainage pipework and the pressure test',
    inspectOn: 0,
    consultantRef: 'CONS/IR/0421',
    status: 'pending',
    requestedBy: SITE_FOREMAN
  },
  {
    site: 2,
    kind: 'work',
    trade: 'waterproofing',
    location: 'Roof',
    description: 'Bitumen membrane, first layer, before the flood test',
    inspectOn: 1,
    status: 'pending',
    requestedBy: SITE_ENGINEER
  }
];

function seedInspections(): InspectionRequest[] {
  const rows: InspectionRequest[] = [];
  inspectionSeeds.forEach((s, i) => {
    const requestedFor = ago(-s.inspectOn);
    // Asked for the working day before, in the afternoon; decided on the day of the inspection.
    const requestedAt = notAfterNow(dubaiInstant(ago(1 - s.inspectOn), '15:00'));
    const decided = s.status !== 'pending';
    rows.push({
      id: `ir-${i + 1}`,
      code: nextCode('inspectionRequest'),
      projectId: SITES[s.site],
      kind: s.kind,
      trade: s.trade,
      location: s.location,
      description: s.description,
      requestedFor,
      ...(s.consultantRef ? { consultantRef: s.consultantRef } : {}),
      status: s.status,
      ...(s.comments ? { comments: s.comments } : {}),
      ...(s.reinspects !== undefined ? { reinspectionOf: rows[s.reinspects].id } : {}),
      requestedBy: s.requestedBy,
      requestedAt,
      ...(decided ? { decidedBy: SITE_ENGINEER, decidedAt: notAfterNow(dubaiInstant(requestedFor, '13:00')) } : {})
    });
  });
  return rows.reverse();
}

/** Newest first. */
export const inspections: InspectionRequest[] = seedInspections();

interface NcrSeed {
  site: number;
  details: Omit<NcrDetails, 'dueDate' | 'inspectionId'>;
  /** Days ago it was raised, and days from today to its due date (negative: past). */
  raised: number;
  due: number;
  /** Index into inspectionSeeds of the request it came from. */
  inspection?: number;
  status: NcrStatus;
  closedBy?: string;
  closedAgo?: number;
}

const ncrSeeds: NcrSeed[] = [
  {
    site: 1,
    details: {
      raisedBy: 'consultant',
      trade: 'earthworks',
      location: 'Basement – zone A',
      description: 'Backfill placed in layers thicker than 300 mm without density tests.',
      severity: 'medium',
      rootCause: 'Backfilling rushed to recover the programme; no test plan per layer.',
      correctiveAction: 'Backfill removed and placed again in 200 mm layers, with a density test on each layer.'
    },
    raised: 9,
    due: -4,
    inspection: 0,
    status: 'closed',
    closedBy: TM,
    closedAgo: 5
  },
  {
    site: 0,
    details: {
      raisedBy: 'consultant',
      trade: 'concrete',
      location: 'Ground floor – columns C4 to C6',
      description: 'Honeycombing on the column faces after the shutters were stripped.',
      severity: 'high'
    },
    raised: 8,
    due: -2,
    status: 'open'
  },
  {
    site: 3,
    details: {
      raisedBy: 'internal',
      trade: 'finishes',
      location: 'Block B – staircase walls',
      description: 'Plaster thicker than 25 mm in places, with a risk of cracking.',
      severity: 'low',
      rootCause: 'Blockwork out of plumb, made up with plaster.',
      correctiveAction:
        'Plaster applied in two coats with mesh where it is over 20 mm; the walls checked with a straightedge.'
    },
    raised: 4,
    due: 7,
    status: 'actionProposed'
  },
  {
    site: 2,
    details: {
      raisedBy: 'client',
      trade: 'waterproofing',
      location: 'Roof parapet',
      description: 'Membrane upstand at the parapet lower than the 150 mm shown on the drawings.',
      severity: 'medium'
    },
    raised: 1,
    due: 5,
    status: 'open'
  }
];

export const ncrs: Ncr[] = ncrSeeds
  .map((s, i) => {
    const createdBy = s.details.raisedBy === 'internal' ? SITE_ENGINEER : PM;
    const createdAt = notAfterNow(dubaiInstant(ago(s.raised), '11:00'));
    const history: Ncr['history'] = [{ status: 'open', by: createdBy, at: createdAt }];
    if (s.status !== 'open')
      history.push({
        status: 'actionProposed',
        by: SITE_ENGINEER,
        at: notAfterNow(dubaiInstant(ago(s.raised - 1), '10:00'))
      });
    const closedAt = s.closedBy ? dubaiInstant(ago(s.closedAgo ?? 0), '16:00') : undefined;
    if (s.closedBy && closedAt) history.push({ status: 'closed', by: s.closedBy, at: closedAt });
    const inspectionId = s.inspection === undefined ? undefined : `ir-${s.inspection + 1}`;
    const inspection = inspections.find((x) => x.id === inspectionId);
    return {
      id: `ncr-${i + 1}`,
      code: nextCode('ncr'),
      projectId: SITES[s.site],
      ...s.details,
      dueDate: ago(-s.due),
      ...(inspection && inspection.projectId === SITES[s.site] ? { inspectionId: inspection.id } : {}),
      status: s.status,
      createdBy,
      createdAt,
      ...(s.closedBy ? { closedBy: s.closedBy, closedAt } : {}),
      history
    };
  })
  .reverse();
