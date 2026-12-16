/**
 * Feature flags for scope that the proposal keeps out until Apexaora approves it in writing.
 * The code stays in place; a flag only hides the screens. Turn one on with its Vite variable set to `true`.
 */
const features = {
  /** Formal employee performance evaluation (proposal section 15, decision 05). Off until written approval. */
  performanceEvaluation: import.meta.env?.VITE_FEATURE_PERFORMANCE_EVALUATION === 'true'
} as const;

export type FeatureId = keyof typeof features;

export const isFeatureOn = (id: FeatureId): boolean => features[id];
