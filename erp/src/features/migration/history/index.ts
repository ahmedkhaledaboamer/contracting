import { financeHistory } from './finance';
import { hrHistory } from './hr';
import { salesHistory } from './sales';
import type { HistoryEntity, HistorySpec } from './spec';

/** Every history kind, by name (spec.ts lists them). */
export const historySpecs = { ...salesHistory, ...financeHistory, ...hrHistory } satisfies Record<
  HistoryEntity,
  HistorySpec
>;
