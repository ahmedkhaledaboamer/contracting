import { useQuery } from '@tanstack/react-query';
import { projectKeys } from '../../lib/api/queryKeys';
import { projectsRepository } from './repository';

/** Timesheet entries, optionally for one project. */
export function useLaborEntries(projectId?: string) {
  return useQuery({
    queryKey: [...projectKeys.all, 'labor', projectId ?? 'all'],
    queryFn: ({ signal }) => projectsRepository.listLabor(projectId ? { projectId } : {}, signal)
  });
}

/** Hourly cost rates of the technical and project staff, for the timesheet form. */
export function useLaborRates(enabled = true) {
  return useQuery({
    queryKey: [...projectKeys.all, 'labor', 'rates'],
    enabled,
    queryFn: ({ signal }) => projectsRepository.laborRates(undefined, signal)
  });
}
