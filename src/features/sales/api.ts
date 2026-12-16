import type { Deal } from '../../types/domain';
import { optimistic, useCommand, useList } from '../../lib/api/useCommand';
import { dealKeys } from '../../lib/api/queryKeys';
import { salesRepository, type MoveDealInput, type NewLeadInput } from './repository';

export type { NewLeadInput };

export const useDeals = () => useList(dealKeys.list(), salesRepository.listDeals);

/** Moves the card at once, and puts it back if the server refuses the move. */
export function useMoveDeal() {
  return useCommand(salesRepository.moveDeal, undefined, {
    optimistic: [
      optimistic<Deal[], MoveDealInput>(dealKeys.list(), (rows, { id, stage }) =>
        rows.map((d) => (d.id === id ? { ...d, stage } : d))
      )
    ]
  });
}

export const useCreateLead = () => useCommand(salesRepository.createLead);
