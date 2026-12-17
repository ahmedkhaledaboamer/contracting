import type { QueryKey } from '@tanstack/react-query';
import type { ApiClient, HttpMethod } from './client';
import { ApiError } from './errors';

/** One API operation. The HTTP adapter and the MSW handlers are both generated from it. */
export interface Endpoint<I, O> {
  method: HttpMethod;
  path: string;
  /** Query keys this operation changes. Only meaningful for writes. */
  invalidates: readonly QueryKey[];
  /** Type-only carrier for the input and output. */
  readonly types?: (input: I) => O;
}

export function read<O, I = void>(path: string): Endpoint<I, O> {
  return { method: 'GET', path, invalidates: [] };
}

export function write<O, I = void>(
  method: Exclude<HttpMethod, 'GET'>,
  path: string,
  invalidates: readonly QueryKey[]
): Endpoint<I, O> {
  return { method, path, invalidates };
}

export type RepositoryMethod<I, O> = ((input: I, signal?: AbortSignal) => Promise<O>) & {
  invalidates: readonly QueryKey[];
};

export type Repository<C> = {
  [K in keyof C]: C[K] extends Endpoint<infer I, infer O> ? RepositoryMethod<I, O> : never;
};

/** The shape a mock implementation must satisfy for a contract. */
interface MockContext {
  actorId: string;
}
export type MockImplementation<C> = {
  [K in keyof C]: C[K] extends Endpoint<infer I, infer O> ? (input: I, context: MockContext) => O | Promise<O> : never;
};

const PARAM = /:([A-Za-z]+)/g;

/** Splits an input into the URL (path params) and what remains (query string or JSON body). */
export function resolvePath(path: string, input: unknown): { url: string; rest: Record<string, unknown> } {
  const rest: Record<string, unknown> = { ...(input as Record<string, unknown> | undefined) };
  const url = path.replace(PARAM, (_, name: string) => {
    const value = rest[name];
    delete rest[name];
    return encodeURIComponent(String(value));
  });
  return { url, rest };
}

/**
 * A read the signed-in role may not make (src/lib/accessPolicy.ts) is answered here and never sent. A list is empty:
 * shared lookups ask for every list on every page, and a name from a department the role does not see is just left
 * out. A single record is refused, like the API would.
 */
function refusedRead(operation: string): Promise<unknown> {
  if (/^list([A-Z]|$)/.test(operation)) return Promise.resolve([]);
  return Promise.reject(
    new ApiError({ kind: 'forbidden', status: 403, message: 'common.forbiddenAction', requestId: '' })
  );
}

/**
 * Builds the HTTP adapter for a contract. `domain` is its name in the permission map; a contract without one (sign-in,
 * the customer portal) is not checked. To use a different transport, replace only this function.
 */
export function createRepository<C extends object>(contract: C, client: ApiClient, domain?: string): Repository<C> {
  const entries = Object.entries(contract).map(([name, value]) => {
    const endpoint = value as Endpoint<unknown, unknown>;
    const call = (input: unknown, signal?: AbortSignal) => {
      const isRead = endpoint.method === 'GET';
      if (isRead && domain && !client.mayRead(domain, name)) return refusedRead(name);
      const { url, rest } = resolvePath(endpoint.path, input);
      return client.request(endpoint.method, url, {
        signal,
        query: isRead ? rest : undefined,
        body: isRead ? undefined : rest
      });
    };
    return [name, Object.assign(call, { invalidates: endpoint.invalidates })];
  });
  return Object.fromEntries(entries) as Repository<C>;
}
