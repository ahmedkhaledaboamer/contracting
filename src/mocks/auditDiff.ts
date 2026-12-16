import type { RoleId } from '../types/domain';
import { amcContracts, tickets } from '../data/finance';
import { contracts } from '../data/chain';
import { clients } from '../data/clients';
import { projects } from '../data/projects';
import { suppliers } from '../data/suppliers';
import { sensitiveAuditLog, type AuditChange, type SensitiveAuditEntry } from '../features/security/audit';

/*
 * SEC-01: the before and after of each field a write changed, as the API's audit log keeps them
 * (backend Core/Services/AuditChanges.php). Values are masked when they are read.
 */

type Row = Record<string, unknown> & { id: string; code?: string };

const watched: { kind: string; area: SensitiveAuditEntry['area']; rows: () => object[] }[] = [
  { kind: 'client', area: 'sales', rows: () => clients },
  { kind: 'contract', area: 'sales', rows: () => contracts },
  { kind: 'supplier', area: 'procurement', rows: () => suppliers },
  { kind: 'project', area: 'projects', rows: () => projects },
  { kind: 'amc', area: 'maintenance', rows: () => amcContracts },
  { kind: 'ticket', area: 'maintenance', rows: () => tickets }
];

export const HIDDEN = '•••';
const SECRET =
  /pass|token|secret|otp|recovery|iban|swift|bank|account_?(no|num)|card|salar|basic|allowance|wage|gross|net_?pay|payroll|deduction|bonus|overtime|signature/i;
const PRIVATE_AREAS = ['payroll', 'employee', 'attendance', 'leave'];
const COMMERCIAL_AREAS = ['finance', 'procurement', 'sales', 'projects', 'maintenance'];
/** Logs kept on the record itself. */
const IGNORED = ['events', 'history', 'updatedAt'];
const LONGEST = 160;

function masked(value: unknown): unknown {
  if (typeof value === 'string') return value.startsWith('data:') ? HIDDEN : value;
  if (Array.isArray(value)) return value.map(masked);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET.test(k) ? HIDDEN : masked(v)]));
  return value;
}

function textOf(value: unknown): string {
  if (value === undefined || value === null) return '';
  const safe = masked(value);
  const text = typeof safe === 'object' ? JSON.stringify(safe) : String(safe);
  return text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text;
}

/** Notes the record a write names before it runs; the returned function logs what it changed. */
export function watchChanges(actorId: string, input: unknown): () => void {
  const { id, reason } = (input ?? {}) as { id?: unknown; reason?: unknown };
  if (typeof id !== 'string') return () => undefined;
  for (const { kind, area, rows } of watched) {
    const find = () => (rows() as Row[]).find((r) => r.id === id);
    const row = find();
    if (!row) continue;
    const before = structuredClone(row);
    return () => {
      const after = find();
      if (!after) return;
      const changes: AuditChange[] = [];
      for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (IGNORED.includes(field) || JSON.stringify(before[field]) === JSON.stringify(after[field])) continue;
        const hide = SECRET.test(field);
        changes.push({
          field,
          from: hide ? HIDDEN : textOf(before[field]),
          to: hide ? HIDDEN : textOf(after[field])
        });
      }
      if (changes.length === 0) return;
      sensitiveAuditLog.unshift({
        id: `change-${Date.now()}-${sensitiveAuditLog.length}`,
        at: new Date().toISOString(),
        actorId,
        area,
        action: `${kind}.updated`,
        target: after.code ?? id,
        changes,
        ...(typeof reason === 'string' && reason.trim() ? { reason: reason.trim() } : {})
      });
    };
  }
  return () => undefined;
}

/**
 * The log as this role may read it: pay and personal files show only the names of the fields, and so do commercial
 * records to the System Administrator, who has no financial rights (ACC-08).
 */
/** S-12: the roles that may see pay; for anyone else the free text of a pay entry is hidden, as the API does. */
const PAY_READERS: (RoleId | undefined)[] = ['ceo', 'gm', 'hrManager', 'accountant'];
const payText = (entry: SensitiveAuditEntry, role: RoleId | undefined): SensitiveAuditEntry =>
  entry.area !== 'payroll' || PAY_READERS.includes(role)
    ? entry
    : {
        ...entry,
        action: entry.action.includes(':')
          ? `${entry.action.slice(0, entry.action.indexOf(':'))}: ${HIDDEN}`
          : entry.action,
        reason: undefined
      };

export const auditLogFor = (role: RoleId | undefined): SensitiveAuditEntry[] =>
  sensitiveAuditLog.map((raw) => {
    const entry = payText(raw, role);
    const hide =
      PRIVATE_AREAS.includes(entry.area) || (COMMERCIAL_AREAS.includes(entry.area) && role !== 'ceo' && role !== 'gm');
    return hide && entry.changes
      ? { ...entry, changes: entry.changes.map(({ field }) => ({ field, from: HIDDEN, to: HIDDEN })) }
      : entry;
  });
