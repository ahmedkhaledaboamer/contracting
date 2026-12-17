import { describe, expect, it } from 'vitest';
import { assignLead, captureLead } from './handoff/engine';
import { getRole } from '../lib/permissions';
import { rowVisible } from '../mocks/rowScope';

const MARKETING = getRole('marketingManager').userId;
const SALES_MANAGER = getRole('salesManager').userId;
const SALES_ENGINEER = getRole('salesEngineer').userId;

let n = 0;
const input = (ownerId: string) => {
  n += 1;
  return {
    name: `Hand-off client ${n}`,
    contact: `Contact ${n}`,
    phone: `+971 50 111 ${String(2000 + n)}`,
    email: `handoff${n}@example.com`,
    cityId: 'dubai',
    campaignId: 'MKT-004',
    systems: ['masonry' as const],
    projectType: 'fitout' as const,
    clientType: 'individual' as const,
    nextFollowUp: new Date(Date.now() + 3 * 864e5).toISOString(),
    value: 50_000,
    ownerId
  };
};

describe('lead hand-off (proposal p.8, p.34: only the Sales Manager assigns)', () => {
  it('a lead entered by Marketing has no engineer and waits for the Sales Manager', () => {
    const { lead, deal } = captureLead(input(SALES_ENGINEER), MARKETING);
    expect(lead.ownerId).toBe('');
    expect(deal.ownerId).toBe('');
    expect(lead.status).toBe('new');
    expect(lead.assignmentHistory).toEqual([]);
    expect(rowVisible({ role: 'salesManager', userId: SALES_MANAGER }, lead)).toBe(true);
    expect(rowVisible({ role: 'marketingManager', userId: MARKETING }, { ...lead, marketing: true })).toBe(true);
  });

  it('the Sales Manager then assigns it, and the assignment is recorded', () => {
    const { lead } = captureLead(input(''), MARKETING);
    const assigned = assignLead(lead.id, SALES_ENGINEER, SALES_MANAGER);
    expect(assigned.ownerId).toBe(SALES_ENGINEER);
    const history = assigned.assignmentHistory ?? [];
    expect(history[history.length - 1]).toMatchObject({ by: SALES_MANAGER, to: SALES_ENGINEER });
  });

  it('Marketing cannot assign a lead', () => {
    const { lead } = captureLead(input(''), MARKETING);
    expect(() => assignLead(lead.id, SALES_ENGINEER, MARKETING)).toThrow('lead.blocked.assignManagerOnly');
  });

  it("a Sales Engineer's own lead is theirs, whatever the form sent", () => {
    const { lead } = captureLead(input(''), SALES_ENGINEER);
    expect(lead.ownerId).toBe(SALES_ENGINEER);
    expect(lead.status).toBe('assigned');
  });
});
