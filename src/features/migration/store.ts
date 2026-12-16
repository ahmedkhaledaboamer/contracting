import type { ImportDryRun, OpeningBalanceBatch } from './contracts';

export interface ImportBatch {
  id: string;
  at: string;
  actorId: string;
  dryRun: ImportDryRun;
  /** Opening balances: the batch waiting for the Accountant. */
  openingBatchId?: string;
}

const appliedImportBatches: ImportBatch[] = [];
export const openingBalanceBatches: OpeningBalanceBatch[] = [];

let serial = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now()}-${++serial}`;

export function applyImportBatch(dryRun: ImportDryRun, actorId: string, openingBatchId?: string): ImportBatch {
  const batch = { id: nextId('import'), at: new Date().toISOString(), actorId, dryRun, openingBatchId };
  appliedImportBatches.unshift(batch);
  return batch;
}

/** Step one of two for opening balances: the System Administrator submits; nothing is posted yet. */
export function submitOpeningBalances(dryRun: ImportDryRun, actorId: string): OpeningBalanceBatch {
  if (dryRun.entity !== 'openingBalances') throw new Error('migration.errors.notOpening');
  if (dryRun.fileErrors?.length || dryRun.rejected)
    throw new Error(dryRun.fileErrors?.[0] ?? 'migration.errors.openingHasRejects');
  if (openingBalanceBatches.some((b) => b.status === 'pendingApproval'))
    throw new Error('migration.errors.openingPending');
  const lines = dryRun.rows.map((row) => ({
    accountCode: row.values.accountCode,
    debit: Number(row.values.debit),
    credit: Number(row.values.credit)
  }));
  const batch: OpeningBalanceBatch = {
    id: nextId('opening'),
    asOf: dryRun.rows[0]?.values.asOfDate ?? '',
    lines,
    debit: dryRun.totals?.debit ?? 0,
    credit: dryRun.totals?.credit ?? 0,
    status: 'pendingApproval',
    submittedBy: actorId,
    submittedAt: new Date().toISOString()
  };
  openingBalanceBatches.unshift(batch);
  return batch;
}

/** Saved previews, so apply uses exactly what the API checked and not what the screen sends back. */
const previews = new Map<string, ImportDryRun>();

export function rememberPreview(dryRun: ImportDryRun): ImportDryRun {
  const id = nextId('preview');
  const saved = { ...dryRun, id };
  previews.set(id, saved);
  return saved;
}

/** The saved preview to apply; each preview applies once. */
export function previewToApply(id: string | undefined): ImportDryRun {
  const saved = id ? previews.get(id) : undefined;
  if (!saved) throw new Error('migration.errors.previewExpired');
  return saved;
}

export function markPreviewApplied(id: string) {
  previews.delete(id);
}
