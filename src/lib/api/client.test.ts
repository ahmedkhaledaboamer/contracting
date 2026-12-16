import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import { ApiError } from './errors';

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubFetch(...responses: Response[]) {
  const mock = vi.fn<typeof fetch>();
  responses.forEach((r) => mock.mockResolvedValueOnce(r));
  vi.stubGlobal('fetch', mock);
  return mock;
}

const failure = async (run: Promise<unknown>) => {
  const error = await run.then(
    () => undefined,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

afterEach(() => vi.unstubAllGlobals());

describe('apiClient requests', () => {
  it('sends the base URL, query, auth header and a request id', async () => {
    const fetchMock = stubFetch(json(200, { ok: true }));
    const client = createApiClient('http://api.test', { getToken: () => 'abc' });
    await expect(client.request('GET', '/items', { query: { page: 2, skip: undefined } })).resolves.toEqual({
      ok: true
    });
    const [url, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Record<string, string>;
    expect(url).toBe('http://api.test/items?page=2');
    expect(headers.Authorization).toBe('Bearer abc');
    expect(headers['X-Request-Id']).toMatch(/[0-9a-f-]{36}/);
  });

  it('sends a JSON body', async () => {
    const fetchMock = stubFetch(json(200));
    await createApiClient('http://api.test').request('POST', '/items', { body: { a: 1 } });
    const init = fetchMock.mock.calls[0][1];
    expect(init?.body).toBe('{"a":1}');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('leaves out the auth header without a token', async () => {
    const fetchMock = stubFetch(json(200));
    await createApiClient('http://api.test').request('GET', '/items');
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe('apiClient error mapping', () => {
  it('calls the logout hook on 401 and rejects when it cannot refresh', async () => {
    stubFetch(json(401, { message: 'Expired' }));
    const onUnauthorized = vi.fn(async () => false);
    const error = await failure(createApiClient('http://api.test', { onUnauthorized }).request('GET', '/x'));
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(error.kind).toBe('unauthorized');
  });

  it('retries once after a successful refresh', async () => {
    const fetchMock = stubFetch(json(401), json(200, { ok: true }));
    const client = createApiClient('http://api.test', { onUnauthorized: async () => true });
    await expect(client.request('GET', '/x')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry a second time', async () => {
    const fetchMock = stubFetch(json(401), json(401));
    const client = createApiClient('http://api.test', { onUnauthorized: async () => true });
    await failure(client.request('GET', '/x'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not recursively refresh a failed refresh request', async () => {
    const fetchMock = stubFetch(json(401));
    const onUnauthorized = vi.fn(async () => true);
    await failure(createApiClient('http://api.test', { onUnauthorized }).request('POST', '/auth/refresh'));
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('calls the forbidden hook on 403', async () => {
    stubFetch(json(403));
    const onForbidden = vi.fn();
    const error = await failure(createApiClient('http://api.test', { onForbidden }).request('GET', '/x'));
    expect(onForbidden).toHaveBeenCalledOnce();
    expect(error.kind).toBe('forbidden');
  });

  it('returns field errors on 422', async () => {
    stubFetch(json(422, { message: 'Invalid', fieldErrors: { name: 'validation.required' } }));
    const error = await failure(createApiClient('http://api.test').request('POST', '/x', { body: {} }));
    expect(error.kind).toBe('validation');
    expect(error.fieldErrors).toEqual({ name: 'validation.required' });
  });

  it.each([500, 502, 503])('maps %i to a server error', async (status) => {
    stubFetch(json(status, { message: 'Down' }));
    const error = await failure(createApiClient('http://api.test').request('GET', '/x'));
    expect(error.kind).toBe('server');
    expect(error.status).toBe(status);
    expect(error.requestId).toMatch(/[0-9a-f-]{36}/);
  });

  it.each([
    [404, 'notFound'],
    [409, 'conflict'],
    [418, 'unknown']
  ])('maps %i to %s', async (status, kind) => {
    stubFetch(json(status));
    expect((await failure(createApiClient('http://api.test').request('GET', '/x'))).kind).toBe(kind);
  });

  it('prefers the request id the server reports', async () => {
    stubFetch(new Response('{}', { status: 500, headers: { 'X-Request-Id': 'server-id' } }));
    expect((await failure(createApiClient('http://api.test').request('GET', '/x'))).requestId).toBe('server-id');
  });

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')));
    const error = await failure(createApiClient('http://api.test').request('GET', '/x'));
    expect(error.kind).toBe('network');
    expect(error.status).toBe(0);
  });

  it('passes an aborted request through untouched', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new DOMException('Stop', 'AbortError')));
    await expect(createApiClient('http://api.test').request('GET', '/x')).rejects.toMatchObject({
      name: 'AbortError'
    });
  });
});
