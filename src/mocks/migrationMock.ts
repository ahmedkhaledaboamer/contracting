import type { MockImplementation } from '../lib/api/contract';
import { roleOfUser } from '../lib/permissions';
import type { migrationContract } from '../features/migration/repository';
import { canApproveOpeningBalances } from '../features/migration/contracts';
import { openingBalanceBatches } from '../features/migration/store';
import { postOpeningBalances } from '../features/accounting/engine';
import { auditSensitive } from '../features/security/audit';
import { MockHttpError } from './createHandlers';

function pending(id: string, actorId: string) {
  const role = roleOfUser(actorId);
  if (!role || !canApproveOpeningBalances(role)) throw new MockHttpError(403, 'migration.approveForbidden');
  const batch = openingBalanceBatches.find((item) => item.id === id);
  if (!batch) throw new MockHttpError(404, 'Opening balances not found');
  if (batch.status !== 'pendingApproval') throw new Error('migration.errors.alreadyDecided');
  // Segregation of duties: whoever uploaded the balances does not approve them.
  if (batch.submittedBy === actorId) throw new Error('migration.errors.ownBatch');
  return batch;
}

export const migrationMock: MockImplementation<typeof migrationContract> = {
  listOpeningBalances: () => openingBalanceBatches,
  approveOpeningBalances: ({ id }, { actorId }) => {
    const batch = pending(id, actorId);
    const entry = postOpeningBalances({ asOf: batch.asOf, reference: batch.id, lines: batch.lines }, actorId);
    Object.assign(batch, {
      status: 'posted',
      decidedBy: actorId,
      decidedAt: new Date().toISOString(),
      entryCode: entry.code
    });
    auditSensitive(actorId, 'finance', 'approved and posted migrated opening balances', `${batch.id}:${entry.code}`);
    return batch;
  },
  rejectOpeningBalances: ({ id, reason }, { actorId }) => {
    const batch = pending(id, actorId);
    if (!reason?.trim())
      throw new MockHttpError(422, 'migration.errors.reasonRequired', { reason: 'migration.errors.reasonRequired' });
    Object.assign(batch, {
      status: 'rejected',
      decidedBy: actorId,
      decidedAt: new Date().toISOString(),
      reason: reason.trim()
    });
    auditSensitive(actorId, 'finance', 'rejected migrated opening balances', batch.id);
    return batch;
  }
};
