import type { SystemId } from '../../types/domain';
import type { DailyReport, DailyReportContent, DailyReportStatus, ManDaysRow, ManpowerLine } from '../../types/site';
import { weatherKinds } from '../../types/site';
import { monthOf } from './siteDates';

/**
 * The rules of the daily site report: its totals (workers on the day, man-days in a month), what its content must
 * hold, when it may be submitted, and who may approve or return it. Pure: the engine passes the records in.
 */

/** The most photos one report carries; each is stored with the report. */
export const MAX_PHOTOS = 10;
/** The longest a free-text section may be. */
export const MAX_TEXT = 2000;
/** Workers of one trade on one line: more is a typing slip. */
const MAX_WORKERS = 2000;

export interface ManpowerTotals {
  own: number;
  subcontractor: number;
  total: number;
}

/** Workers on site on the day: our own and the subcontractors', over every trade. */
export function manpowerTotals(lines: readonly ManpowerLine[]): ManpowerTotals {
  const own = lines.reduce((s, l) => s + l.own, 0);
  const subcontractor = lines.reduce((s, l) => s + l.subcontractor, 0);
  return { own, subcontractor, total: own + subcontractor };
}

/**
 * Reports that count towards man-days: submitted or approved. A draft or a returned report is still being written,
 * and there is one report per project and day, so no day is counted twice.
 */
export const countsForManDays = (status: DailyReportStatus): boolean => status === 'submitted' || status === 'approved';

/**
 * Man-days per project in a month (YYYY-MM): every counted report adds the workers on site that day (one worker for
 * one day is one man-day). The projects with the most come first.
 */
export function manDaysByProject(
  reports: readonly Pick<DailyReport, 'projectId' | 'date' | 'status' | 'manpower'>[],
  month: string
): ManDaysRow[] {
  const rows = new Map<string, ManDaysRow>();
  reports
    .filter((r) => countsForManDays(r.status) && monthOf(r.date) === month)
    .forEach((r) => {
      const day = manpowerTotals(r.manpower);
      const row = rows.get(r.projectId) ?? { projectId: r.projectId, reports: 0, manDays: 0, own: 0, subcontractor: 0 };
      rows.set(r.projectId, {
        projectId: r.projectId,
        reports: row.reports + 1,
        manDays: row.manDays + day.total,
        own: row.own + day.own,
        subcontractor: row.subcontractor + day.subcontractor
      });
    });
  return [...rows.values()].sort((a, b) => b.manDays - a.manDays || a.projectId.localeCompare(b.projectId));
}

/** A report is written, and written again after a return, while it is a draft or returned. */
export const isEditable = (status: DailyReportStatus): boolean => status === 'draft' || status === 'returned';

const isCount = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= MAX_WORKERS;
/** A photo as the form reads it: an image data URL (not SVG, which can carry script). */
const isPhoto = (p: unknown) => typeof p === 'string' && /^data:image\/(?!svg)[a-z0-9.+-]+;base64,/i.test(p);
const isHours = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 24;
const longer = (text: string | undefined, min: number) => (text?.trim().length ?? 0) >= min;

/**
 * Why the content of a report cannot be saved, as a translation key; undefined when it can. Stoppage falls within the
 * working hours and carries its reason; every manpower line has workers of a known trade, every plant line its hours
 * and either a register entry (once per report) or a name, every activity a trade, a location and what was done.
 * Whether register plant was on the project that day is the engine's check: it needs the register.
 */
export function contentProblem(c: DailyReportContent, trades: readonly SystemId[]): string | undefined {
  if (!weatherKinds.includes(c.weather)) return 'siteOps.daily.err.weather';
  if (!(typeof c.temperature === 'number' && c.temperature >= -10 && c.temperature <= 60))
    return 'siteOps.daily.err.temperature';
  if (!isHours(c.workingHours) || !isHours(c.stoppageHours) || c.stoppageHours > c.workingHours)
    return 'siteOps.daily.err.hours';
  if (c.stoppageHours > 0 && !longer(c.stoppageReason, 3)) return 'siteOps.daily.err.stoppageReason';
  const badWorkers = (l: ManpowerLine) =>
    !trades.includes(l.trade) || !isCount(l.own) || !isCount(l.subcontractor) || l.own + l.subcontractor === 0;
  if (c.manpower.some(badWorkers)) return 'siteOps.daily.err.manpower';
  const registered = c.equipment.flatMap((l) => (l.equipmentId ? [l.equipmentId] : []));
  if (
    c.equipment.some((l) => !isHours(l.hours) || (!l.equipmentId && !longer(l.name, 2))) ||
    new Set(registered).size !== registered.length
  )
    return 'siteOps.daily.err.equipment';
  if (c.activities.some((a) => !trades.includes(a.trade) || !longer(a.location, 1) || !longer(a.description, 3)))
    return 'siteOps.daily.err.activity';
  if (c.photos.length > MAX_PHOTOS || !c.photos.every(isPhoto)) return 'siteOps.daily.err.photos';
  const texts = [c.stoppageReason, c.materialsReceived, c.visitors, c.issues, c.hseNotes];
  if (texts.some((text) => (text?.length ?? 0) > MAX_TEXT)) return 'siteOps.daily.err.tooLong';
  return undefined;
}

/**
 * Why a report cannot be submitted yet. A day lost entirely (rain, a stop order) is reported without work; any other
 * day lists the workers on site and at least one activity.
 */
export function submitProblem(
  c: Pick<DailyReportContent, 'workingHours' | 'stoppageHours' | 'manpower' | 'activities'>
): string | undefined {
  if (c.stoppageHours > 0 && c.stoppageHours >= c.workingHours) return undefined;
  if (manpowerTotals(c.manpower).total === 0) return 'siteOps.daily.err.noManpower';
  if (c.activities.length === 0) return 'siteOps.daily.err.noActivity';
  return undefined;
}

/**
 * Why a review is refused: only a submitted report is reviewed, never by its author (maker-checker), and returning
 * it needs the reason the author will read.
 */
export function reviewProblem(
  r: Pick<DailyReport, 'status' | 'authorId'>,
  actorId: string,
  approve: boolean,
  reason?: string
): string | undefined {
  if (r.status !== 'submitted') return 'siteOps.daily.err.notSubmitted';
  if (r.authorId === actorId) return 'siteOps.daily.err.ownReport';
  if (!approve && !longer(reason, 3)) return 'siteOps.err.reason';
  if ((reason?.length ?? 0) > MAX_TEXT) return 'siteOps.daily.err.tooLong';
  return undefined;
}
