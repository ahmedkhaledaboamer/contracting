import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAppSelector } from '../store';
import type { DealStage, L } from '../types/domain';
import type { FixedListId, FixedLists, ListItem, StageKind } from '../types/settings';
import { defaultFixedLists } from '../config/fixedLists';
import { fixedListKeys } from '../lib/api/queryKeys';
import { insightsRepository } from '../features/insights/repository';
import { pickable } from '../features/settings/listsEngine';

const shipped = defaultFixedLists();

/** Every fixed list as set in Settings › Fixed lists; the shipped lists while they load. */
export function useFixedLists(): FixedLists {
  const { data } = useQuery({
    queryKey: fixedListKeys.list(),
    queryFn: ({ signal }) => insightsRepository.fixedLists(undefined, signal),
    staleTime: 60_000
  });
  return data ?? shipped;
}

export const useFixedList = (id: FixedListId): ListItem[] => useFixedLists()[id];

/**
 * Options for a picker: active items in list order, plus `current` when it was deactivated since (old records keep
 * their value). `value` is the item id unless `valueOf` says otherwise.
 */
export function useListOptions(
  id: FixedListId,
  current?: string | null,
  valueOf: (item: ListItem) => string = (item) => item.id
) {
  const items = useFixedList(id);
  const lang = useAppSelector((s) => s.ui.language);
  return useMemo(
    () =>
      pickable(items, current ? (items.find((i) => valueOf(i) === current)?.id ?? current) : current).map((item) => ({
        value: valueOf(item),
        label: item.label[lang]
      })),
    // valueOf is a stable mapping chosen by the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, current, lang]
  );
}

/** The current name of a list item by id; `fallback` (or the id) when the list doesn't have it. */
export function useListLabel(id: FixedListId) {
  const items = useFixedList(id);
  const lang = useAppSelector((s) => s.ui.language);
  return useCallback(
    (value: string | undefined, fallback?: L | string): string => {
      const item = items.find((i) => i.id === value);
      if (item) return item.label[lang];
      if (fallback && typeof fallback === 'object') return fallback[lang];
      return fallback ?? value ?? '';
    },
    [items, lang]
  );
}

export interface PipelineStage {
  id: DealStage;
  label: L;
  color: string;
  probability: number;
  active: boolean;
  kind: StageKind;
}

/** Pipeline stages in the order, names, colours and probabilities set in Settings › Fixed lists. */
export function usePipelineStages(): PipelineStage[] {
  const items = useFixedList('pipelineStages');
  return useMemo(
    () =>
      items.map((s) => ({
        id: s.id as DealStage,
        label: s.label,
        color: s.color ?? '#94a3b8',
        probability: s.probability ?? 0,
        active: s.active,
        kind: s.kind ?? 'open'
      })),
    [items]
  );
}

export function useStageById(): Record<DealStage, PipelineStage> {
  const stages = usePipelineStages();
  return useMemo(() => Object.fromEntries(stages.map((s) => [s.id, s])) as Record<DealStage, PipelineStage>, [stages]);
}
