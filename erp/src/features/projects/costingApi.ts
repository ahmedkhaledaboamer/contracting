import { useQuery } from '@tanstack/react-query';
import { projectKeys } from '../../lib/api/queryKeys';
import { projectsRepository } from './repository';

/** Contract value, recognised revenue and every cost line of a project with its source record. */
export function useProjectProfitability(id: string | undefined) {
  return useQuery({
    queryKey: [...projectKeys.detail(id ?? ''), 'profitability'],
    enabled: Boolean(id),
    queryFn: ({ signal }) => projectsRepository.profitability({ id: id ?? '' }, signal)
  });
}

/** PRJ-06: the project's site reconciliation of material against the BOQ and its waste allowance. */
export function useMaterialReconciliation(id: string | undefined) {
  return useQuery({
    queryKey: [...projectKeys.detail(id ?? ''), 'materialReconciliation'],
    enabled: Boolean(id),
    queryFn: ({ signal }) => projectsRepository.materialReconciliation({ id: id ?? '' }, signal)
  });
}

/** Version history of budget, estimate, variation and payment changes on a project. */
export function useProjectHistory(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...projectKeys.detail(id ?? ''), 'history'],
    enabled: Boolean(id) && enabled,
    queryFn: ({ signal }) => projectsRepository.history({ id: id ?? '' }, signal)
  });
}
