import { useCallback, useMemo } from 'react';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import type { RepositoryMethod } from '../lib/api/contract';
import { campaignKeys, clientKeys, employeeKeys, projectKeys, supplierKeys, warehouseKeys } from '../lib/api/queryKeys';
import { clientsRepository } from '../features/clients/repository';
import { hrRepository } from '../features/hr/repository';
import { marketingRepository } from '../features/marketing/repository';
import { procurementRepository } from '../features/procurement/repository';
import { projectsRepository } from '../features/projects/repository';
import { storeRepository } from '../features/store/repository';
import type { SettingsBundle } from '../features/insights/repository';
import {
  defaultAutomation,
  defaultLeadScoring,
  defaultProjectTemplates,
  defaultFeatures,
  defaultFinance,
  defaultHolidays,
  defaultPaymentSchedule,
  UAE_WORKING_DAYS,
  type FeatureId
} from '../config/settingsDefaults';

import {
  amcKeys,
  dealKeys,
  inventoryKeys,
  invoiceKeys,
  materialKeys,
  materialRequestKeys,
  partnerKeys,
  paymentKeys,
  profileKeys,
  purchaseOrderKeys,
  purchaseRequestKeys,
  quotationKeys,
  settingsKeys,
  teamKeys,
  teamStructureKeys,
  ticketKeys,
  workflowKeys
} from '../lib/api/queryKeys';
import { financeRepository } from '../features/finance/repository';
import { insightsRepository } from '../features/insights/repository';
import { presalesRepository } from '../features/presales/repository';
import { salesRepository } from '../features/sales/repository';
import { serviceRepository } from '../features/service/repository';
import { workflowRepository } from '../features/workflow/repository';
import { useFixedList } from './useFixedLists';

type ById<T> = Partial<Record<string, T>>;

function indexById<T extends { id: string }>(rows: T[]): ById<T> {
  return Object.fromEntries(rows.map((row) => [row.id, row]));
}

/**
 * A lookup by id built from the same query as the full list, so a table with many rows makes one request.
 * The result is undefined while the list loads or when the id is unknown, so callers must handle it.
 */
function useLookup<T extends { id: string }>(queryKey: QueryKey, method: RepositoryMethod<void, T[]>) {
  const { data } = useQuery({
    queryKey,
    queryFn: ({ signal }) => method(undefined, signal),
    select: indexById<T>
  });
  return useCallback((id: string | undefined): T | undefined => (id ? data?.[id] : undefined), [data]);
}

export const useClientById = () => useLookup(clientKeys.list(), clientsRepository.list);
export const useEmployeeById = () => useLookup(employeeKeys.list(), hrRepository.listEmployees);
export const useProjectById = () => useLookup(projectKeys.list(), projectsRepository.list);
export const useSupplierById = () => useLookup(supplierKeys.list(), procurementRepository.listSuppliers);
export const useWarehouseById = () => useLookup(warehouseKeys.list(), storeRepository.listWarehouses);
export const useCampaignById = () => useLookup(campaignKeys.list(), marketingRepository.listCampaigns);

const NONE: never[] = [];

/** A list from a repository, with one stable empty array while it loads. */
function useRows<T>(queryKey: QueryKey, method: RepositoryMethod<void, T[]>, enabled = true): T[] {
  const { data } = useQuery({ queryKey, enabled, queryFn: ({ signal }) => method(undefined, signal) });
  return data ?? (NONE as T[]);
}

export const useClientList = () => useRows(clientKeys.list(), clientsRepository.list);
export const useEmployeeList = () => useRows(employeeKeys.list(), hrRepository.listEmployees);
export const useProjectList = () => useRows(projectKeys.list(), projectsRepository.list);
export const useSupplierList = () => useRows(supplierKeys.list(), procurementRepository.listSuppliers);
export const useWarehouseList = () => useRows(warehouseKeys.list(), storeRepository.listWarehouses);
/** The warehouses that still take stock. */
export function useOpenWarehouses() {
  const all = useWarehouseList();
  return useMemo(() => all.filter((w) => w.active !== false), [all]);
}
export const useCampaignList = () => useRows(campaignKeys.list(), marketingRepository.listCampaigns);

/** Project code for an id, or a dash while projects load. */
export function useProjectCode() {
  const projectById = useProjectById();
  return useCallback((id: string | undefined) => projectById(id)?.code ?? '—', [projectById]);
}

export const useSalesEngineerList = () => useRows(teamKeys.list(), salesRepository.listTeam);
export const useDealList = () => useRows(dealKeys.list(), salesRepository.listDeals);
export const useQuotationList = () => useRows(quotationKeys.list(), salesRepository.listQuotations);
export const usePartnerList = () => useRows(partnerKeys.list(), salesRepository.listPartners);
/** `enabled: false` skips the request, for a dialog that is closed or a role that cannot read stock. */
export const useInventoryList = (enabled = true) =>
  useRows(inventoryKeys.list(), storeRepository.listInventory, enabled);
export const usePurchaseOrderList = () => useRows(purchaseOrderKeys.list(), procurementRepository.listPurchaseOrders);
export const useMaterialRequestList = () =>
  useRows(materialRequestKeys.list(), procurementRepository.listMaterialRequests);
