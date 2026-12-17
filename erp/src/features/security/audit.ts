export type SensitiveAuditArea =
  | 'payroll'
  | 'attendance'
  | 'leave'
  | 'security'
  | 'dataImport'
  | 'projects'
  | 'finance'
  | 'employee'
  | 'procurement'
  | 'sales';
export interface SensitiveAuditEntry {
  id: string;
  at: string;
  actorId: string;
  area: SensitiveAuditArea | 'maintenance';
  action: string;
  target: string;
  /** SEC-01: the fields an update changed, before and after. */
  changes?: AuditChange[];
  /** The reason given with the change. */
  reason?: string;
}

export interface AuditChange {
  field: string;
  from: string;
  to: string;
}

/** An entry of the server's audit log (GET /insights/audit-log); no actor means the system did it. */
export interface AuditLogEntry extends Omit<SensitiveAuditEntry, 'area' | 'actorId'> {
  actorId?: string;
  area: string;
}

/** The mock's audit log. Screens read it through the API, never from here. */
export const sensitiveAuditLog: SensitiveAuditEntry[] = [];

export function auditSensitive(actorId: string, area: SensitiveAuditArea, action: string, target: string) {
  sensitiveAuditLog.unshift({
    id: `sensitive-${Date.now()}-${sensitiveAuditLog.length}`,
    at: new Date().toISOString(),
    actorId,
    area,
    action,
    target
  });
}
