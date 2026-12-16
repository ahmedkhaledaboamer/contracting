export type ApiErrorKind =
  'unauthorized' | 'forbidden' | 'notFound' | 'conflict' | 'validation' | 'server' | 'network' | 'unknown';

/** Field name to i18n key or message, as returned by a 422 response. */
export type FieldErrors = Record<string, string>;

export interface ApiErrorInit {
  kind: ApiErrorKind;
  status: number;
  message: string;
  requestId: string;
  code?: string;
  fieldErrors?: FieldErrors;
}

/** The single error type every repository call rejects with. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly requestId: string;
  readonly code?: string;
  readonly fieldErrors?: FieldErrors;

  constructor({ kind, status, message, requestId, code, fieldErrors }: ApiErrorInit) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.requestId = requestId;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 409) return 'conflict';
  if (status === 422) return 'validation';
  if (status >= 500) return 'server';
  return 'unknown';
}
