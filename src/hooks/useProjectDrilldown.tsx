import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { FilterChips, type FilterChip } from '../components/ui/FilterChips';
import { matchesProjectSearch, parseProjectsSearch } from '../lib/drilldownSearch';
import { useFormat } from '../lib/format';
import type { Project } from '../types/operations';
import { useDrilldownSearch } from './useDrilldownSearch';
import { useClientById } from './useLookups';
import { useScopeChips, useScopeLookups } from './useScopeDrilldown';

/** Project list filters from a drill-down link (`?status=delayed`, `?client=…`) and their "Filtered by" chips. */
export function useProjectDrilldown() {
  const { t } = useTranslation();
  const f = useFormat();
  const clientById = useClientById();
  const { search, remove, clear } = useDrilldownSearch(parseProjectsSearch);
  const lookups = useScopeLookups();
  const match = useCallback((p: Project) => matchesProjectSearch(p, search, lookups), [search, lookups]);
  const scopeChips = useScopeChips(search);
  const statusLabel = (s: NonNullable<typeof search.status>) =>
    s === 'active' ? t('drill.activeInstall') : t(`status.${s}`);
  const chips: FilterChip[] = [
    ...(search.status ? [{ key: 'status', label: t('drill.status'), value: statusLabel(search.status) }] : []),
    ...(search.client
      ? [{ key: 'client', label: t('drill.client'), value: f.l(clientById(search.client)?.name) || search.client }]
      : []),
    ...scopeChips
  ];
  const element = <FilterChips chips={chips} onRemove={(key) => remove(key as 'status')} onClear={clear} />;
  return { search, match, chips: element };
}
