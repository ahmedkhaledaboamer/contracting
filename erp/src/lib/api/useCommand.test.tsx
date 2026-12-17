import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RepositoryMethod } from './contract';
import { dealKeys, leadKeys, projectKeys } from './queryKeys';
import { optimistic, useCommand } from './useCommand';

interface Row {
  id: string;
  stage: string;
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

const method = <I, O>(run: (input: I) => Promise<O>, invalidates: RepositoryMethod<I, O>['invalidates'] = []) =>
  Object.assign(run, { invalidates }) as RepositoryMethod<I, O>;

const move = (rows: Row[], { id, stage }: Row) => rows.map((r) => (r.id === id ? { ...r, stage } : r));

describe('query keys', () => {
  it('keeps every entry of a resource under its all key', () => {
    expect(dealKeys.list({ page: 1 }).slice(0, 2)).toEqual([...dealKeys.all]);
    expect(projectKeys.detail('p1')).toEqual(['projects', 'projects', 'detail', 'p1']);
  });
});

describe('useCommand', () => {
  it('maps the screen value to the request', async () => {
    const { wrapper } = setup();
    const run = vi.fn<(input: { id: string }) => Promise<null>>(async () => null);
    const { result } = renderHook(() => useCommand(method(run), (id: string) => ({ id })), { wrapper });
    await act(() => result.current.mutateAsync('a'));
    expect(run).toHaveBeenCalledWith({ id: 'a' });
  });

  it('refreshes only the keys the write declares', async () => {
    const { client, wrapper } = setup();
    client.setQueryData(dealKeys.list(), []);
    client.setQueryData(leadKeys.list(), []);
    const { result } = renderHook(() => useCommand(method(async () => null, [dealKeys.all])), { wrapper });
    await act(() => result.current.mutateAsync(undefined));
    expect(client.getQueryState(dealKeys.list())?.isInvalidated).toBe(true);
    expect(client.getQueryState(leadKeys.list())?.isInvalidated).toBe(false);
  });

  it('applies an optimistic update before the server answers', async () => {
    const { client, wrapper } = setup();
    client.setQueryData<Row[]>(dealKeys.list(), [{ id: 'a', stage: 'new' }]);
    let finish = () => {};
    const pending = new Promise<null>((resolve) => {
      finish = () => resolve(null);
    });
    const { result } = renderHook(
      () =>
        useCommand(
          method(() => pending),
          undefined,
          { optimistic: [optimistic(dealKeys.list(), move)] }
        ),
      { wrapper }
    );
    act(() => result.current.mutate({ id: 'a', stage: 'won' }));
    await waitFor(() => expect(client.getQueryData(dealKeys.list())).toEqual([{ id: 'a', stage: 'won' }]));
    finish();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('rolls back when the server refuses', async () => {
    const { client, wrapper } = setup();
    client.setQueryData<Row[]>(dealKeys.list(), [{ id: 'a', stage: 'new' }]);
    const refuse = method<Row, null>(async () => {
      throw new Error('Refused');
    });
    const { result } = renderHook(
      () => useCommand(refuse, undefined, { optimistic: [optimistic(dealKeys.list(), move)] }),
      { wrapper }
    );
    act(() => result.current.mutate({ id: 'a', stage: 'won' }));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(client.getQueryData(dealKeys.list())).toEqual([{ id: 'a', stage: 'new' }]);
  });

  it('leaves an unloaded list alone', async () => {
    const { client, wrapper } = setup();
    const { result } = renderHook(
      () =>
        useCommand(
          method<Row, null>(async () => null),
          undefined,
          { optimistic: [optimistic(dealKeys.list(), move)] }
        ),
      { wrapper }
    );
    await act(() => result.current.mutateAsync({ id: 'a', stage: 'won' }));
    expect(client.getQueryData(dealKeys.list())).toBeUndefined();
  });

  it('reports the input of each call in flight, so only those rows show a spinner', async () => {
    const { wrapper } = setup();
    const gates: Record<string, () => void> = {};
    const run = (input: { ids: string[] }) =>
      new Promise<null>((resolve) => {
        gates[input.ids.join()] = () => resolve(null);
      });
    const { result } = renderHook(() => useCommand(method(run), (ids: string[]) => ({ ids })), { wrapper });

    let first!: Promise<null>;
    let second!: Promise<null>;
    act(() => {
      first = result.current.mutateAsync(['a']);
    });
    await waitFor(() => expect(result.current.pendingInputs).toEqual([['a']]));
    act(() => {
      second = result.current.mutateAsync(['b']);
    });
    await waitFor(() => expect(result.current.pendingInputs).toEqual([['a'], ['b']]));

    await act(async () => {
      gates.a();
      await first;
    });
    await waitFor(() => expect(result.current.pendingInputs).toEqual([['b']]));

    await act(async () => {
      gates.b();
      await second;
    });
    await waitFor(() => expect(result.current.pendingInputs).toEqual([]));
  });

  it('keeps calls from two commands apart', async () => {
    const { wrapper } = setup();
    const never = () => new Promise<null>(() => undefined);
    const { result } = renderHook(() => ({ approve: useCommand(method(never)), reject: useCommand(method(never)) }), {
      wrapper
    });
    act(() => {
      void result.current.approve.mutateAsync(undefined);
    });
    await waitFor(() => expect(result.current.approve.pendingInputs).toHaveLength(1));
    expect(result.current.reject.pendingInputs).toEqual([]);
  });
});
