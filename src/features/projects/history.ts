import type { ChangeHistoryEntry } from '../../types/history';
import { auditSensitive } from '../security/audit';
import { nextSerial } from '../engineUtils';

/** Version history of budget, estimate, variation and payment changes, newest first (kept like the audit log). */
export const changeHistory: ChangeHistoryEntry[] = [];

export type ChangeInput = Omit<ChangeHistoryEntry, 'id' | 'at'> & { at?: string };

const show = (v: ChangeHistoryEntry['from']) => (v === undefined || v === '' ? '—' : String(v));

/**
 * Records a change that alters cost or approval in the version history, and in the audit log with the other
 * sensitive changes. Every budget, estimate, variation and payment decision goes through here.
 */
export function recordChange(input: ChangeInput): ChangeHistoryEntry {
  const entry: ChangeHistoryEntry = { ...input, id: `hist-${nextSerial()}`, at: input.at ?? new Date().toISOString() };
  changeHistory.unshift(entry);
  const what =
    entry.kind === 'change'
      ? `changed ${entry.subject} ${entry.field}: ${show(entry.from)} → ${show(entry.to)}`
      : `${entry.kind} ${entry.subject} ${entry.field}`;
  auditSensitive(
    entry.actorId,
    entry.subject === 'payment' ? 'finance' : 'projects',
    entry.reason ? `${what} · ${entry.reason}` : what,
    entry.recordCode
  );
  return entry;
}

/** A project's history (budget, estimate and variation changes), newest first. */
export const historyForProject = (projectId: string) => changeHistory.filter((h) => h.projectId === projectId);
