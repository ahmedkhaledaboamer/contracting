import { describe, expect, it } from 'vitest';
import { aiMock, predictionFeedback, thresholdChanges, currentThresholds } from '../../mocks/aiMock';
import type { PredictionFeedback } from './types';
import { DEFAULT_THRESHOLDS, feedbackByKind, levelAt, thresholdsError } from './thresholds';

const CEO = { actorId: 'emp-1' };
const GM = { actorId: 'emp-2' };
const fb = (
  signalId: string,
  outcome: PredictionFeedback['outcome'],
  at: string,
  reason?: string
): PredictionFeedback => ({
  id: `${signalId}-${at}`,
  signalId,
  kind: 'stockShortage',
  subjectId: signalId,
  outcome,
  reason,
  probability: 0.4,
  level: 'low',
  by: 'emp-2',
  at
});

describe('AI-06 alert thresholds', () => {
  it('grades and checks thresholds', () => {
    expect(levelAt(0.7, DEFAULT_THRESHOLDS)).toBe('high');
    expect(levelAt(0.5, DEFAULT_THRESHOLDS)).toBe('medium');
    expect(levelAt(0.44, DEFAULT_THRESHOLDS)).toBe('low');
    expect(thresholdsError(DEFAULT_THRESHOLDS)).toBeNull();
    expect(thresholdsError({ ...DEFAULT_THRESHOLDS, showFrom: 0.01 })).toBe('ai.thresholds.err.range');
    expect(thresholdsError({ ...DEFAULT_THRESHOLDS, medium: 0.8 })).toBe('ai.thresholds.err.order');
    expect(
      thresholdsError({ ...DEFAULT_THRESHOLDS, minHistory: { ...DEFAULT_THRESHOLDS.minHistory, item: 2.5 } })
    ).toBe('ai.thresholds.err.history');
  });

  it('reviews the latest feedback per kind with the top dismissal reasons', () => {
    const rows = feedbackByKind([
      fb('a', 'confirmed', '2026-12-01'),
      fb('a', 'dismissed', '2026-12-02', 'Seasonal stock'),
      fb('b', 'dismissed', '2026-12-01', 'Seasonal stock'),
      fb('c', 'dismissed', '2026-12-01', 'Order already placed'),
      fb('d', 'falseAlarm', '2026-12-01')
    ]);
    expect(rows).toEqual([
      {
        kind: 'stockShortage',
        confirmed: 0,
        falseAlarms: 1,
        dismissed: 3,
        reasons: [
          { reason: 'Seasonal stock', count: 2 },
          { reason: 'Order already placed', count: 1 }
        ]
      }
    ]);
  });

  it('changes only through a proposal approved by the other executive', () => {
    predictionFeedback.length = 0;
    thresholdChanges.length = 0;
    const thresholds = { ...DEFAULT_THRESHOLDS, showFrom: 0.4 };
    expect(() => aiMock.proposeThresholds({ thresholds, reason: ' ' }, CEO)).toThrow();
    expect(() => aiMock.proposeThresholds({ thresholds: DEFAULT_THRESHOLDS, reason: 'Same' }, CEO)).toThrow(
      'ai.thresholds.unchanged'
    );
    const change = aiMock.proposeThresholds({ thresholds, reason: 'Too many low alerts dismissed' }, CEO) as {
      id: string;
    };
    expect(() => aiMock.proposeThresholds({ thresholds, reason: 'Again' }, GM)).toThrow('ai.thresholds.pendingExists');
    // Not in effect while it waits, and never approved by whoever proposed it.
    expect(currentThresholds()).toEqual(DEFAULT_THRESHOLDS);
    expect(() => aiMock.decideThresholds({ id: change.id, approve: true }, CEO)).toThrow('ai.thresholds.ownChange');

    aiMock.decideThresholds({ id: change.id, approve: true, note: 'Agreed' }, GM);
    expect(currentThresholds().showFrom).toBe(0.4);
    const review = aiMock.thresholds(undefined, CEO) as {
      pending?: unknown;
      history: { status: string; note?: string }[];
    };
    expect(review.pending).toBeUndefined();
    expect(review.history[0]).toMatchObject({ status: 'approved', note: 'Agreed' });
    expect(() => aiMock.decideThresholds({ id: change.id, approve: false }, GM)).toThrow('ai.thresholds.decided');
  });
});
