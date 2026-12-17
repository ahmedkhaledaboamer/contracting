import { useCallback } from 'react';
import { branchForCity } from '../config/cities';
import { useAppSelector } from '../store';

import { usePermission } from './usePermission';
import { useClientById } from './useLookups';

/**
 * Row-level scope for every list: the top-bar branch filter plus own-data-only roles. The API already narrows sales
 * records to the caller's own or team rows (rowScopePolicy in src/lib/accessPolicy.ts), so the owner check here only
 * mirrors the server and guards a backend that has not applied it yet.
 */
export function useDataScope() {
  const clientById = useClientById();
  const { ownDataOnly, user } = usePermission();
  const branch = useAppSelector((s) => s.filters.branch);
  return useCallback(
    (row: { clientId?: string; ownerId?: string }) => {
      if (ownDataOnly && row.ownerId !== user.id) return false;
      if (branch === 'all' || !row.clientId) return true;
      const client = clientById(row.clientId);
      return !client || branchForCity(client.cityId) === branch;
    },
    [ownDataOnly, user.id, branch, clientById]
  );
}
