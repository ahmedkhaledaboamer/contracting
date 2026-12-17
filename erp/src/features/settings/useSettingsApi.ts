import { useQuery } from '@tanstack/react-query';
import { optimistic, useCommand } from '../../lib/api/useCommand';
import { fixedListKeys, salesTargetKeys, templateKeys } from '../../lib/api/queryKeys';
import type { FixedListId, FixedLists, ListItemChanges } from '../../types/settings';
import { mayCall } from '../../lib/accessPolicy';
import { usePermission } from '../../hooks/usePermission';
import { insightsRepository } from '../insights/repository';

/** Fixed lists, templates and targets are changed by the System Administrator, the CEO and the GM. */
export function useCanEditSettings(operation: string): boolean {
  const { role } = usePermission();
  return mayCall(role, 'insights', operation, false);
}

export const useAddListItem = () => useCommand(insightsRepository.addListItem);
export const useUpdateListItem = () =>
  useCommand(insightsRepository.updateListItem, undefined, {
    optimistic: [
      optimistic(
        fixedListKeys.list(),
        (
          current: FixedLists | undefined,
          { list, id, ...changes }: { list: FixedListId; id: string } & ListItemChanges
        ) =>
          current && {
            ...current,
            [list]: current[list].map((item) => (item.id === id ? { ...item, ...changes } : item))
          }
      )
    ]
  });

export const useReorderList = () =>
  useCommand(insightsRepository.reorderList, undefined, {
    optimistic: [
      optimistic(
        fixedListKeys.list(),
        (current: FixedLists | undefined, { list, ids }: { list: FixedListId; ids: string[] }) =>
          current && {
            ...current,
            [list]: ids.flatMap((id) => current[list].filter((item) => item.id === id))
          }
      )
    ]
  });
export const useRemoveListItem = () => useCommand(insightsRepository.removeListItem);

export function useTemplates() {
  return useQuery({
    queryKey: templateKeys.list(),
    queryFn: ({ signal }) => insightsRepository.templates(undefined, signal)
  });
}

export function useTemplateSamples() {
  return useQuery({
    queryKey: templateKeys.list({ samples: true }),
    queryFn: ({ signal }) => insightsRepository.templateSamples(undefined, signal)
  });
}

export const useCreateTemplate = () => useCommand(insightsRepository.createTemplate);
export const useUpdateTemplate = () => useCommand(insightsRepository.updateTemplate);
export const useSendTestTemplate = () => useCommand(insightsRepository.sendTestTemplate);

export function useSalesTargets() {
  return useQuery({
    queryKey: salesTargetKeys.list(),
    queryFn: ({ signal }) => insightsRepository.salesTargets(undefined, signal)
  });
}

export const useSetDefaultTargets = () => useCommand(insightsRepository.setDefaultTargets);
export const useSetEngineerTargets = () => useCommand(insightsRepository.setEngineerTargets);
export const useResetEngineerTargets = () => useCommand(insightsRepository.resetEngineerTargets);
