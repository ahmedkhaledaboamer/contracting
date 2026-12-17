import { apiClient, createRepository, read, write } from '../../lib/api';
import type { FeedbackInput } from './feedback';
import type { DecideThresholdsInput, ProposeThresholdsInput, ThresholdChange, ThresholdReview } from './thresholds';
import type { AssistantAnswer, PredictionFeedback, PredictionFeedbackResult, PredictionsResult } from './types';

export interface AskAssistantInput {
  question: string;
  locale: 'en' | 'ar';
  /** The project the question was asked from, for "this project". */
  projectId?: string;
}

/**
 * The CEO AI assistant. `askAssistant` is a POST only because a question can be long; it is read-only: it changes
 * no record and invalidates nothing. The caller's role comes from the session, never from the request.
 *
 * `predictions` returns the predictive risk signals the caller's role may see (computed from the records; read-only).
 * `predictionFeedback` and `recordPredictionFeedback` (AI-03 / AI-06): what happened to an alert — confirmed, false
 * alarm, or dismissed with a reason — and the accuracy per month. Feedback changes no business record.
 */
export const aiContract = {
  askAssistant: write<AssistantAnswer, AskAssistantInput>('POST', '/ai/assistant/ask', []),
  predictions: read<PredictionsResult>('/ai/predictions'),
  predictionFeedback: read<PredictionFeedbackResult>('/ai/predictions/feedback'),
  recordPredictionFeedback: write<PredictionFeedback, FeedbackInput>('POST', '/ai/predictions/feedback', [
    ['ai', 'predictions'],
    ['ai', 'feedback']
  ]),
  /** AI-06: the thresholds in effect, the change waiting for approval, the decided ones and the feedback to review. */
  thresholds: read<ThresholdReview>('/ai/thresholds'),
  /** The CEO or GM proposes new thresholds with the reason; they take effect only once the other approves. */
  proposeThresholds: write<ThresholdChange, ProposeThresholdsInput>('POST', '/ai/thresholds', [['ai', 'thresholds']]),
  decideThresholds: write<ThresholdChange, DecideThresholdsInput>('POST', '/ai/thresholds/:id/decide', [
    ['ai', 'thresholds'],
    ['ai', 'predictions']
  ])
};

export const aiRepository = createRepository(aiContract, apiClient, 'ai');
