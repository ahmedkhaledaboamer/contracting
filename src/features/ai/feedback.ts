import { businessMonth } from '../../utils/finance';
import type {
  MonthlyAccuracy,
  PredictionFeedback,
  PredictionLevel,
  PredictionOutcome,
  PredictionSignal
} from './types';

/**
 * AI-03 accuracy tracking and AI-06 feedback. Whoever may see a predictive alert records what happened: confirmed
 * (the risk was real), false alarm, or dismissed with a reason. Feedback never changes a record; it only measures the
 * alerts. The API keeps the same rules (PredictionService).
 */
export const PREDICTION_OUTCOMES: PredictionOutcome[] = ['confirmed', 'falseAlarm', 'dismissed'];

export interface FeedbackInput {
  signalId: string;
  outcome: PredictionOutcome;
  reason?: string;
}

const LEVEL_RANK: Record<PredictionLevel, number> = { low: 0, medium: 1, high: 2 };

/** The latest feedback on each alert. */
export function latestFeedback(list: PredictionFeedback[]): Map<string, PredictionFeedback> {
  const latest = new Map<string, PredictionFeedback>();
  [...list].sort((a, b) => a.at.localeCompare(b.at)).forEach((f) => latest.set(f.signalId, f));
  return latest;
}

/**
 * Checks feedback on a live alert and returns the row to keep: the alert as it stood (kind, subject, probability and
 * level), who and when. A dismissal needs a reason.
 */
export function feedbackFor(
  signal: PredictionSignal | undefined,
  input: FeedbackInput,
  by: string,
  at: string,
  id: string
): PredictionFeedback {
  if (!signal) throw new Error('ai.feedback.unknownSignal');
  if (!PREDICTION_OUTCOMES.includes(input.outcome)) throw new Error('ai.feedback.invalidOutcome');
  const reason = input.reason?.trim() ?? '';
  if (input.outcome === 'dismissed' && !reason) throw new Error('ai.feedback.reasonRequired');
  return {
    id,
    signalId: signal.id,
    kind: signal.kind,
    subjectId: signal.subject.id,
    outcome: input.outcome,
    ...(reason ? { reason: reason.slice(0, 500) } : {}),
    probability: signal.probability,
    level: signal.level,
    by,
    at
  };
}

/**
 * The alerts to show, each with its latest feedback (AI-06). A dismissed alert stays hidden unless it has become more
 * serious since it was dismissed.
 */
export function withFeedback(
  signals: PredictionSignal[],
  list: PredictionFeedback[]
): (PredictionSignal & { feedback?: PredictionFeedback })[] {
  const latest = latestFeedback(list);
  return signals
    .map((s) => ({ ...s, feedback: latest.get(s.id) }))
    .filter((s) => s.feedback?.outcome !== 'dismissed' || LEVEL_RANK[s.level] > LEVEL_RANK[s.feedback.level]);
}

/**
 * AI-03: accuracy per month (business time) = confirmed ÷ (confirmed + false alarms) × 100, counting the latest
 * feedback on each alert in that month. Dismissals are counted apart: they say nothing about accuracy.
 */
export function monthlyAccuracy(list: PredictionFeedback[]): MonthlyAccuracy[] {
  const byMonth = new Map<string, Map<string, PredictionFeedback>>();
  [...list]
    .sort((a, b) => a.at.localeCompare(b.at))
    .forEach((f) => {
      const month = businessMonth(f.at);
      const rows = byMonth.get(month) ?? new Map<string, PredictionFeedback>();
      rows.set(f.signalId, f);
      byMonth.set(month, rows);
    });
  return [...byMonth.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, rows]) => {
      const values = [...rows.values()];
      const confirmed = values.filter((f) => f.outcome === 'confirmed').length;
      const falseAlarms = values.filter((f) => f.outcome === 'falseAlarm').length;
      const judged = confirmed + falseAlarms;
      return {
        month,
        confirmed,
        falseAlarms,
        dismissed: values.filter((f) => f.outcome === 'dismissed').length,
        accuracy: judged ? Math.round((confirmed / judged) * 1000) / 10 : null
      };
    });
}
