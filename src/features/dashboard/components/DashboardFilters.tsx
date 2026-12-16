import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { XIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../store';
import { clearScope, setScope } from '../../../store/filtersSlice';
import { branches } from '../../../config/cities';
import { departments } from '../../../config/departments';
import { useEmployeeById, useFeature, useProjectList, useSalesEngineerList } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { scopeIsSet, type DashboardScope } from '../../../lib/dashboardScope';
import { Select } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import type { BranchId, DeptId } from '../../../types/domain';

/**
 * DASH-01: branch, department, project manager and salesperson filters for the dashboard. They are saved with the
 * period, so they stay on when the user opens a figure's records and comes back; the links carry them too.
 */
export function DashboardFilters() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const scope = useAppSelector((s) => s.filters.scope);
  // GEN-02: the branch filter only while Settings › Features has several branches on.
  const branchesOn = useFeature('multiBranch');
  const projects = useProjectList();
  const engineers = useSalesEngineerList();
  const employeeById = useEmployeeById();
  const managers = useMemo(
    () =>
      [...new Set(projects.map((p) => p.pmId).filter(Boolean))]
        .map((id) => ({ id, name: f.l(employeeById(id)?.name) || id }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [projects, employeeById, f]
  );
  const set = (patch: Partial<DashboardScope>) => dispatch(setScope(patch));
  const field = (label: string, control: React.ReactNode) => (
    <label className="grid gap-1 text-xs text-fg-subtle">
      {label}
      {control}
    </label>
  );

  return (
    <div className="flex flex-wrap items-end gap-3 print:hidden" data-testid="dashboard-filters">
      {branchesOn &&
        field(
          t('dashboard.filters.branch'),
          <Select
            className="h-8 min-w-36"
            value={scope.branch ?? ''}
            onChange={(e) => set({ branch: (e.target.value || undefined) as BranchId | undefined })}
          >
            <option value="">{t('common.all')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {f.l(b.name)}
              </option>
            ))}
          </Select>
        )}
      {field(
        t('dashboard.filters.dept'),
        <Select
          className="h-8 min-w-36"
          value={scope.dept ?? ''}
          onChange={(e) => set({ dept: (e.target.value || undefined) as DeptId | undefined })}
        >
          <option value="">{t('common.all')}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {f.l(d.label)}
            </option>
          ))}
        </Select>
      )}
      {field(
        t('dashboard.filters.pm'),
        <Select
          className="h-8 min-w-40"
          value={scope.pm ?? ''}
          onChange={(e) => set({ pm: e.target.value || undefined })}
        >
          <option value="">{t('common.all')}</option>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </Select>
      )}
      {field(
        t('dashboard.filters.owner'),
        <Select
          className="h-8 min-w-40"
          value={scope.owner ?? ''}
          onChange={(e) => set({ owner: e.target.value || undefined })}
        >
          <option value="">{t('common.all')}</option>
          {engineers.map((e) => (
            <option key={e.id} value={e.id}>
              {f.l(e.name)}
            </option>
          ))}
        </Select>
      )}
      {scopeIsSet(scope) && (
        <Button size="sm" variant="ghost" icon={<XIcon />} onClick={() => dispatch(clearScope())}>
          {t('dashboard.filters.clear')}
        </Button>
      )}
      {(scope.pm || scope.owner) && (
        <p className="basis-full text-xs text-fg-muted">{t('dashboard.filters.narrowNote')}</p>
      )}
    </div>
  );
}
