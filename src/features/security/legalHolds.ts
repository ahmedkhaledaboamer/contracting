import { businessDay } from '../../utils/periods';
import { auditSensitive } from './audit';

/**
 * 08 Event integrity: legal holds. While a hold is in force the records it names are never purged: the nightly tidy
 * and the audit archive skip them (backend: app/Modules/Core/Services/LegalHoldService.php and records:tidy). A hold
 * names one record (its module, the audit area such as finance or employee, and its id or code) or a range of days
 * (Dubai) whose audit entries and notifications are all kept. The CEO sets and releases holds, with a reason and a
 * recent sign-in; nothing is deleted from the list.
 */
export interface LegalHold {
  id: string;
  kind: 'record' | 'range';
  module?: string;
  recordId?: string;
  from?: string;
  to?: string;
  reason: string;
  setBy: string;
  setAt: string;
  active: boolean;
  releasedBy?: string;
  releasedAt?: string;
  releaseReason?: string;
}

export interface LegalHoldInput {
  kind: 'record' | 'range';
  module?: string;
  recordId?: string;
  from?: string;
  to?: string;
  reason: string;
}

/** The mock's holds. Screens read them through the API. */
export const legalHolds: LegalHold[] = [];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MODULE = /^[A-Za-z][A-Za-z0-9_-]{1,39}$/;

export function setLegalHold(input: LegalHoldInput, actorId: string, list: LegalHold[] = legalHolds): LegalHold {
  const reason = input.reason?.trim() ?? '';
  if (reason.length < 10) throw new Error('security.hold.err.reason');
  const base = {
    id: `hold-${Date.now()}-${list.length}`,
    kind: input.kind,
    reason: reason.slice(0, 500),
    setBy: actorId,
    setAt: new Date().toISOString(),
    active: true
  };
  let hold: LegalHold;
  if (input.kind === 'record') {
    const module = input.module?.trim() ?? '';
    const recordId = input.recordId?.trim() ?? '';
    if (!MODULE.test(module)) throw new Error('security.hold.err.module');
    if (!recordId || recordId.length > 80) throw new Error('security.hold.err.record');
    hold = { ...base, module, recordId };
  } else if (input.kind === 'range') {
    const { from = '', to = '' } = input;
    if (!DATE.test(from) || !DATE.test(to) || from > to) throw new Error('security.hold.err.range');
    hold = { ...base, from, to };
  } else throw new Error('security.hold.err.kind');
  list.unshift(hold);
  auditSensitive(actorId, 'security', 'set a legal hold', hold.id);
  return hold;
}

export function releaseLegalHold(
  id: string,
  reason: string,
  actorId: string,
  list: LegalHold[] = legalHolds
): LegalHold {
  const why = reason?.trim() ?? '';
  if (why.length < 10) throw new Error('security.hold.err.reason');
  const hold = list.find((h) => h.id === id);
  if (!hold) throw new Error('common.notFound');
  if (!hold.active) throw new Error('security.hold.err.released');
  Object.assign(hold, { active: false, releasedBy: actorId, releasedAt: new Date().toISOString(), releaseReason: why });
  auditSensitive(actorId, 'security', 'released a legal hold', id);
  return hold;
}

/** Whether a hold in force keeps an entry: of a held record, or made on a held day (Dubai). */
export function isHeld(
  entry: { area?: string; target?: string; at: string },
  holds: LegalHold[] = legalHolds
): boolean {
  const day = businessDay(Date.parse(entry.at));
  return holds.some(
    (h) =>
      h.active &&
      (h.kind === 'record'
        ? h.module === entry.area && h.recordId === entry.target
        : Boolean(h.from && h.to && day >= h.from && day <= h.to))
  );
}

/** What a purge removes: the entries older than `before` that no hold keeps. */
export function purgeable<T extends { area?: string; target?: string; at: string }>(
  entries: T[],
  before: string,
  holds: LegalHold[] = legalHolds
): T[] {
  return entries.filter((e) => e.at < before && !isHeld(e, holds));
}
