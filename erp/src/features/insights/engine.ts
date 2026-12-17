import type { SavedReport } from '../../types/backoffice';
import { savedReports } from '../../data/finance';
import type { AppNotification, L, RoleId } from '../../types/domain';
import { roles, roleOfUser } from '../../lib/permissions';
import { heldRoles } from '../security/accounts';
import { must } from '../engineUtils';
import {
  nextRun,
  readsModule,
  reportFrequencies,
  reportPages,
  type ReportSchedule,
  type ReportScheduleInput
} from './reportSchedules';

/* Saved report-builder layouts: save, change (rename or new layout) and delete. */

const CHARTS: SavedReport['chart'][] = ['table', 'bar', 'line', 'pie'];

function checked(report: Omit<SavedReport, 'id'>, ignoreId?: string): Omit<SavedReport, 'id'> {
  const name = report.name?.trim().replace(/\s+/g, ' ') ?? '';
  if (name.length < 2 || name.length > 80) throw new Error('insights.blocked.name');
  if (!report.module?.trim() || !Array.isArray(report.fields) || report.fields.length === 0)
    throw new Error('insights.blocked.fields');
  if (!CHARTS.includes(report.chart)) throw new Error('insights.blocked.chart');
  const taken = savedReports.some((r) => r.id !== ignoreId && r.name.trim().toLowerCase() === name.toLowerCase());
  if (taken) throw new Error('insights.blocked.duplicate');
  return { ...report, name };
}

/** S-11: who saved each layout; a layout is its owner's alone (the samples nobody owns are shared). */
const reportOwners = new Map<string, string>();
const ownReport = (id: string, actorId?: string) =>
  must(
    savedReports.find((r) => r.id === id && (!actorId || !reportOwners.has(id) || reportOwners.get(id) === actorId)),
    'Report'
  );

export const reportsFor = (actorId: string) =>
  savedReports.filter((r) => !reportOwners.has(r.id) || reportOwners.get(r.id) === actorId);

export function saveReport(report: SavedReport, actorId?: string): SavedReport {
  const saved = { ...checked(report), id: report.id };
  savedReports.unshift(saved);
  if (actorId) reportOwners.set(saved.id, actorId);
  return saved;
}

export function updateReport(id: string, report: Omit<SavedReport, 'id'>, actorId?: string): SavedReport {
  const row = ownReport(id, actorId);
  return Object.assign(row, checked(report, id));
}

export function deleteReport(id: string, actorId?: string): null {
  const row = ownReport(id, actorId);
  savedReports.splice(savedReports.indexOf(row), 1);
  return null;
}

/* RPT-01: scheduled reports. Who may read the report is checked again each time it is sent. */

export const reportSchedules: ReportSchedule[] = [];
const sentReports: AppNotification[] = [];

const isExec = (actorId: string) => ['ceo', 'gm'].includes(roleOfUser(actorId) ?? '');
const savedOf = (report: string) => savedReports.find((r) => `saved:${r.id}` === report);
/** S-11: nobody schedules another person's saved layout (the shared samples nobody owns are fine). */
const ownsSaved = (actorId: string, report: string) => {
  const saved = savedOf(report);
  return !saved || !reportOwners.has(saved.id) || reportOwners.get(saved.id) === actorId;
};

function reads(role: RoleId, report: string): boolean {
  const saved = savedOf(report);
  return saved ? readsModule(role, saved.module) : Boolean(reportPages[report]?.reads(role));
}

/** Any of the roles a person holds reads the report. */
function personReads(employeeId: string, report: string): boolean {
  const held = heldRoles(employeeId);
  const all = held.length > 0 ? held : roles.filter((r) => r.userId === employeeId).map((r) => r.id);
  return all.some((role) => reads(role, report));
}

const whole = (value: unknown, min: number, max: number): boolean =>
  Number.isInteger(value) && Number(value) >= min && Number(value) <= max;

