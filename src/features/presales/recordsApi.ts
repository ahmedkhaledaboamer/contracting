import { useQuery } from '@tanstack/react-query';
import { useCommand, useList } from '../../lib/api/useCommand';
import { materialKeys, submittalKeys } from '../../lib/api/queryKeys';
import { presalesRepository } from './repository';

export const useSubmittals = () => useList(submittalKeys.list(), presalesRepository.listSubmittals);
export const useMaterials = () => useList(materialKeys.list(), presalesRepository.listMaterials);

export const useCreateSubmittal = () => useCommand(presalesRepository.createSubmittal);
export const useSetSubmittalStatus = () => useCommand(presalesRepository.setSubmittalStatus);
export const useCreateMaterial = () => useCommand(presalesRepository.createMaterial);
export const useUpdateMaterial = () => useCommand(presalesRepository.updateMaterial);
export const useAddSubmittalFile = () => useCommand(presalesRepository.addSubmittalFile);

/** PRE-02: a catalog item's price changes (roles that see costs). */
export const useMaterialPriceHistory = (id: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...materialKeys.detail(id ?? ''), 'priceHistory'],
    queryFn: ({ signal }) => presalesRepository.materialPriceHistory({ id: id ?? '' }, signal),
    enabled: Boolean(id) && enabled
  });
