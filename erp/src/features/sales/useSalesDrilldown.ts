import { useTranslation } from 'react-i18next';
import { useDrilldownSearch } from '../../hooks/useDrilldownSearch';
import { useEmployeeById } from '../../hooks/useLookups';
import { useFormat } from '../../lib/format';
import type { SalesListSearch, SearchInput } from '../../lib/drilldownSearch';
import type { FilterChip } from '../../components/ui/FilterChips';

/** Status, owner and single-record filters from a drill-down link, with their chips. */
export function useSalesDrilldown<S extends string>(parse: (s: SearchInput) => SalesListSearch<S>) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const drill = useDrilldownSearch(parse);
  const { status, owner, code } = drill.search;
  const chips: FilterChip[] = [
    ...(code ? [{ key: 'code', label: t('drill.record'), value: code }] : []),
    ...(status ? [{ key: 'status', label: t('drill.status'), value: t(`status.${status}`) }] : []),
    ...(owner ? [{ key: 'owner', label: t('drill.owner'), value: f.l(employeeById(owner)?.name) || owner }] : [])
  ];
  return { ...drill, chips };
}
