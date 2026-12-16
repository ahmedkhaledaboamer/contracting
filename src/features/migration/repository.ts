import { apiClient, createRepository, read, write } from '../../lib/api';
import { accountingKeys } from '../../lib/api/queryKeys';
import type { OpeningBalanceBatch } from './contracts';

export const openingBalanceKeys = { all: ['migration', 'openingBalances'] as const };

/** Step two of an opening-balance import: the Accountant approves (posts the opening entry) or rejects. */
export const migrationContract = {
  listOpeningBalances: read<OpeningBalanceBatch[]>('/migration/opening-balances'),
  approveOpeningBalances: write<OpeningBalanceBatch, { id: string }>(
    'POST',
    '/migration/opening-balances/:id/approve',
    [openingBalanceKeys.all, accountingKeys.all]
  ),
  rejectOpeningBalances: write<OpeningBalanceBatch, { id: string; reason: string }>(
    'POST',
    '/migration/opening-balances/:id/reject',
    [openingBalanceKeys.all]
  )
};

export const migrationRepository = createRepository(migrationContract, apiClient, 'migration');
