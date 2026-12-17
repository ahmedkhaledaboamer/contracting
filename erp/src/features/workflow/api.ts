import { useQuery } from '@tanstack/react-query';
import { useCommand, useList } from '../../lib/api/useCommand';
import { workflowKeys } from '../../lib/api/queryKeys';
import { workflowRepository } from './repository';

export const useWorkflowCases = () => useList(workflowKeys.list(), workflowRepository.listCases);

export function useCaseFacts(id: string) {
  return useQuery({
    queryKey: workflowKeys.detail(id),
    queryFn: ({ signal }) => workflowRepository.getFacts({ id }, signal)
  });
}

/** Completes the current step, creating the next department's record. */
export function useAdvanceStep() {
  return useCommand(workflowRepository.advance, ({ caseId }: { caseId: string }) => ({ id: caseId }));
}
