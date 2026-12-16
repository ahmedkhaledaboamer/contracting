/**
 * Pre-Sales reports: survey turnaround and BOQ cost & revisions. Pure functions over the survey and BOQ lists, so the
 * page and the unit tests share one set of numbers.
 */
import type { L, SystemId } from '../../types/domain';
import type { BoqDocStatus, SiteSurvey, SurveyStatus } from '../../types/records';
import type { BoqDocument, BoqRejection } from '../../data/boq';
import { boqTotals } from '../../utils/boq';
import { daysBetween } from '../projects/delays';

/** Default target from survey request to survey completion, in calendar days. */
export const DEFAULT_SURVEY_TARGET_DAYS = 3;

export const average = (values: number[]): number | undefined =>
  values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined;

/* ---------- Survey turnaround ---------- */

export interface SurveyTurnaroundRow {
  id: string;
  code: string;
  title: L;
  clientId: string;
  ownerId: string;
  engineerId: string;
  cityId: string;
  systems: SystemId[];
  status: SurveyStatus;
  requestedAt: string;
  scheduledAt?: string;
  completedAt?: string;
  boqCode?: string;
  boqSubmittedAt?: string;
  /** Request → completion, completed surveys only. */
  requestToComplete?: number;
  /** Completion → first BOQ submission, once the BOQ went to Technical. */
  completeToBoq?: number;
  /** Request → completion, or days waiting so far for an open survey. Compared with the target. */
  elapsed: number;
  overTarget: boolean;
}

export function surveyTurnaround(
  surveys: SiteSurvey[],
  boqs: Pick<BoqDocument, 'code' | 'surveyCode' | 'firstSubmittedAt'>[],
  targetDays: number,
  now: Date = new Date()
): SurveyTurnaroundRow[] {
  const today = now.toISOString();
  // Surveys imported from an old system are history: their dates are not this team's turnaround.
  return surveys
    .filter((s) => !s.migrated)
    .map((s) => {
      const boq = boqs.find((b) => b.surveyCode === s.code);
      const requestToComplete = s.completedAt ? Math.max(0, daysBetween(s.requestedAt, s.completedAt)) : undefined;
      const completeToBoq =
        s.completedAt && boq?.firstSubmittedAt
          ? Math.max(0, daysBetween(s.completedAt, boq.firstSubmittedAt))
          : undefined;
      const elapsed = requestToComplete ?? Math.max(0, daysBetween(s.requestedAt, today));
      return {
        id: s.id,
        code: s.code,
        title: s.title,
        clientId: s.clientId,
        ownerId: s.ownerId,
        engineerId: s.engineerId,
        cityId: s.cityId,
        systems: s.systems,
        status: s.status,
        requestedAt: s.requestedAt,
        scheduledAt: s.scheduledAt,
        completedAt: s.completedAt,
        boqCode: boq?.code,
        boqSubmittedAt: boq?.firstSubmittedAt,
        requestToComplete,
        completeToBoq,
        elapsed,
        overTarget: elapsed > targetDays
      };
    });
}

export interface EngineerTurnaround {
  engineerId: string;
  surveys: number;
  completed: number;
  open: number;
  avgRequestToComplete?: number;
  avgCompleteToBoq?: number;
  overTarget: number;
}

export interface TurnaroundSummary {
  surveys: number;
  completed: number;
  avgRequestToComplete?: number;
  avgCompleteToBoq?: number;
  overTarget: number;
}

const defined = (values: (number | undefined)[]) => values.filter((v): v is number => v !== undefined);

export function turnaroundSummary(rows: SurveyTurnaroundRow[]): TurnaroundSummary {
  return {
    surveys: rows.length,
    completed: rows.filter((r) => r.status === 'completed').length,
    avgRequestToComplete: average(defined(rows.map((r) => r.requestToComplete))),
    avgCompleteToBoq: average(defined(rows.map((r) => r.completeToBoq))),
    overTarget: rows.filter((r) => r.overTarget).length
  };
}

