import { describe, expect, it } from 'vitest';
import {
  clientInScope,
  dealInScope,
  projectInScope,
  recordInScope,
  scopeSearch,
  type ScopeLookups
} from './dashboardScope';
import {
  matchesInvoiceSearch,
  matchesProjectSearch,
  parseInvoicesSearch,
  parseProjectsSearch
} from './drilldownSearch';

/** DASH-01: one rule set for the dashboard figures and the lists their links open. */
const clientsById: Record<string, { cityId: string; ownerId?: string }> = {
  c1: { cityId: 'dubai', ownerId: 'emp-1' },
  c2: { cityId: 'abuDhabi', ownerId: 'emp-2' }
};
const projectsById: Record<string, { pmId?: string; clientId?: string }> = {
  p1: { pmId: 'pm-1', clientId: 'c1' },
  p2: { pmId: 'pm-2', clientId: 'c2' }
};
const lookups: ScopeLookups = { client: (id) => clientsById[id], project: (id) => projectsById[id] };

describe('dashboard scope', () => {
  it('keeps everything with no filter', () => {
    expect(clientInScope(undefined, {}, lookups)).toBe(true);
    expect(recordInScope({ clientId: 'c2' }, {}, lookups)).toBe(true);
  });

  it('filters clients by branch and account owner', () => {
    expect(clientInScope('c1', { branch: 'dubai' }, lookups)).toBe(true);
    expect(clientInScope('c2', { branch: 'dubai' }, lookups)).toBe(false);
    expect(clientInScope('c2', { owner: 'emp-2' }, lookups)).toBe(true);
    expect(clientInScope('c1', { owner: 'emp-2' }, lookups)).toBe(false);
  });

  it('filters projects and their invoices by manager; invoices without a project drop out', () => {
    expect(projectInScope({ clientId: 'c1', pmId: 'pm-1' }, { pm: 'pm-1' }, lookups)).toBe(true);
    expect(recordInScope({ clientId: 'c2', projectId: 'p2' }, { pm: 'pm-1' }, lookups)).toBe(false);
    expect(recordInScope({ clientId: 'c1' }, { pm: 'pm-1' }, lookups)).toBe(false);
    expect(recordInScope({ projectId: 'p1' }, { branch: 'dubai' }, lookups)).toBe(true);
  });

  it('filters deals by their own owner, not the manager', () => {
    expect(dealInScope({ clientId: 'c2', ownerId: 'emp-1' }, { owner: 'emp-1' }, lookups)).toBe(true);
    expect(dealInScope({ clientId: 'c2', ownerId: 'emp-1' }, { branch: 'dubai' }, lookups)).toBe(false);
    expect(dealInScope({ clientId: 'c1', ownerId: 'emp-1' }, { pm: 'pm-9' }, lookups)).toBe(true);
  });

  it('carries the filters into drill-down links and the lists apply them', () => {
    const link = scopeSearch({ branch: 'dubai', pm: 'pm-1', dept: 'sales' });
    expect(link).toEqual({ branch: 'dubai', pm: 'pm-1' });
    const projects = parseProjectsSearch({ ...link, status: 'open' });
    expect(projects).toEqual({ status: 'open', branch: 'dubai', pm: 'pm-1' });
    const p1 = { status: 'execution', health: 'onTrack', clientId: 'c1', pmId: 'pm-1' };
    const p2 = { status: 'execution', health: 'onTrack', clientId: 'c2', pmId: 'pm-2' };
    expect(matchesProjectSearch(p1, projects, lookups)).toBe(true);
    expect(matchesProjectSearch(p2, projects, lookups)).toBe(false);
    const invoices = parseInvoicesSearch({ branch: 'abuDhabi', owner: 'emp-2', bogus: 'x' });
    expect(invoices).toEqual({ branch: 'abuDhabi', owner: 'emp-2' });
    const inv = { status: 'sent', clientId: 'c2', projectId: 'p2', total: 10, paid: 0 };
    expect(matchesInvoiceSearch(inv, invoices, lookups)).toBe(true);
    expect(matchesInvoiceSearch({ ...inv, clientId: 'c1', projectId: 'p1' }, invoices, lookups)).toBe(false);
    expect(parseProjectsSearch({ branch: 'cairo' })).toEqual({});
  });
});
