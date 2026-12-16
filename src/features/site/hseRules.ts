import type {
  HseIncident,
  IncidentDetails,
  IncidentKind,
  IncidentStatus,
  PermitState,
  PermitToWork
} from '../../types/site';
import { incidentKinds, severities } from '../../types/site';
import { businessDay } from '../../utils/periods';
import { daysBetween, isInstant, monthOf } from './siteDates';

/**
 * The rules of HSE on site: what an incident report must hold and when it may be closed, the window and the decision
 * of a permit to work, and the safety figures (days since the last lost-time injury, open incidents, near misses,
 * active permits). Pure: the engine and the screen pass the records and the time in.
 */

/** The longest window one permit to work may cover; longer work is permitted again. */
export const MAX_PERMIT_DAYS = 7;
/** The longest a free-text field may be. */
export const MAX_HSE_TEXT = 2000;
const DAY_MS = 86_400_000;

/** The kinds that hurt someone: they name how many people. */
const INJURIES: readonly IncidentKind[] = ['firstAid', 'medicalTreatment', 'lostTime'];

/** The Dubai calendar day an incident happened on: a 01:00 accident in Dubai belongs to that day, not the UTC one. */
export const incidentDay = (i: Pick<HseIncident, 'occurredAt'>): string => businessDay(Date.parse(i.occurredAt));

/**
 * Days since the last lost-time injury (LTI), company-wide or on one project; null when none was ever recorded. The
 * day of the injury counts as day 0.
 */
export function daysSinceLostTime(
  incidents: readonly Pick<HseIncident, 'kind' | 'occurredAt' | 'projectId'>[],
  today: string,
  projectId?: string
): number | null {
  const days = incidents
    .filter((i) => i.kind === 'lostTime' && (!projectId || i.projectId === projectId))
    .map(incidentDay)
    .filter((day) => day <= today)
    .sort();
  const last = days[days.length - 1];
  return last === undefined ? null : daysBetween(last, today);
}

/** Incidents not closed yet: open, or under investigation. */
export const openIncidentCount = (incidents: readonly Pick<HseIncident, 'status'>[]): number =>
  incidents.filter((i) => i.status !== 'closed').length;

/** Near misses that happened in a month (YYYY-MM, Dubai days): the warnings that cost nothing. */
export const nearMissCount = (incidents: readonly Pick<HseIncident, 'kind' | 'occurredAt'>[], month: string): number =>
  incidents.filter((i) => i.kind === 'nearMiss' && monthOf(incidentDay(i)) === month).length;

/**
 * What a permit shows at `now` (ms). An approved permit is active from the start of its window to the end, and
 * expired after it until someone closes it; a request whose window has passed can no longer be approved, so it shows
 * expired too.
 */
export function permitState(p: Pick<PermitToWork, 'status' | 'validFrom' | 'validTo'>, now: number): PermitState {
  if (p.status !== 'approved' && p.status !== 'requested') return p.status;
  if (now > Date.parse(p.validTo)) return 'expired';
  if (p.status === 'approved' && now >= Date.parse(p.validFrom)) return 'active';
  return p.status;
}

/** Permits in force now: approved and inside their window. */
export const activePermitCount = (
  permits: readonly Pick<PermitToWork, 'status' | 'validFrom' | 'validTo'>[],
  now: number
): number => permits.filter((p) => permitState(p, now) === 'active').length;

/** Why a permit window is refused: two instants, the end after the start and still ahead, seven days at most. */
export function permitWindowProblem(validFrom: string, validTo: string, now: number): string | undefined {
  if (!isInstant(validFrom) || !isInstant(validTo)) return 'siteOps.err.date';
  const from = Date.parse(validFrom);
  const to = Date.parse(validTo);
  if (to <= from) return 'siteOps.hse.err.windowOrder';
  if (to - from > MAX_PERMIT_DAYS * DAY_MS) return 'siteOps.hse.err.windowLength';
  if (to <= now) return 'siteOps.hse.err.windowPast';
  return undefined;
}

const isWhole = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
const length = (text: string | undefined) => text?.trim().length ?? 0;

/**
 * Why an incident report is refused, as a translation key. It has happened (not later than now); a near miss hurt
 * nobody, an injury names how many people were hurt; days lost belong to a lost-time injury, which lost at least one.
 */
export function incidentProblem(d: IncidentDetails, now: number): string | undefined {
  if (!isInstant(d.occurredAt)) return 'siteOps.err.date';
  if (Date.parse(d.occurredAt) > now) return 'siteOps.err.futureDate';
  if (!incidentKinds.includes(d.kind) || !severities.includes(d.severity)) return 'validation.invalid';
  if (length(d.location) < 2) return 'siteOps.hse.err.location';
  if (length(d.description) < 5) return 'siteOps.hse.err.description';
  if (!isWhole(d.personsInjured, 500) || !isWhole(d.lostDays, 365)) return 'validation.invalid';
  if (d.kind === 'nearMiss' && d.personsInjured > 0) return 'siteOps.hse.err.nearMissInjured';
  if (INJURIES.includes(d.kind) && d.personsInjured === 0) return 'siteOps.hse.err.injured';
  if ((d.kind === 'lostTime') !== d.lostDays > 0) return 'siteOps.hse.err.lostDays';
  const texts = [d.location, d.description, d.immediateAction, d.rootCause, d.correctiveAction];
  if (texts.some((text) => (text?.length ?? 0) > MAX_HSE_TEXT)) return 'siteOps.hse.err.tooLong';
  return undefined;
}

/** An open incident moves to investigating once a root cause or a corrective action is written down. */
export const statusAfterUpdate = (
  status: IncidentStatus,
  d: Pick<IncidentDetails, 'rootCause' | 'correctiveAction'>
): IncidentStatus =>
  status === 'open' && (length(d.rootCause) > 0 || length(d.correctiveAction) > 0) ? 'investigating' : status;

/** Closing needs the corrective action that stops it happening again; a closed incident stays closed. */
export function closeProblem(i: Pick<HseIncident, 'status' | 'correctiveAction'>): string | undefined {
  if (i.status === 'closed') return 'siteOps.hse.err.closed';
  if (length(i.correctiveAction) < 5) return 'siteOps.hse.err.correctiveAction';
  return undefined;
}

/**
 * Why a decision on a permit is refused: only a request is decided, never by the person who asked for it
 * (maker-checker), and not after its window ended; a rejection says why.
 */
export function permitDecisionProblem(
  p: Pick<PermitToWork, 'status' | 'requestedBy' | 'validTo'>,
  actorId: string,
  approve: boolean,
  now: number,
  reason?: string
): string | undefined {
  if (p.status !== 'requested') return 'siteOps.hse.err.notRequested';
  if (p.requestedBy === actorId) return 'siteOps.hse.err.ownPermit';
  if (approve && now > Date.parse(p.validTo)) return 'siteOps.hse.err.windowPast';
  if (!approve && length(reason) < 3) return 'siteOps.err.reason';
  if ((reason?.length ?? 0) > MAX_HSE_TEXT) return 'siteOps.hse.err.tooLong';
  return undefined;
}
