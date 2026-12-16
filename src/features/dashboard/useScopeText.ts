import { useTranslation } from 'react-i18next';
import { branches } from '../../config/cities';
import { departments } from '../../config/departments';
import { useEmployeeById } from '../../hooks/useLookups';
import { useFormat } from '../../lib/format';
import type { DashboardScope } from '../../lib/dashboardScope';

/** The dashboard filters in words, for exports and the printed header (DASH-09): "All" when none is on. */
export function useScopeText(scope: DashboardScope): string {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const parts = [
    scope.branch && `${t('dashboard.filters.branch')}: ${f.l(branches.find((b) => b.id === scope.branch)?.name)}`,
    scope.dept && `${t('dashboard.filters.dept')}: ${f.l(departments.find((d) => d.id === scope.dept)?.label)}`,
    scope.pm && `${t('dashboard.filters.pm')}: ${f.l(employeeById(scope.pm)?.name) || scope.pm}`,
    scope.owner && `${t('dashboard.filters.owner')}: ${f.l(employeeById(scope.owner)?.name) || scope.owner}`
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : t('common.all');
}