export const usePurchaseRequestList = () =>
  useRows(purchaseRequestKeys.list(), procurementRepository.listPurchaseRequests);
export const useWorkflowCaseList = () => useRows(workflowKeys.list(), workflowRepository.listCases);
export const useCatalogList = () => useRows(materialKeys.list(), presalesRepository.listMaterials);
export const useInvoiceList = () => useRows(invoiceKeys.list(), financeRepository.listInvoices);
export const usePaymentList = () => useRows(paymentKeys.list(), financeRepository.listPayments);
export const useTicketList = () => useRows(ticketKeys.list(), serviceRepository.listTickets);
export const useAmcList = () => useRows(amcKeys.list(), serviceRepository.listAmc);

function indexByEmployee<T extends { employeeId: string }>(rows: T[]): Partial<Record<string, T>> {
  return Object.fromEntries(rows.map((row) => [row.employeeId, row]));
}

/** HR profile of an employee, from the profiles list. */
export function useProfileOf() {
  const { data } = useQuery({
    queryKey: profileKeys.list(),
    queryFn: ({ signal }) => hrRepository.listProfiles(undefined, signal),
    select: indexByEmployee
  });
  return useCallback((employeeId: string) => data?.[employeeId], [data]);
}

type Teams = Awaited<ReturnType<typeof hrRepository.teams>>;

/** Every role present and empty, so screens can read any role before the teams load or if they fail. */
export const noTeams: Teams = {
  teamByRole: {
    technicalManager: [],
    projectEngineer: [],
    siteSupervisor: [],
    installation: [],
    programming: [],
    testing: [],
    qc: [],
    documentation: []
  },
  fieldTeam: [],
  maintenanceTeam: [],
  skills: {}
};

/** Technical roles, field crew and maintenance team, with their certified systems. */
export function useTeams() {
  const { data } = useQuery({
    queryKey: teamStructureKeys.list(),
    queryFn: ({ signal }) => hrRepository.teams(undefined, signal)
  });
  return data ?? noTeams;
}

const noSettings: SettingsBundle = {
  sequences: [],
  taxRates: [],
  appSettings: {
    allowMixedProjects: false,
    businessHours: { start: 8, end: 17, weekdays: UAE_WORKING_DAYS },
    slaHours: { critical: 1, high: 4, medium: 9, low: 9 },
    holidays: defaultHolidays,
    amcVisitsPerYear: 4
  },
  paymentSchedule: defaultPaymentSchedule,
  automation: defaultAutomation,
  finance: defaultFinance,
  cashAccounts: [],
  features: defaultFeatures,
  leadScoring: defaultLeadScoring,
  projectTemplates: defaultProjectTemplates
};

/** Document numbering, tax rates and the application, approval, automation and finance settings. */
export function useSettings() {
  const { data } = useQuery({
    queryKey: settingsKeys.list(),
    queryFn: ({ signal }) => insightsRepository.settings(undefined, signal)
  });
  return data ?? noSettings;
}

/**
 * Whether a feature of Settings › Features is on. Off while the settings load: every one of them is off by default
 * (the approved requirements keep them out until the client decides).
 */
export function useFeature(id: FeatureId): boolean {
  return useSettings().features?.[id] ?? false;
}

/** Employees in the maintenance team, in the order HR lists them. */
export function useMaintenanceTeam() {
  const { maintenanceTeam } = useTeams();
  const employeeById = useEmployeeById();
  return useMemo(
    () =>
      maintenanceTeam.flatMap((id) => {
        const e = employeeById(id);
        return e ? [e] : [];
      }),
    [maintenanceTeam, employeeById]
  );
}

/** Material request code for an id, or a dash while they load. */
export function useMaterialRequestCode() {
  const rows = useMaterialRequestList();
  return useCallback((id: string) => rows.find((m) => m.id === id)?.code ?? '—', [rows]);
}

/** Employees of one department. */
export function useDepartmentStaff(dept: string) {
  const employees = useEmployeeList();
  return useMemo(() => employees.filter((e) => e.dept === dept), [employees, dept]);
}

/** Employee name in the current language, or an empty string while staff load. */
export function useEmployeeName() {
  const employeeById = useEmployeeById();
  return useCallback(
    (id: string, l: (v: { en: string; ar: string } | undefined) => string) => l(employeeById(id)?.name),
    [employeeById]
  );
}

/** The marketing channels in use, from the campaign list. */
/**
 * Campaign channels: the active lead sources from Settings › Fixed lists, in their order, then any other channel
 * still on a campaign (so an old campaign keeps showing and saving its channel).
 */
export function useCampaignChannels() {
  const campaigns = useCampaignList();
  const sources = useFixedList('leadSources');
  return useMemo(() => {
    const channels = new Map(sources.filter((s) => s.active).map((s) => [s.label.en, s.label]));
    campaigns.forEach((c) => {
      if (!channels.has(c.channel.en)) channels.set(c.channel.en, c.channel);
    });
    return Array.from(channels.values());
  }, [campaigns, sources]);
}
