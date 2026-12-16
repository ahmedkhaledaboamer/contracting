import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatTiles } from '../../../components/ui/StatTiles';
import { FilterChips, type FilterChip } from '../../../components/ui/FilterChips';
import { Select } from '../../../components/ui/Input';
import { useDrilldownSearch } from '../../../hooks/useDrilldownSearch';
import { useProjectCode } from '../../../hooks/useLookups';
import { parseLaborSearch } from '../../../lib/drilldownSearch';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { useProjects } from '../../operations/api';
import { LaborTimesheet } from '../components/LaborTimesheet';
import { useLaborEntries } from '../laborApi';

/** Projects › Labour hours: every timesheet entry, with the PM's approvals. `?project=` and `?status=` filter it. */
export function LaborHoursPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const codeOf = useProjectCode();
  const projects = useProjects();
  const drill = useDrilldownSearch(parseLaborSearch);
  const { project, status } = drill.search;
  const { data, isLoading } = useLaborEntries(project);
  const rows = data ?? [];
  const sum = (list: typeof rows, key: 'hours' | 'amount') => list.reduce((s, r) => s + r[key], 0);
  const pending = rows.filter((r) => r.status === 'submitted');
  const posted = rows.filter((r) => !r.status || r.status === 'posted');
  const chips: FilterChip[] = [
    ...(project ? [{ key: 'project', label: t('drill.project'), value: codeOf(project) || project }] : []),
    ...(status ? [{ key: 'status', label: t('drill.status'), value: t(`status.${status}`) }] : [])
  ];

  return (
    <div className={page}>
      <PageHeader
        title={t('labour.title')}
        description={t('labour.subtitle')}
        actions={
          <Select
            aria-label={t('projects.pick')}
            value={project ?? ''}
            className="h-8 w-60 text-[13px]"
            onChange={(e) => drill.update({ project: e.target.value || undefined })}
          >
            <option value="">{t('tech.tasks.allProjects')}</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.code}
              </option>
            ))}
          </Select>
        }
      />
      <FilterChips chips={chips} onRemove={(key) => drill.remove(key as 'project')} onClear={drill.clear} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          {
            label: t('labour.tiles.pending'),
            value: f.number(pending.length),
            sub: t('labour.tiles.hours', { hours: f.number(sum(pending, 'hours')) })
          },
          { label: t('labour.tiles.pendingAmount'), value: f.money(sum(pending, 'amount'), { compact: true }) },
          {
            label: t('labour.tiles.posted'),
            value: f.money(sum(posted, 'amount'), { compact: true }),
            sub: t('labour.tiles.hours', { hours: f.number(sum(posted, 'hours')) })
          },
          { label: t('labour.tiles.rejected'), value: f.number(rows.filter((r) => r.status === 'rejected').length) }
        ]}
      />
      <LaborTimesheet projectId={project} status={status} />
    </div>
  );
}
