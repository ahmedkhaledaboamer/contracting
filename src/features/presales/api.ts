import { useQuery } from '@tanstack/react-query';
import type { BoqDocument } from '../../data/boq';
import { useCommand } from '../../lib/api/useCommand';
import { boqKeys } from '../../lib/api/queryKeys';
import { presalesRepository } from './repository';

export function useBoqDocument(code: string | undefined) {
  return useQuery({
    queryKey: boqKeys.detail(code ?? ''),
    enabled: Boolean(code),
    queryFn: ({ signal }) => presalesRepository.getBoq({ code: code ?? '' }, signal)
  });
}

export function useSaveBoq() {
  return useCommand(presalesRepository.saveBoq, (doc: BoqDocument) => ({ code: doc.code, doc }));
}
