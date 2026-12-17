import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from './client';
import { createRepository, read, resolvePath, write } from './contract';
import { projectKeys } from './queryKeys';

describe('resolvePath', () => {
  it('fills path params and returns the rest', () => {
    expect(resolvePath('/projects/:id/phases/:phaseId', { id: 'p 1', phaseId: 'a', days: 3 })).toEqual({
      url: '/projects/p%201/phases/a',
      rest: { days: 3 }
    });
  });
});

describe('createRepository', () => {
  const contract = {
    get: read<{ id: string }, { id: string; expand: string }>('/items/:id'),
    listAll: read<string[]>('/items'),
    save: write<null, { id: string; name: string }>('PATCH', '/items/:id', [projectKeys.all])
  };

  function setup(mayRead: ApiClient['mayRead'] = () => true) {
    const request = vi.fn().mockResolvedValue(null);
    const client: ApiClient = { request, configure: vi.fn(), mayRead };
    return { request, repository: createRepository(contract, client, 'items') };
  }

  it('sends the remaining input as the query of a read', async () => {
    const { request, repository } = setup();
    const signal = new AbortController().signal;
    await repository.get({ id: '1', expand: 'all' }, signal);
    expect(request).toHaveBeenCalledWith('GET', '/items/1', { signal, query: { expand: 'all' }, body: undefined });
  });

  it('sends the remaining input as the body of a write', async () => {
    const { request, repository } = setup();
    await repository.save({ id: '1', name: 'A' });
    expect(request).toHaveBeenCalledWith('PATCH', '/items/1', {
      signal: undefined,
      query: undefined,
      body: { name: 'A' }
    });
  });

  it('never sends a read the role may not make: a list is empty, a record is refused', async () => {
    const { request, repository } = setup((domain, operation) => `${domain}.${operation}` === 'items.save');
    await expect(repository.listAll()).resolves.toEqual([]);
    await expect(repository.get({ id: '1', expand: 'all' })).rejects.toMatchObject({ status: 403 });
    expect(request).not.toHaveBeenCalled();
    await repository.save({ id: '1', name: 'A' });
    expect(request).toHaveBeenCalledOnce();
  });

  it('carries the keys a write invalidates', () => {
    expect(setup().repository.save.invalidates).toEqual([projectKeys.all]);
  });
});
