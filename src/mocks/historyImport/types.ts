import type { ImportRowResult } from '../../features/migration/contracts';
import type { HistoryContext, HistoryEntity } from '../../features/migration/history/spec';

/** One group's part of the history import in the mock (sales.ts, finance.ts, hr.ts). */
export interface HistoryMock {
  /** Group-specific lookups, read back by the group's checks as `context.<group>`. */
  context: (actorId?: string) => Record<string, unknown>;
  /** Codes (or row ids, as the spec's rowId builds them) on file per kind. */
  known: () => Partial<Record<HistoryEntity, string[]>>;
  /** Creates the record of one accepted row (marked migrated, audited); false when the kind is not this group's. */
  apply: (entity: HistoryEntity, row: ImportRowResult, actorId: string, context: HistoryContext) => boolean;
}