export function turnaroundByEngineer(rows: SurveyTurnaroundRow[]): EngineerTurnaround[] {
  const ids = [...new Set(rows.map((r) => r.engineerId))];
  return ids.map((engineerId) => {
    const own = rows.filter((r) => r.engineerId === engineerId);
    const summary = turnaroundSummary(own);
    return { engineerId, ...summary, open: summary.surveys - summary.completed };
  });
}

/* ---------- BOQ cost & revisions ---------- */

export interface BoqRevisionRow {
  code: string;
  title: L;
  clientId: string;
  ownerId: string;
  /** The pre-sales engineer who surveyed and priced it. */
  engineerId: string;
  status: BoqDocStatus;
  surveyDate: string;
  systems: SystemId[];
  /** Current version number, and how many versions are on record (history + current). */
  version: number;
  versions: number;
  firstVersion: number;
  firstCost: number;
  currentCost: number;
  change: number;
  /** Undefined when the first version had no cost. */
  changePct?: number;
  rejections: Pick<BoqRejection, 'version' | 'at' | 'reason'>[];
  approvedBy?: string;
  approvedAt?: string;
  firstSubmittedAt?: string;
  /** First submission → approval, in days. */
  daysToApproval?: number;
}

/** The total cost (materials and services) of one version of a BOQ. */
const costOf = (doc: BoqDocument, v: Pick<BoqDocument, 'items' | 'costs' | 'discount' | 'serviceMargin'>) =>
  boqTotals({ ...doc, ...v }).totalCost;

/**
 * Every return to Pre-Sales. Newer records keep the list; older ones only show it through versions that were saved
 * while rejected, plus the current rejection.
 */
function boqRejections(doc: BoqDocument): BoqRevisionRow['rejections'] {
  if (doc.rejections) return doc.rejections;
  const earlier = [...doc.history]
    .reverse()
    .filter((v) => v.status === 'rejected')
    .map((v) => ({ version: v.version, at: v.replacedAt, reason: '' }));
  return doc.status === 'rejected'
    ? [...earlier, { version: doc.version, at: '', reason: doc.rejectionReason ?? '' }]
    : earlier;
}

export function boqRevisions(boqs: BoqDocument[]): BoqRevisionRow[] {
  return boqs.map((doc) => {
    // History is newest first, so its last entry is the oldest version on record.
    const first = doc.history.length ? doc.history[doc.history.length - 1] : doc;
    const firstCost = costOf(doc, first);
    const currentCost = costOf(doc, doc);
    const change = currentCost - firstCost;
    const approved = doc.status === 'approved' || doc.status === 'quoted';
    return {
      code: doc.code,
      title: doc.title,
      clientId: doc.clientId,
      ownerId: doc.ownerId,
      engineerId: doc.surveyBy,
      status: doc.status,
      surveyDate: doc.surveyDate,
      systems: [...new Set(doc.items.map((i) => i.system))],
      version: doc.version,
      versions: doc.history.length + 1,
      firstVersion: first.version,
      firstCost,
      currentCost,
      change,
      changePct: firstCost > 0 ? (change / firstCost) * 100 : undefined,
      rejections: boqRejections(doc),
      approvedBy: approved ? doc.approvedBy : undefined,
      approvedAt: approved ? doc.approvedAt : undefined,
      firstSubmittedAt: doc.firstSubmittedAt,
      daysToApproval:
        approved && doc.firstSubmittedAt && doc.approvedAt
          ? Math.max(0, daysBetween(doc.firstSubmittedAt, doc.approvedAt))
          : undefined
    };
  });
}

export interface RevisionSummary {
  boqs: number;
  revised: number;
  rejected: number;
  avgChangePct?: number;
  avgDaysToApproval?: number;
}

export function revisionSummary(rows: BoqRevisionRow[]): RevisionSummary {
  return {
    boqs: rows.length,
    revised: rows.filter((r) => r.versions > 1).length,
    rejected: rows.filter((r) => r.rejections.length > 0).length,
    avgChangePct: average(defined(rows.filter((r) => r.versions > 1).map((r) => r.changePct))),
    avgDaysToApproval: average(defined(rows.map((r) => r.daysToApproval)))
  };
}
