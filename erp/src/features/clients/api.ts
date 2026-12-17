import { useQuery } from '@tanstack/react-query';
import { useList } from '../../lib/api/useCommand';
import { clientKeys } from '../../lib/api/queryKeys';
import { clientsRepository, type Client360 } from './repository';

export type { Client360 };

export const useClients = () => useList(clientKeys.list(), clientsRepository.list);

export function useClient360(clientId: string | undefined) {
  return useQuery({
    queryKey: clientKeys.detail(clientId ?? ''),
    enabled: Boolean(clientId),
    queryFn: ({ signal }) => clientsRepository.get360({ id: clientId ?? '' }, signal)
  });
}
