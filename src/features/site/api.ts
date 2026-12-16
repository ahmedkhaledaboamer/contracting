import { useMemo } from 'react';
import type { SiteProject } from '../../types/site';
import { dailyReportKeys, equipmentKeys, hseKeys, inspectionKeys } from '../../lib/api/queryKeys';
import { useList } from '../../lib/api/useCommand';
import { businessDay } from '../../utils/periods';
import { siteRepository } from './repository';

/** Hooks of the Site Operations screens: each reads one list of the site API. */

/** Project codes and names; no site write changes them, so nothing refreshes this list. */
const siteProjectsKey = ['site', 'projects'] as const;

/** The projects of the site screens: look one up by id, or offer the open ones (not completed) in a picker. */
export function useSiteProjects() {
  const { data } = useList(siteProjectsKey, siteRepository.listSiteProjects);
  return useMemo(() => {
    const list: SiteProject[] = data ?? [];
    const index = new Map(list.map((p) => [p.id, p]));
    return {
      list,
      open: list.filter((p) => p.open),
      byId: (id: string | undefined) => (id ? index.get(id) : undefined),
      codeOf: (id: string | undefined) => (id ? (index.get(id)?.code ?? id) : '—')
    };
  }, [data]);
}

export const useEquipment = () => useList(equipmentKeys.list({ of: 'register' }), siteRepository.listEquipment);
export const useEquipmentLogs = () => useList(equipmentKeys.list({ of: 'logs' }), siteRepository.listEquipmentLogs);
/** `enabled`: only while the tab is open, and only for the roles that may read the cost. */
export const useEquipmentCosts = (enabled: boolean) =>
  useList(equipmentKeys.list({ of: 'costs' }), siteRepository.equipmentCosts, { enabled });

export const useDailyReports = () => useList(dailyReportKeys.list(), siteRepository.listDailyReports);
export const useIncidents = () => useList(hseKeys.list({ of: 'incidents' }), siteRepository.listIncidents);
export const useToolboxTalks = () => useList(hseKeys.list({ of: 'talks' }), siteRepository.listToolboxTalks);
export const usePermits = () => useList(hseKeys.list({ of: 'permits' }), siteRepository.listPermits);
export const useInspections = () => useList(inspectionKeys.list({ of: 'requests' }), siteRepository.listInspections);
export const useNcrs = () => useList(inspectionKeys.list({ of: 'ncrs' }), siteRepository.listNcrs);

/** Today in Dubai, the business day site records are dated by. */
export const siteToday = () => businessDay(Date.now());
