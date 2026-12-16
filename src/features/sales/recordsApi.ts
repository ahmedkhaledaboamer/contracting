import { useCommand, useList } from '../../lib/api/useCommand';
import { followUpKeys, partnerKeys, teamKeys } from '../../lib/api/queryKeys';
import { salesRepository } from './repository';

export const usePartners = () => useList(partnerKeys.list(), salesRepository.listPartners);
export const useFollowUps = () => useList(followUpKeys.list(), salesRepository.listFollowUps);
export const useSalesTeam = () => useList(teamKeys.list(), salesRepository.listTeam);

export const useCreatePartner = () => useCommand(salesRepository.createPartner);
export const useSetPartnerStatus = () => useCommand(salesRepository.setPartnerStatus);
export const useUpdatePartner = () => useCommand(salesRepository.updatePartner);
export const useCreateFollowUp = () => useCommand(salesRepository.createFollowUp);
export const useCompleteFollowUps = () => useCommand(salesRepository.completeFollowUps);
export const useSetTarget = () => useCommand(salesRepository.setTarget);
export const useReassignClients = () => useCommand(salesRepository.reassignClients);
