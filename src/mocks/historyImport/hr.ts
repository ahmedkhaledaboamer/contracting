import { attendance, candidates, companyAssets, employeeDocuments, evaluations, trainingRecords } from '../../data/hr';
import { fixedAssets } from '../../data/fixedAssets';
import { firstRunMonth } from '../../features/hr/payEngine';
import type { HrHistoryContext } from '../../features/migration/history/hr';
import { auditSensitive } from '../../features/security/audit';
import type { AttendanceStatus, Candidate, CompanyAsset, DocumentKind } from '../../types/backoffice';
import { businessDay } from '../../utils/periods';
import type { HistoryMock } from './types';

const n = (value?: string) => value?.trim().toLowerCase() ?? '';
const atMidnight = (day: string) => new Date(`${day}T00:00:00Z`).toISOString();
const dubaiMidnight = (day: string) => new Date(`${day}T00:00:00+04:00`).toISOString();
const serialOf = (prefix: string) =>
  `${prefix}-import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const kpisOf = (text: string) =>
  text
    ? text.split(';').map((part) => {
        const [name, score] = part.split(':');
        return { name: { en: name, ar: name }, score: Number(score) };
      })
    : [];

/** HR's history (features/migration/history/hr.ts), as the backend's History/HrHistory.php keeps it. */
export const hrHistoryMock: HistoryMock = {
  context: (): HrHistoryContext & Record<string, unknown> => {
    const today = businessDay(Date.now());
    return {
      firstRunMonth: firstRunMonth(today.slice(0, 7)),
      currentCycle: `${today.slice(0, 4)} H${Number(today.slice(5, 7)) <= 6 ? 1 : 2}`,
      serials: [...companyAssets, ...fixedAssets].map((a) => a.serial ?? '').filter(Boolean)
    };
  },
  known: () => ({
    attendance: attendance.map((a) => `${a.employeeId}|${a.date.slice(0, 10)}`),
    employeeDocuments: employeeDocuments.map((d) => `${d.employeeId}|${d.kind}|${d.number}`),
    evaluations: evaluations.map((e) => `${e.employeeId}|${e.cycle}`),
    trainingRecords: trainingRecords.map((r) => `${r.employeeId}|${r.course.en}|${r.date.slice(0, 10)}`),
    candidates: candidates.flatMap((c) => [
      ...(c.email ? [`email|${n(c.email)}`] : []),
      `name|${n(c.name.en)}|${n(c.position.en)}`
    ]),
    // Company and fixed asset codes share one numbering.
    companyAssets: [...companyAssets, ...fixedAssets].map((a) => a.code)
  }),
  apply: (entity, { values: v }, actorId, context) => {
    const known = new Set((hrHistoryMock.known()[entity as keyof ReturnType<HistoryMock['known']>] ?? []).map(n));
    const id = (key: string) => known.has(n(key));
    if (entity === 'attendance') {
      if (id(`${v.employeeId}|${v.date}`)) return true;
      attendance.push({
        id: serialOf('att'),
        employeeId: v.employeeId,
        date: atMidnight(v.date),
        status: v.status as AttendanceStatus,
        checkIn: v.checkIn || undefined,
        checkOut: v.checkOut || undefined,
        source: 'csv',
        // Never a deduction: the old system's payroll settled that month.
        deductionStatus: 'notApplicable',
        migrated: true
      });
      auditSensitive(actorId, 'dataImport', 'imported attendance history', `${v.employeeId}|${v.date}`);
      return true;
    }
    if (entity === 'employeeDocuments') {
      if (id(`${v.employeeId}|${v.kind}|${v.number}`)) return true;
      employeeDocuments.push({
        id: serialOf('dc'),
        employeeId: v.employeeId,
        kind: v.kind as DocumentKind,
        number: v.number,
        expiry: v.expiry ? atMidnight(v.expiry) : undefined,
        migrated: true
      });
      auditSensitive(actorId, 'dataImport', 'imported employee document details', `${v.employeeId}|${v.kind}`);
      return true;
    }
    if (entity === 'evaluations') {
      if (id(`${v.employeeId}|${v.cycle}`)) return true;
      evaluations.push({
        id: serialOf('ev'),
        employeeId: v.employeeId,
        cycle: v.cycle,
        kpis: kpisOf(v.kpis),
        rating: Number(v.rating),
        status: 'completed',
        migrated: true
      });
      auditSensitive(actorId, 'dataImport', 'imported a past evaluation', `${v.employeeId}|${v.cycle}`);
      return true;
    }
    if (entity === 'trainingRecords') {
      if (id(`${v.employeeId}|${v.course}|${v.date}`)) return true;
      trainingRecords.push({
        id: serialOf('tr'),
        employeeId: v.employeeId,
        course: { en: v.course, ar: v.course },
        provider: v.provider,
        date: atMidnight(v.date),
        hours: Number(v.hours),
        status: 'completed',
        migrated: true
      });
      auditSensitive(actorId, 'dataImport', 'imported a training record', `${v.employeeId}|${v.course}`);
      return true;
    }
    if (entity === 'candidates') {
      if (id(v.email ? `email|${v.email}` : `name|${v.name}|${v.position}`)) return true;
      const candidate: Candidate = {
        id: serialOf('cd'),
        name: { en: v.name, ar: v.name },
        position: { en: v.position, ar: v.position },
        source: v.source,
        rating: v.rating ? Number(v.rating) : 3,
        stage: v.stage as Candidate['stage'],
        appliedAt: dubaiMidnight(v.appliedAt),
        email: v.email || undefined,
        phone: v.phone || undefined,
        notes: v.notes || undefined,
        migrated: true
      };
      candidates.push(candidate);
      auditSensitive(actorId, 'dataImport', 'imported a recruitment candidate', candidate.id);
      return true;
    }
    if (entity === 'companyAssets') {
      if (id(v.code)) return true;
      // Custody only: no fixed asset or journal entry (its value belongs to the opening balances).
      const asset: CompanyAsset = {
        id: `as-import-${v.code}`,
        code: v.code,
        kind: v.kind as CompanyAsset['kind'],
        name: v.name,
        serial: v.serial,
        employeeId: v.employeeId,
        assignedAt: v.employeeId ? dubaiMidnight(v.assignedAt || context.today) : undefined,
        status: v.employeeId ? 'assigned' : 'available',
        purchaseDate: v.purchaseDate || undefined,
        notes: v.notes || undefined,
        migrated: true
      };
      companyAssets.unshift(asset);
      auditSensitive(actorId, 'dataImport', 'imported a company asset', v.code);
      return true;
    }
    return false;
  }
};
