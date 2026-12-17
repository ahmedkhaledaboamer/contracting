import type { RowTools } from '../legacyRows';
import {
  compact,
  employeeField,
  normalized,
  notFuture,
  oneOf,
  type HistoryContext,
  type HistorySpec,
  type Row
} from './spec';

/*
 * HR's history from the old system (the backend's History/HrHistory.php): past attendance, documents (details only,
 * no scan), past evaluations, training, recruitment candidates and custody assets. Each is marked as imported; past
 * attendance stays before the first payroll run here and is left out of payroll and the attendance figures; past
 * evaluations belong to an earlier cycle and are read-only.
 */

type HrHistoryEntity =
  'attendance' | 'employeeDocuments' | 'evaluations' | 'trainingRecords' | 'candidates' | 'companyAssets';

/** What the mock (mocks/historyImport/hr.ts) adds under `context.hr`. */
export interface HrHistoryContext {
  /** The first month payroll runs here (yyyy-mm); attendance history stays before it. */
  firstRunMonth: string;
  /** The current evaluation cycle (yyyy Hn); imported evaluations belong to an earlier one. */
  currentCycle: string;
  /** Serial numbers of company and fixed assets. */
  serials: string[];
}

const noHr: HrHistoryContext = { firstRunMonth: '9999-12', currentCycle: '9999 H2', serials: [] };
const hrOf = (context: HistoryContext) => (context.hr as HrHistoryContext | undefined) ?? noHr;

export const attendanceStatuses = ['present', 'late', 'absent', 'leave'] as const;
export const importDocumentKinds = [
  'nationalId',
  'residency',
  'passport',
  'labourCard',
  'contract',
  'offerLetter'
] as const;
/** Vehicles have their own import (fleet). */
export const custodyAssetKinds = ['laptop', 'phone', 'tool', 'other'] as const;
export const candidateStageList = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'] as const;

/** The employee the row is about; a row about oneself is refused. */
function employeeNotSelf(v: Row, errors: string[], context: HistoryContext) {
  const employee = employeeField(v, 'employee', errors, context);
  if (employee && employee.id === context.actorId) errors.push('migration.errors.ownRecord');
}

/** hh:mm (or h:mm) as hh:mm; null when it is not a time of day. */
export function importTime(value: string): string | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(value.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

/** "2025 H2", "2025-H2", "H2 2025" or "2025/2" as "2025 H2"; null otherwise. */
export function importCycle(value: string): string | null {
  const text = value.trim().toUpperCase();
  const yearFirst = /^(\d{4})(?:[\s/-]+H?|H)([12])$/.exec(text);
  if (yearFirst) return `${yearFirst[1]} H${yearFirst[2]}`;
  const halfFirst = /^H([12])[\s/-]*(\d{4})$/.exec(text);
  return halfFirst ? `${halfFirst[2]} H${halfFirst[1]}` : null;
}

const whole = (v: Row, field: string, errors: string[], error: string, min: number, max: number) => {
  if (!v[field]) return null;
  const n = Number(v[field]);
  if (!/^\d{1,6}$/.test(v[field].trim()) || n < min || n > max) {
    errors.push(error);
    return null;
  }
  v[field] = String(n);
  return n;
};

function attendanceRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  employeeNotSelf(v, errors, context);
  const date = tools.date(v, 'date', errors);
  // Before the first payroll run here: nothing imported is ever counted in a run, and the month is history.
  if (date && date.slice(0, 7) >= hrOf(context).firstRunMonth) errors.push('migration.errors.payrollOverlap');
  oneOf(v, 'status', attendanceStatuses, undefined, 'migration.errors.attendanceStatus', errors);
  (['checkIn', 'checkOut'] as const).forEach((field) => {
    if (!v[field]) return;
    const time = importTime(v[field]);
    if (time) v[field] = time;
    else errors.push('migration.errors.time');
  });
  if ((v.status === 'absent' || v.status === 'leave') && (v.checkIn || v.checkOut))
    errors.push('migration.errors.attendanceTimes');
  if (v.checkIn && v.checkOut && v.checkOut < v.checkIn) errors.push('migration.errors.dateOrder');
}

function documentRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  employeeField(v, 'employee', errors, context);
  oneOf(v, 'kind', importDocumentKinds, undefined, 'migration.errors.documentKind', errors);
  if (v.number.length > 60) errors.push('migration.errors.reference');
  // Every kind but an offer letter expires.
  if (!v.expiry && v.kind && v.kind !== 'offerLetter') errors.push('migration.missing.expiry');
  tools.date(v, 'expiry', errors);
}

function evaluationRow(v: Row, errors: string[], context: HistoryContext) {
  employeeNotSelf(v, errors, context);
  if (v.cycle) {
    const cycle = importCycle(v.cycle);
    if (!cycle) errors.push('migration.errors.cycle');
    else {
      v.cycle = cycle;
      if (cycle >= hrOf(context).currentCycle) errors.push('migration.errors.currentCycle');
    }
  }
  if (v.rating && !(/^\d(\.\d{1,2})?$/.test(v.rating.trim()) && Number(v.rating) >= 1 && Number(v.rating) <= 5))
    errors.push('migration.errors.rating');
  if (v.kpis) {
    const parts = v.kpis
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => /^(.+?)\s*[:=]\s*(\d{1,3})$/.exec(p));
    if (parts.some((p) => !p || Number(p[2]) > 100)) errors.push('migration.errors.kpis');
    else v.kpis = parts.map((p) => `${p?.[1].trim()}:${Number(p?.[2])}`).join(';');
  }
}

function trainingRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  employeeField(v, 'employee', errors, context);
  tools.date(v, 'date', errors);
  notFuture(v, 'date', errors, context);
  whole(v, 'hours', errors, 'migration.errors.hours', 1, 999);
  if (v.provider.length > 120) errors.push('migration.errors.reference');
}

function candidateRow(v: Row, errors: string[], context: HistoryContext, tools: RowTools) {
  if (v.email && !/^\S+@\S+\.\S+$/.test(v.email)) errors.push('migration.errors.email');
  if (v.phone && !/^\+?[\d\s-]{7,}$/.test(v.phone)) errors.push('migration.errors.phone');
  oneOf(v, 'stage', candidateStageList, 'applied', 'migration.errors.stage', errors);
  tools.date(v, 'appliedAt', errors);
  notFuture(v, 'appliedAt', errors, context);
  v.source ||= 'Legacy import';
  if (v.source.length > 80) errors.push('migration.errors.reference');
  if (v.rating && !(/^\d(\.\d)?$/.test(v.rating.trim()) && Number(v.rating) <= 5))
    errors.push('migration.errors.rating');
}

function assetRow(v: Row, errors: string[], all: Row[], context: HistoryContext, tools: RowTools) {
  if (compact(v.kind) === 'vehicle') errors.push('migration.errors.vehicleAsset');
  else oneOf(v, 'kind', custodyAssetKinds, undefined, 'migration.errors.assetKind', errors);
  const serial = normalized(v.serial);
  if (
    serial &&
    (hrOf(context).serials.some((s) => normalized(s) === serial) ||
      all.filter((r) => normalized(r.serial) === serial).length > 1)
  )
    errors.push('migration.errors.serialTaken');
  employeeField(v, 'employee', errors, context);
  tools.date(v, 'assignedAt', errors);
  tools.date(v, 'purchaseDate', errors);
  notFuture(v, 'assignedAt', errors, context);
  notFuture(v, 'purchaseDate', errors, context);
}

const byEmployee = (v: Row, ...fields: string[]) =>
  [normalized(v.employeeId ?? v.employee), ...fields.map((f) => normalized(v[f]))].join('|');

export const hrHistory: Record<HrHistoryEntity, HistorySpec> = {
  attendance: {
    template: ['employee', 'date', 'status', 'checkIn', 'checkOut'],
    required: ['employee', 'date', 'status'],
    example: [
      ['EMP-901', '2025-03-02', 'present', '08:02', '17:05'],
      ['EMP-901', '2025-03-03', 'absent', '', '']
    ],
    roles: ['hrManager'],
    key: 'employee',
    // One day per employee, however the employee is written.
    rowId: (v) => byEmployee(v, 'date'),
    check: (v, errors, _all, context, tools) => attendanceRow(v, errors, context, tools)
  },
  employeeDocuments: {
    template: ['employee', 'kind', 'number', 'expiry'],
    required: ['employee', 'kind', 'number'],
    example: [['EMP-901', 'passport', 'P0000001', '2029-06-30']],
    roles: ['hrManager'],
    key: 'number',
    rowId: (v) => byEmployee(v, 'kind', 'number'),
    check: (v, errors, _all, context, tools) => documentRow(v, errors, context, tools)
  },
  evaluations: {
    template: ['employee', 'cycle', 'rating', 'kpis'],
    required: ['employee', 'cycle', 'rating'],
    example: [['EMP-901', '2025 H2', '4.2', 'Quality of work:85;Meeting deadlines:80']],
    roles: ['hrManager'],
    key: 'employee',
    rowId: (v) => byEmployee(v, 'cycle'),
    check: (v, errors, _all, context) => evaluationRow(v, errors, context)
  },
  trainingRecords: {
    template: ['employee', 'course', 'provider', 'date', 'hours'],
    required: ['employee', 'course', 'date', 'hours'],
    example: [['EMP-901', 'Fire safety awareness', 'Example Training Centre', '2025-02-10', '8']],
    roles: ['hrManager'],
    key: 'course',
    rowId: (v) => byEmployee(v, 'course', 'date'),
    check: (v, errors, _all, context, tools) => trainingRow(v, errors, context, tools)
  },
  candidates: {
    template: ['name', 'position', 'email', 'phone', 'source', 'stage', 'appliedAt', 'rating', 'notes'],
    required: ['name', 'position', 'appliedAt'],
    example: [
      [
        'Sam Example',
        'Site Foreman',
        'sam.candidate@example.com',
        '+971501112277',
        'Referral',
        'interview',
        '2025-04-15',
        '3.5',
        ''
      ]
    ],
    roles: ['hrManager'],
    key: 'name',
    // By email when there is one; otherwise by name and position.
    rowId: (v) => (v.email ? `email|${normalized(v.email)}` : `name|${normalized(v.name)}|${normalized(v.position)}`),
    check: (v, errors, _all, context, tools) => candidateRow(v, errors, context, tools)
  },
  companyAssets: {
    template: ['code', 'kind', 'name', 'serial', 'employee', 'assignedAt', 'purchaseDate', 'notes'],
    required: ['code', 'kind', 'name', 'serial'],
    example: [
      ['AST-L-01', 'laptop', 'Example laptop 14"', 'SN-EXAMPLE-0001', 'EMP-901', '2025-01-05', '2024-12-20', '']
    ],
    roles: ['hrManager'],
    key: 'code',
    check: (v, errors, all, context, tools) => assetRow(v, errors, all, context, tools)
  }
};
