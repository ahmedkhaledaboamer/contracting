import { useList } from '../../lib/api/useCommand';
import {
  approvalKeys,
  boqKeys,
  contractKeys,
  handoffKeys,
  leadKeys,
  quotationKeys,
  surveyKeys
} from '../../lib/api/queryKeys';
import { presalesRepository } from '../presales/repository';
import { salesRepository } from '../sales/repository';

export const useLeads = () => useList(leadKeys.list(), salesRepository.listLeads);
export const useSurveys = () => useList(surveyKeys.list(), presalesRepository.listSurveys);
export const useBoqs = () => useList(boqKeys.list(), presalesRepository.listBoqs);
export const useQuotations = () => useList(quotationKeys.list(), salesRepository.listQuotations);
export const useApprovals = () => useList(approvalKeys.list(), salesRepository.listApprovals);
export const useContracts = () => useList(contractKeys.list(), salesRepository.listContracts);
/** The feed Phase 2 reads: one record per converted contract, with BOQ lines and payment terms. */
export const useProjectHandoffs = () => useList(handoffKeys.list(), salesRepository.listHandoffs);
