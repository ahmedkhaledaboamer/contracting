import { useQuery } from '@tanstack/react-query';
import { projectKeys } from '../../lib/api/queryKeys';
import { projectsRepository } from './repository';

/** HR leave and current load for the dates, read-only; the Project Manager uses it to pick the team. */
export function useTeamAvailability(from: string, to: string, projectId?: string, enabled = true) {
  return useQuery({
    queryKey: projectKeys.list({ availability: true, from, to, projectId }),
    enabled: enabled && Boolean(from && to),
    queryFn: ({ signal }) => projectsRepository.availability({ from, to, projectId }, signal)
  });
}
