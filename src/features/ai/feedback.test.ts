import { describe, expect, it } from 'vitest';
import { feedbackFor, monthlyAccuracy, withFeedback } from './feedback';
import { mayCall } from '../../lib/accessPolicy';
import type { PredictionFeedback, PredictionSignal } from './types';

/** AI-03 accuracy tracking and AI-06 feedback on the predictive alerts. */
const signal = (id: string, level: PredictionSignal['level'] = 'medium') =>
  ({
    id,
    kind: 'projectDelay',
    subject: { kind: 'project', id: id.split(':')[1], label: id, href: '/projects' },
    probability: 0.6,
    level
  }) as PredictionSignal;

const row = (
  signalId: string,
  outcome: PredictionFeedback['outcome'],
  at: string,
  level: PredictionSignal['level'] = 'medium'
) =>
  feedbackFor(
    signal(signalId, level),
    { signalId, outcome, reason: 'Client already approved the delay' },
    'emp-12',
    at,
    `f-${at}`
  );

describe('recording feedback', () => {
  it('keeps the alert as it stood, who and when', () => {
    expect(row('projectDelay:PRJ-1', 'confirmed', '2026-12-05T10:00:00Z')).toMatchObject({
      signalId: 'projectDelay:PRJ-1',
      kind: 'projectDelay',
      subjectId: 'PRJ-1',
      outcome: 'confirmed',
      probability: 0.6,
      level: 'medium',
      by: 'emp-12'
    });
  });

  it('needs a live alert, a known outcome and, to dismiss, a reason', () => {
    expect(() => feedbackFor(undefined, { signalId: 'x', outcome: 'confirmed' }, 'emp-12', 'now', 'f')).toThrow(
      'ai.feedback.unknownSignal'
    );
    const s = signal('projectDelay:PRJ-1');
    expect(() => feedbackFor(s, { signalId: s.id, outcome: 'maybe' as never }, 'emp-12', 'now', 'f')).toThrow(
      'ai.feedback.invalidOutcome'
    );
    expect(() => feedbackFor(s, { signalId: s.id, outcome: 'dismissed', reason: '  ' }, 'emp-12', 'now', 'f')).toThrow(
      'ai.feedback.reasonRequired'
    );
  });

  it('is open to every role that sees predictive alerts, and no other', () => {
    expect(mayCall('projectManager', 'ai', 'recordPredictionFeedback', false)).toBe(true);
    expect(mayCall('accountant', 'ai', 'predictionFeedback', true)).toBe(true);
    expect(mayCall('salesEngineer', 'ai', 'recordPredictionFeedback', false)).toBe(false);
    expect(mayCall('salesEngineer', 'ai', 'predictionFeedback', true)).toBe(false);
  });
});

describe('AI-06: dismissed alerts', () => {
  it('stay hidden unless they became more serious; the latest feedback counts', () => {
    const list = [
      row('projectDelay:PRJ-1', 'dismissed', '2026-12-01T10:00:00Z'),
      row('projectDelay:PRJ-2', 'dismissed', '2026-12-01T10:00:00Z'),
      row('projectDelay:PRJ-3', 'dismissed', '2026-12-01T10:00:00Z'),
      row('projectDelay:PRJ-3', 'confirmed', '2026-12-02T10:00:00Z')
    ];
    const shown = withFeedback(
      [signal('projectDelay:PRJ-1'), signal('projectDelay:PRJ-2', 'high'), signal('projectDelay:PRJ-3')],
      list
    );
    expect(shown.map((s) => [s.id, s.feedback?.outcome])).toEqual([
      ['projectDelay:PRJ-2', 'dismissed'],
      ['projectDelay:PRJ-3', 'confirmed']
    ]);
  });
});

describe('AI-03: accuracy per month', () => {
  it('confirmed ÷ judged, the latest feedback per alert, by business month', () => {
    const list = [
      row('projectDelay:PRJ-1', 'falseAlarm', '2026-12-02T10:00:00Z'),
      row('projectDelay:PRJ-1', 'confirmed', '2026-12-03T10:00:00Z'),
      row('projectDelay:PRJ-2', 'confirmed', '2026-12-04T10:00:00Z'),
      row('projectDelay:PRJ-3', 'falseAlarm', '2026-12-05T10:00:00Z'),
      row('projectDelay:PRJ-4', 'dismissed', '2026-12-06T10:00:00Z'),
      // 21:00 UTC on 30 November is already 1 December in Dubai.
      row('projectDelay:PRJ-5', 'confirmed', '2026-11-30T21:00:00Z'),
      row('projectDelay:PRJ-6', 'falseAlarm', '2026-11-10T10:00:00Z')
    ];
    expect(monthlyAccuracy(list)).toEqual([
      { month: '2026-12', confirmed: 3, falseAlarms: 1, dismissed: 1, accuracy: 75 },
      { month: '2026-11', confirmed: 0, falseAlarms: 1, dismissed: 0, accuracy: 0 }
    ]);
    expect(monthlyAccuracy([row('projectDelay:PRJ-7', 'dismissed', '2026-10-01T10:00:00Z')])[0].accuracy).toBeNull();
  });
});

describe('the mock API', () => {
  it('records feedback on a live alert and reports it back with the accuracy', async () => {
    const { aiMock, predictionFeedback } = await import('../../mocks/aiMock');
    const { roles } = await import('../../lib/permissions');
    const ceo = roles.find((r) => r.id === 'ceo')!.userId;
    const live = aiMock.predictions(undefined as never, { actorId: ceo }) as { signals: PredictionSignal[] };
    if (live.signals.length === 0) return;
    const target = live.signals[0];
    const saved = (await aiMock.recordPredictionFeedback(
      { signalId: target.id, outcome: 'confirmed' },
      { actorId: ceo }
    )) as PredictionFeedback;
    expect(saved).toMatchObject({ signalId: target.id, outcome: 'confirmed', by: ceo });
    expect(predictionFeedback).toContainEqual(saved);
    const report = (await aiMock.predictionFeedback(undefined as never, { actorId: ceo })) as {
      accuracy: { confirmed: number }[];
    };
    expect(report.accuracy[0].confirmed).toBeGreaterThanOrEqual(1);
    expect(() =>
      aiMock.recordPredictionFeedback({ signalId: target.id, outcome: 'dismissed', reason: '' }, { actorId: ceo })
    ).toThrow();
  }, 60_000);
});
