import { useEffect, useId, useRef } from 'react';
import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey
} from '@tanstack/react-query';
import type { RepositoryMethod } from './contract';
import { isApiError } from './errors';
import { withRequestContext } from './requestContext';

/** Applies a change to one cached query immediately; it rolls back if the request fails. */
export interface OptimisticUpdate<V, T = never> {
  key: QueryKey;
  update: (current: T, input: V) => T;
}

interface CommandOptions<V> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each entry has its own cached type.
  optimistic?: OptimisticUpdate<V, any>[];
  /**
   * T-46: the record open for editing (its id). The save says when the list it came from was read, and the server
   * refuses if someone else changed the record since (`common.staleRecord`).
   */
  editing?: string | null;
}

/** Typed helper so `update` sees the cached value's real type. */
export function optimistic<T, V>(key: QueryKey, update: (current: T, input: V) => T): OptimisticUpdate<V, T> {
  return { key, update };
}

/**
 * Runs a repository write and refreshes only the queries that write declares in its contract.
 * `toInput` maps what the screen has into the request; it is optional when they already match.
 *
 * `pendingInputs` lists the values of every call still in flight, so a row can show its own spinner:
 * `loading={approve.pendingInputs.some((ids) => ids.includes(row.id))}`. Prefer it over `isPending` for buttons
 * repeated per row, because `isPending` is true for every row while any call runs, and only follows the latest call.
 *
 * T-46: a save tried again after the connection was lost carries the same key, so the server does it once.
 */
export function useCommand<I, O, V = I>(
  method: RepositoryMethod<I, O>,
  toInput?: (value: V) => I,
  options: CommandOptions<V> = {}
) {
  const queryClient = useQueryClient();
  const updates = options.optimistic ?? [];
  const mutationKey = ['command', useId()];
  const { editing } = options;
  const seenAt = useRef<number | undefined>(undefined);
  const lost = useRef<{ input: string; key: string } | null>(null);
  useEffect(() => {
    seenAt.current = editing ? oldestRead(queryClient, method.invalidates[0]) : undefined;
  }, [editing, queryClient, method]);
  const pendingInputs = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (mutation) => mutation.state.variables as V
  });

  const mutation = useMutation({
    mutationKey,
    mutationFn: async (value: V) => {
      const input = toInput ? toInput(value) : (value as unknown as I);
      const sent = JSON.stringify(input) ?? '';
      const key = lost.current?.input === sent ? lost.current.key : globalThis.crypto.randomUUID();
      lost.current = null;
      try {
        return await withRequestContext({ key, seenAt: seenAt.current }, () => method(input));
      } catch (error) {
        // No answer arrived: the server may have done it, so the same save keeps its key.
        if (isApiError(error) && error.kind === 'network') lost.current = { input: sent, key };
        throw error;
      }
    },
    onMutate: async (value: V) => {
      await Promise.all(updates.map((u) => queryClient.cancelQueries({ queryKey: u.key })));
      const snapshots = updates.map((u) => [u.key, queryClient.getQueryData(u.key)] as const);
      updates.forEach((u) => {
        queryClient.setQueryData(u.key, (current: unknown) =>
          current === undefined ? current : u.update(current, value)
        );
      });
      return { snapshots };
    },
    onError: (_error, _value, context) => {
      context?.snapshots.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => Promise.all(method.invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
  });
  /*
   * The callbacks given to `mutate` run when the request settles, even if the component has unmounted meanwhile.
   * React Query drops per-call callbacks of an unmounted observer, so a success toast vanished whenever saving
   * remounted the form (e.g. a form keyed by the saved settings) or closed the dialog that held it.
   */
  const mutate = (value: V, callbacks: CommandCallbacks<O, V> = {}) => {
    mutation.mutateAsync(value).then(
      (data) => {
        callbacks.onSuccess?.(data, value);
        callbacks.onSettled?.(data, null, value);
      },
      (error: Error) => {
        callbacks.onError?.(error, value);
        callbacks.onSettled?.(undefined, error, value);
      }
    );
  };
  return { ...mutation, mutate, pendingInputs };
}

/** When the data on screen was read: the oldest of the lists showing it. */
function oldestRead(queryClient: QueryClient, key: QueryKey | undefined): number | undefined {
  if (!key) return undefined;
  const reads = queryClient
    .getQueryCache()
    .findAll({ queryKey: key, type: 'active' })
    .map((q) => q.state.dataUpdatedAt)
    .filter((at) => at > 0);
  return reads.length ? Math.min(...reads) : undefined;
}

/** Callbacks for one `mutate` call; they run even if the caller has unmounted by the time the request ends. */
export interface CommandCallbacks<O, V> {
  onSuccess?: (data: O, value: V) => unknown;
  onError?: (error: Error, value: V) => unknown;
  onSettled?: (data: O | undefined, error: Error | null, value: V) => unknown;
}

/** Reads a list from a repository method that takes no input. */
export function useList<T>(queryKey: QueryKey, method: RepositoryMethod<void, T>, { enabled = true } = {}) {
  return useQuery({ queryKey, queryFn: ({ signal }) => method(undefined, signal), enabled });
}
