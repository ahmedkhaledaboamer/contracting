import type { DeniedAccessEntry } from '../features/alerts/engine';
import type { RoleId } from '../types/domain';

/**
 * SEC-07 / TC-07: every staff call the permission middleware refuses (role policy or row scope), newest last. The
 * API keeps the same record in its audit log (area security, action accessDenied).
 */
export const deniedAccessLog: DeniedAccessEntry[] = [];

const MAX_ENTRIES = 500;

export function logDeniedAccess(actorId: string, endpoint: string, request: Request) {
  deniedAccessLog.push({
    at: new Date().toISOString(),
    actorId,
    endpoint,
    method: request.method,
    path: new URL(request.url).pathname
  });
  if (deniedAccessLog.length > MAX_ENTRIES) deniedAccessLog.splice(0, deniedAccessLog.length - MAX_ENTRIES);
}

/** Refused calls are security records: the CEO, the GM and the system administrator review them. */
export const reviewsDeniedAccess = (role: RoleId | undefined) =>
  role === 'ceo' || role === 'gm' || role === 'systemAdmin';
