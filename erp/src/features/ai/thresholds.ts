import type { PredictionFeedback, PredictionKind, PredictionLevel } from './types';

/**
 * AI-06: the thresholds of the predictive alerts. They are reviewed against the feedback on the alerts (confirmed,
 * false alarm, dismissed with a reason) and changed through a controlled process: the CEO or GM proposes new values
 * with the reason, a second person (the other of the two) approves or rejects, and only an approved change takes
 * effect. Every change is kept with who proposed it, who decided it, when and why.
 */
export interface AiThresholds {
  /** Alerts below this probability are not shown. */
  showFrom: number;
  /** From this probability an alert is medium… */
  medium: number;
  /** …and from this one high. */
  high: number;
  /** Below this many comparable completed records an estimate stays rule-based (low confidence). */
  minHistory: Record<HistoryKey, number>;
}

export type HistoryKey = 'tasks' | 'supplier' | 'projects' | 'item' | 'collections';
export const HISTORY_KEYS: HistoryKey[] = ['tasks', 'supplier', 'projects', 'item', 'collections'];

export const DEFAULT_THRESHOLDS: AiThresholds = {
  showFrom: 0.3,
  medium: 0.45,
  high: 0.7,
  minHistory: { tasks: 20, supplier: 5, projects: 10, item: 5, collections: 20 }
};

export type ThresholdChangeStatus = 'pending' | 'approved' | 'rejected';

export interface ThresholdChange {
  id: string;
  thresholds: AiThresholds;
  /** The values in effect when it was proposed. */
  previous: AiThresholds;
  reason: string;
  status: ThresholdChangeStatus;
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

/** How the alerts of one kind were judged: what a threshold review weighs. */
export interface KindFeedback {
  kind: PredictionKind;
  confirmed: number;
  falseAlarms: number;
  dismissed: number;
  /** The most frequent dismissal reasons, most frequent first. */
  reasons: { reason: string; count: number }[];
}

export interface ThresholdReview {
  current: AiThresholds;
  pending?: ThresholdChange;
  /** Decided changes, newest first. */
  history: ThresholdChange[];
  feedback: KindFeedback[];
}

export interface ProposeThresholdsInput {
  thresholds: AiThresholds;
  reason: string;
}

export interface DecideThresholdsInput {
  id: string;
  approve: boolean;
  note?: string;
}

/** The level of an alert at the thresholds in effect. */
export const levelAt = (probability: number, t: AiThresholds): PredictionLevel =>
  probability >= t.high ? 'high' : probability >= t.medium ? 'medium' : 'low';

/** What is wrong with proposed thresholds (a translation key), or null. */
export function thresholdsError(t: AiThresholds): string | null {
  const share = (v: number) => Number.isFinite(v) && v >= 0.05 && v <= 0.95;
  if (![t.showFrom, t.medium, t.high].every(share)) return 'ai.thresholds.err.range';
  if (!(t.showFrom <= t.medium && t.medium < t.high)) return 'ai.thresholds.err.order';
  if (!HISTORY_KEYS.every((k) => Number.isInteger(t.minHistory[k]) && t.minHistory[k] >= 3 && t.minHistory[k] <= 500))
    return 'ai.thresholds.err.history';
  return null;
}

export const sameThresholds = (a: AiThresholds, b: AiThresholds) =>
  a.showFrom === b.showFrom &&
  a.medium === b.medium &&
  a.high === b.high &&
  HISTORY_KEYS.every((k) => a.minHistory[k] === b.minHistory[k]);

/** The latest feedback on each alert, summed per kind, with the most frequent dismissal reasons. */
export function feedbackByKind(list: PredictionFeedback[]): KindFeedback[] {
  const latest = new Map<string, PredictionFeedback>();
  [...list].sort((a, b) => a.at.localeCompare(b.at)).forEach((f) => latest.set(f.signalId, f));
  const byKind = new Map<PredictionKind, KindFeedback & { counts: Map<string, number> }>();
  latest.forEach((f) => {
    const row = byKind.get(f.kind) ?? {
      kind: f.kind,
      confirmed: 0,
      falseAlarms: 0,
      dismissed: 0,
      reasons: [],
      counts: new Map<string, number>()
    };
    if (f.outcome === 'confirmed') row.confirmed += 1;
    else if (f.outcome === 'falseAlarm') row.falseAlarms += 1;
    else {
      row.dismissed += 1;
      const reason = (f.reason ?? '').trim();
      if (reason) row.counts.set(reason, (row.counts.get(reason) ?? 0) + 1);
    }
    byKind.set(f.kind, row);
  });
  return [...byKind.values()]
    .map(({ counts, ...row }) => ({
      ...row,
      reasons: [...counts.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason))
        .slice(0, 3)
    }))
    .sort((a, b) => a.kind.localeCompare(b.kind));
}
