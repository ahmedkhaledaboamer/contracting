/**
 * DASH-01: the dashboard's filters beyond the period. One set of rules decides which records a filter keeps, so the
 * dashboard figures and the lists a figure opens (drill-down) agree. The API's InsightsService applies the same rules.
 *
 * - branch: the client's city is in the branch.
 * - owner (salesperson): the client's account owner, or the deal's owner for pipeline figures.
 * - pm (project manager): the project's manager; invoices follow their project, so invoices with no project drop out.
 *   The sales pipeline comes before a project has a manager, so this filter does not narrow it.
 * - dept (department): people figures only (department scorecards, employee performance and the payroll share of
 *   expenses). Revenue belongs to clients and projects, not to a department.
 */
import { branchForCity } from '../config/cities';
import type { BranchId, DeptId } from '../types/domain';

export interface DashboardScope {
  branch?: BranchId;
  dept?: DeptId;
  pm?: string;
  owner?: string;
}

export interface ScopeLookups {
  client: (id: string) => { cityId: string; ownerId?: string } | undefined;
  project: (id: string) => { pmId?: string; clientId?: string } | undefined;
}

export const scopeIsSet = (s: DashboardScope) => Boolean(s.branch || s.dept || s.pm || s.owner);

/** Whether a client passes the branch and salesperson filters. A record with no client passes only when neither is on. */
export function clientInScope(clientId: string | undefined, s: DashboardScope, lookups: ScopeLookups): boolean {
  if (!s.branch && !s.owner) return true;
  const client = clientId ? lookups.client(clientId) : undefined;
  if (!client) return false;
  if (s.branch && branchForCity(client.cityId) !== s.branch) return false;
  if (s.owner && client.ownerId !== s.owner) return false;
  return true;
}

export function projectInScope(
  p: { clientId?: string; pmId?: string },
  s: DashboardScope,
  lookups: ScopeLookups
): boolean {
  if (s.pm && p.pmId !== s.pm) return false;
  return clientInScope(p.clientId, s, lookups);
}

/** Invoices, bills and other project records: by their client, and by their project when a manager is chosen. */
export function recordInScope(
  r: { clientId?: string; projectId?: string },
  s: DashboardScope,
  lookups: ScopeLookups
): boolean {
  if (s.pm) {
    const project = r.projectId ? lookups.project(r.projectId) : undefined;
    if (!project || project.pmId !== s.pm) return false;
  }
  const clientId = r.clientId ?? (r.projectId ? lookups.project(r.projectId)?.clientId : undefined);
  return clientInScope(clientId, s, lookups);
}

/** Deals: by their client's branch and by the deal owner. Deals come before a project, so the manager filter skips them. */
export function dealInScope(d: { clientId?: string; ownerId: string }, s: DashboardScope, lookups: ScopeLookups) {
  if (s.owner && d.ownerId !== s.owner) return false;
  return clientInScope(d.clientId, { branch: s.branch }, lookups);
}

/** The search params a dashboard link adds, so the list it opens keeps the dashboard's filters. */
export function scopeSearch(s: DashboardScope): { branch?: BranchId; pm?: string; owner?: string } {
  return Object.fromEntries(
    Object.entries({ branch: s.branch, pm: s.pm, owner: s.owner }).filter(([, v]) => v)
  ) as ReturnType<typeof scopeSearch>;
}