function checkedSchedule(input: ReportScheduleInput, actorId: string) {
  const refuse = (key: string) => {
    throw new Error(`insights.schedule.err.${key}`);
  };
  const { report, frequency, hour } = input;
  const role = roleOfUser(actorId);
  if (!role || !reads(role, report) || !ownsSaved(actorId, report)) refuse('report');
  if (!reportFrequencies.includes(frequency)) refuse('frequency');
  const day = frequency === 'daily' ? undefined : input.day;
  if (frequency === 'weekly' && !whole(day, 0, 6)) refuse('time');
  if (frequency === 'monthly' && !whole(day, 1, 28)) refuse('time');
  if (!whole(hour, 0, 23)) refuse('time');
  const recipientIds = [...new Set(input.recipientIds ?? [])];
  if (recipientIds.length === 0) refuse('recipients');
  if (!recipientIds.every((id) => personReads(id, report))) refuse('recipient');
  return {
    report,
    frequency,
    day,
    hour,
    recipientIds,
    email: input.email === true,
    active: input.active !== false,
    nextRunAt: nextRun({ frequency, day, hour }, Date.now())
  };
}

/** The caller's own schedules and those sent to them; every one for CEO and GM. */
export const visibleSchedules = (actorId: string) =>
  reportSchedules.filter((s) => isExec(actorId) || s.createdBy === actorId || s.recipientIds.includes(actorId));

export function saveReportSchedule(input: ReportScheduleInput, actorId: string): ReportSchedule {
  const saved = {
    ...checkedSchedule(input, actorId),
    id: `rsc-${Date.now()}-${reportSchedules.length}`,
    createdBy: actorId
  };
  reportSchedules.push(saved);
  return saved;
}

/** Null when it is someone else's schedule (the API answers 403). */
function ownSchedule(id: string, actorId: string): ReportSchedule | null {
  const row = must(
    reportSchedules.find((s) => s.id === id),
    'Schedule'
  );
  return row.createdBy === actorId || isExec(actorId) ? row : null;
}

export function updateReportSchedule(id: string, input: ReportScheduleInput, actorId: string): ReportSchedule | null {
  const row = ownSchedule(id, actorId);
  return row && Object.assign(row, checkedSchedule(input, actorId));
}

export function deleteReportSchedule(id: string, actorId: string): boolean {
  const row = ownSchedule(id, actorId);
  if (!row) return false;
  reportSchedules.splice(reportSchedules.indexOf(row), 1);
  return true;
}

/** Sends every schedule whose time came, as a scheduler would have; returns everything sent so far. */
export function runReportSchedules(now = Date.now()): AppNotification[] {
  for (const s of reportSchedules) {
    if (!s.active || Date.parse(s.nextRunAt) > now) continue;
    const runAt = s.nextRunAt;
    s.nextRunAt = nextRun(s, now);
    s.lastRunAt = new Date(now).toISOString();
    // S-11: one that fails is tried again in 15 minutes and never stops the others.
    try {
      sendSchedule(s, runAt, now);
    } catch {
      s.nextRunAt = new Date(now + 15 * 60_000).toISOString();
    }
  }
  return sentReports;
}

function sendSchedule(s: ReportSchedule, runAt: string, now: number) {
  const saved = savedOf(s.report);
  const label: L | undefined = saved ? { en: saved.name, ar: saved.name } : reportPages[s.report]?.label;
  // The report was deleted, or whoever scheduled it may no longer read it.
  if (!label || !personReads(s.createdBy, s.report) || !ownsSaved(s.createdBy, s.report)) {
    s.active = false;
    return;
  }
  for (const recipientId of s.recipientIds) {
    if (!personReads(recipientId, s.report)) continue;
    sentReports.unshift({
      id: `${s.id}-${runAt}-${recipientId}`,
      type: 'report',
      dept: 'management',
      recipientId,
      title: { en: `Report: ${label.en}`, ar: `تقرير: ${label.ar}` },
      body: { en: 'Your scheduled report is ready.', ar: 'تقريرك المجدول جاهز.' },
      link: saved ? '/insights/builder' : reportPages[s.report].to,
      time: new Date(now).toISOString(),
      read: false
    });
  }
}
