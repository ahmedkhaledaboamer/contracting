/** T-46: what one write says about itself, so the server can refuse a repeat or a change over someone else's. */
export interface RequestContext {
  /** Idempotency-Key: the same key sent twice is done once. A new one is made when it is left out. */
  key?: string;
  /** When the record being changed was read (epoch ms): the server refuses if it changed since. */
  seenAt?: number;
}

let current: RequestContext = {};
let offset = 0;

/** Runs `call` with this context; it applies to the requests `call` starts before it returns. */
export function withRequestContext<T>(context: RequestContext, call: () => T): T {
  const before = current;
  current = context;
  try {
    return call();
  } finally {
    current = before;
  }
}

export const requestContext = (): RequestContext => current;

/** Keeps the difference to the server's clock, so a device with the wrong time is not refused. */
export function noteServerTime(header: string | null, now: number) {
  const server = header ? Date.parse(header) : NaN;
  if (!Number.isNaN(server)) offset = server - now;
}

export const toServerTime = (deviceMs: number): string => new Date(deviceMs + offset).toISOString();
