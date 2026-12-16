import { useQuery } from '@tanstack/react-query';
import { useAppSelector } from '../../store';
import { dashboardKeys } from '../../lib/api/queryKeys';
import { insightsRepository } from '../insights/repository';
import type { DashboardData, Kpi } from './buildDashboard';

export type { DashboardData, Kpi };

export function useDashboard() {
  const range = useAppSelector((s) => s.filters.range);
  const scope = useAppSelector((s) => s.filters.scope);
  const params = {
    range,
    branch: scope.branch ?? ('all' as const),
    dept: scope.dept,
    pm: scope.pm,
    owner: scope.owner
  };
  return useQuery({
    queryKey: dashboardKeys.list(params),
    queryFn: ({ signal }) => insightsRepository.dashboard(params, signal)
  });
}
