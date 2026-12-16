import { ApiError, kindForStatus, type FieldErrors } from './errors';
import { noteServerTime, requestContext, toServerTime } from './requestContext';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
  /** Sent with every try of this request. */
  headers?: Record<string, string>;
}

/** App-level behaviour the client calls into, wired once at start-up in `setup.ts`. */
export interface ApiHooks {
  getToken: () => string | null;
  /** ROL-01, ROL-04: what the person works as instead of their main role, sent as X-Acting-As. */
  getActingAs: () => string | null;
  /** Try to refresh the session. Resolve true to retry the request once, false after logging the user out. */
  onUnauthorized: () => Promise<boolean>;
  onForbidden: () => void;
  /**
   * SEC-04: the call needs a recent sign-in (428). Ask for the password again; resolve true to send the call once
   * more, false when the user cancelled.
   */
  onReauthRequired: () => Promise<boolean>;
  /** Whether the signed-in role may read an endpoint. A read it may not make is never sent. */
  mayRead: (domain: string, operation: string) => boolean;
}

interface ErrorBody {
  code?: string;
  message?: string;
  fieldErrors?: FieldErrors;
}

export interface ApiClient {
  request<T>(method: HttpMethod, path: string, options?: RequestOptions): Promise<T>;
  configure(hooks: Partial<ApiHooks>): void;
  mayRead(domain: string, operation: string): boolean;
}

function queryString(query: Record<string, unknown> | undefined): string {
  if (!query) return '';
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null) params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function createApiClient(baseUrl: string, initial: Partial<ApiHooks> = {}): ApiClient {
  const hooks: ApiHooks = {
    getToken: () => null,
    getActingAs: () => null,
    onUnauthorized: async () => false,
    onForbidden: () => undefined,
    onReauthRequired: async () => false,
    mayRead: () => true,
    ...initial
  };

  async function send<T>(
    method: HttpMethod,
    path: string,
    options: RequestOptions,
    canRetry: boolean,
    canReauth = true
  ): Promise<T> {
    const requestId = globalThis.crypto.randomUUID();
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Request-Id': requestId,
      ...options.headers
    };
    const token = hooks.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const actingAs = hooks.getActingAs();
    if (actingAs && !path.startsWith('/auth/')) headers['X-Acting-As'] = actingAs;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}${queryString(options.query)}`, {
        method,
        headers,
        credentials: 'include',
        signal: options.signal,
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
      });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
      throw new ApiError({ kind: 'network', status: 0, message: 'Network request failed', requestId });
    }

    noteServerTime(response.headers.get('X-Server-Time'), Date.now());
    if (response.ok) return (await readJson(response)) as T;

    const mayRefresh = !path.startsWith('/auth/') || path === '/auth/me';
    if (response.status === 401 && canRetry && mayRefresh && (await hooks.onUnauthorized())) {
      return send<T>(method, path, options, false, canReauth);
    }
    if (response.status === 428 && canReauth && (await hooks.onReauthRequired())) {
      return send<T>(method, path, options, canRetry, false);
    }
    if (response.status === 403) hooks.onForbidden();

    const body = ((await readJson(response)) ?? {}) as ErrorBody;
    throw new ApiError({
      kind: kindForStatus(response.status),
      status: response.status,
      message: body.message ?? response.statusText,
      requestId: response.headers.get('X-Request-Id') ?? requestId,
      code: body.code,
      fieldErrors: response.status === 422 ? (body.fieldErrors ?? {}) : undefined
    });
  }

  return {
    request: (method, path, options = {}) => {
      if (method === 'GET') return send(method, path, options, true);
      // T-46: one key for the write, kept when it is sent again after a sign-in refresh.
      const { key, seenAt } = requestContext();
      const headers: Record<string, string> = { 'Idempotency-Key': key ?? globalThis.crypto.randomUUID() };
      if (seenAt) headers['X-Seen-At'] = toServerTime(seenAt);
      return send(method, path, { ...options, headers }, true);
    },
    configure: (next) => {
      Object.assign(hooks, next);
    },
    mayRead: (domain, operation) => hooks.mayRead(domain, operation)
  };
}
