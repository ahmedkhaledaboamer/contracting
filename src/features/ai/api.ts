import { useQuery } from '@tanstack/react-query';
import { aiProvider } from '.';
import { aiRepository } from './repository';

/** Predictive risk signals for the signed-in role (read-only; the server filters by role). */
const predictionKeys = { all: ['ai', 'predictions'] as const, feedback: ['ai', 'feedback'] as const };

export function usePredictions(enabled: boolean) {
  return useQuery({
    queryKey: predictionKeys.all,
    queryFn: () => aiProvider.predictRisks(),
    enabled,
    staleTime: 60_000
  });
}

/** AI-03: feedback on the alerts the role sees, and the accuracy per month. */
export function usePredictionFeedback(enabled: boolean) {
  return useQuery({
    queryKey: predictionKeys.feedback,
    queryFn: () => aiRepository.predictionFeedback(),
    enabled,
    staleTime: 60_000
  });
}

/** AI-06: the thresholds review (CEO / GM). */
export function useThresholdReview() {
  return useQuery({
    queryKey: ['ai', 'thresholds'],
    queryFn: ({ signal }) => aiRepository.thresholds(undefined, signal)
  });
}
