import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { FilterChip } from '../components/ui/FilterChips';
import { branches } from '../config/cities';
import type { ScopeLookups } from '../lib/dashboardScope';
import type { ScopeParams } from '../lib/drilldownSearch';
import { useFormat } from '../lib/format';
import { useClientById, useEmployeeById, useProjectById } from './useLookups';

/** Client and project lookups for the dashboard filters a drill-down link carries (DASH-01). */
export function useScopeLookups(): ScopeLookups {
  const clientById = useClientById();
  const projectById = useProjectById();
  return useMemo(() => ({ client: clientById, project: projectById }), [clientById, projectById]);
}

/** "Filtered by" chips for the branch, project manager and salesperson a dashboard link carried. */
export function useScopeChips(search: ScopeParams, skip: (keyof ScopeParams)[] = []): FilterChip[] {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const name = (id: string) => f.l(employeeById(id)?.name) || id;
  return [
    ...(search.branch && !skip.includes('branch')
      ? [
          {
            key: 'branch',
            label: t('dashboard.filters.branch'),
            value: f.l(branches.find((b) => b.id === search.branch)?.name) || search.branch
          }
        ]
      : []),
    ...(search.pm && !skip.includes('pm')
      ? [{ key: 'pm', label: t('dashboard.filters.pm'), value: name(search.pm) }]
      : []),
    ...(search.owner && !skip.includes('owner')
      ? [{ key: 'owner', label: t('dashboard.filters.owner'), value: name(search.owner) }]
      : [])
  ];
}
