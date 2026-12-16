import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { usePermission } from '../../hooks/usePermission';
import { mayCall } from '../../lib/accessPolicy';
import type { CreditStatus } from '../finance/creditControl';
import { useAppSelector } from '../../store';
import type { PayrollLine } from '../../utils/finance';
import { useList } from '../../lib/api/useCommand';
import {
  amcKeys,
  assetKeys,
  attendanceKeys,
  billKeys,
  candidateKeys,
  deviceKeys,
  serviceCostKeys,
  servicePartKeys,
  documentKeys,
  employeeKeys,
  evaluationKeys,
  figuresKeys,
  invoiceKeys,
  leaveKeys,
  paymentKeys,
  payrollKeys,
  pettyKeys,
  preventiveKeys,
  profileKeys,
  ticketKeys,
  trainingKeys,
  advanceKeys,
  claimKeys
} from '../../lib/api/queryKeys';
import { financeRepository } from '../finance/repository';
import { hrRepository } from '../hr/repository';
import { insightsRepository } from '../insights/repository';
import { serviceRepository } from '../service/repository';

export const useInvoices = () => useList(invoiceKeys.list(), financeRepository.listInvoices);
export const useBillableTerms = () => useList(invoiceKeys.list({ billable: true }), financeRepository.billableTerms);
/** FIN-03-EXT-01: a project's BOQ lines, billed and left to bill. */
export const useBoqBilling = (projectId: string | undefined) =>
  useQuery({
    queryKey: invoiceKeys.list({ boqBilling: projectId }),
    queryFn: ({ signal }) => financeRepository.boqBillingStatus({ id: projectId ?? '' }, signal),
    enabled: Boolean(projectId)
  });
/** ACC-07: each customer's credit position (only fetched for roles that may read it). */
export const useCreditControl = (enabled = true) =>
  useList(invoiceKeys.list({ credit: true }), financeRepository.creditControl, { enabled });
/** ACC-07: every customer's credit position, by client id (empty for roles that may not read it). */
export function useCreditByClient(): Map<string, CreditStatus> {
  const { role } = usePermission();
  const { data } = useCreditControl(mayCall(role, 'finance', 'creditControl', true));
  return useMemo(() => new Map((data ?? []).map((c) => [c.clientId, c])), [data]);
}
/** ACC-07: the doubtful-debt provision. */
export const useProvisions = (enabled = true) =>
  useList(invoiceKeys.list({ provisions: true }), financeRepository.listProvisions, { enabled });
export const usePayments = () => useList(paymentKeys.list(), financeRepository.listPayments);
export const useBills = () => useList(billKeys.list(), financeRepository.listBills);
export const usePetty = () => useList(pettyKeys.list(), financeRepository.listPetty);
export const useAdvances = () => useList(advanceKeys.list(), financeRepository.listAdvances);
export const useClaims = () => useList(claimKeys.list(), financeRepository.listClaims);
export const usePayrollRuns = () => useList(payrollKeys.list(), financeRepository.listPayroll);
export const useEmployees = () => useList(employeeKeys.list(), hrRepository.listEmployees);
export const useProfiles = () => useList(profileKeys.list(), hrRepository.listProfiles);
export const useAttendance = () => useList(attendanceKeys.list(), hrRepository.listAttendance);
export const useLeave = () => useList(leaveKeys.list(), hrRepository.listLeave);
export const useCandidates = () => useList(candidateKeys.list(), hrRepository.listCandidates);
export const useEvaluations = () => useList(evaluationKeys.list(), hrRepository.listEvaluations);
export const useEmployeeDocs = () => useList(documentKeys.list(), hrRepository.listDocuments);
export const useTraining = () => useList(trainingKeys.list(), hrRepository.listTraining);
export const useAssets = () => useList(assetKeys.list(), hrRepository.listAssets);
/** Payroll cost per month and department (totals only). */
export const usePayrollCost = () => useList(payrollKeys.list({ cost: true }), hrRepository.payrollCost);
export const useTickets = () => useList(ticketKeys.list(), serviceRepository.listTickets);
export const useTechnicianSuggestions = () =>
  useList(ticketKeys.list({ suggestions: true }), serviceRepository.suggestions);
export const useAmc = () => useList(amcKeys.list(), serviceRepository.listAmc);
export const useAmcReady = () => useList(amcKeys.list({ ready: true }), serviceRepository.listAmcReady);
export const useVisits = () => useList(preventiveKeys.list(), serviceRepository.listPreventive);
export const useDevices = () => useList(deviceKeys.list(), serviceRepository.listDevices);
export const useServiceParts = ({ enabled = true } = {}) =>
  useList(servicePartKeys.list(), serviceRepository.listParts, { enabled });
export const useServiceCosts = ({ enabled = true } = {}) =>
  useList(serviceCostKeys.list(), serviceRepository.listCosts, { enabled });

/** Company figures for the branch selected in the top bar. */
export function useCompanyFigures() {
  const branch = useAppSelector((s) => s.filters.branch);
  return useQuery({
    queryKey: figuresKeys.list({ branch }),
    queryFn: ({ signal }) => insightsRepository.figures({ branch }, signal)
  });
}

const noLines: PayrollLine[] = [];

/** The lines of one payroll run. */
export function usePayrollLines(runId: string | undefined): PayrollLine[] {
  const { data } = useQuery({
    queryKey: payrollKeys.detail(runId ?? ''),
    enabled: Boolean(runId),
    queryFn: ({ signal }) => financeRepository.payrollLines({ runId: runId ?? '' }, signal)
  });
  return data ?? noLines;
}
