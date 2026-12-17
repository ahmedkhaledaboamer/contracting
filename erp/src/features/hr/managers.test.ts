import { describe, expect, it } from 'vitest';
import { profileOf } from '../../data/hr';
import { salesTeamOf } from '../../data/team';
import { scopeRows } from '../../mocks/rowScope';
import { hireEmployee, type HireInput } from '../backoffice/engine';
import { departmentManagerOf } from './managers';

const SALES_MANAGER = 'emp-3';
const hire = (over: Partial<HireInput> = {}) =>
  hireEmployee({
    name: 'Omar Haddad',
    title: 'Sales Engineer',
    dept: 'sales',
    branch: 'dubai',
    email: 'omar.haddad@example.com',
    phone: '+971 50 123 4567',
    basic: 4_000,
    ...over
  });

describe('manager of a new hire', () => {
  it('defaults to the head of the department', () => {
    expect(departmentManagerOf('sales')).toBe(SALES_MANAGER);
    expect(departmentManagerOf('technical')).toBe('emp-11');
    expect(departmentManagerOf('presales')).toBe('emp-2');
    expect(departmentManagerOf('management')).toBe('emp-1');
  });

  it("puts a new sales engineer in the Sales Manager's team, so she sees his records", () => {
    const engineer = hire();
    expect(profileOf(engineer.id)?.managerId).toBe(SALES_MANAGER);
    expect(salesTeamOf(SALES_MANAGER)).toContain(engineer.id);

    const deals = [
      { id: 'd-new', ownerId: engineer.id },
      { id: 'd-other', ownerId: 'emp-999' }
    ];
    const seen = scopeRows('sales', 'listDeals', { role: 'salesManager', userId: SALES_MANAGER }, deals) as {
      id: string;
    }[];
    expect(seen.map((d) => d.id)).toEqual(['d-new']);
  });

  it('lets HR pick another manager in the department or in management, and refuses anyone else', () => {
    expect(profileOf(hire({ managerId: 'emp-2' }).id)?.managerId).toBe('emp-2');
    expect(profileOf(hire({ managerId: 'emp-4' }).id)?.managerId).toBe('emp-4');
    expect(() => hire({ managerId: 'emp-11' })).toThrow('hr.hire.managerDept');
    expect(() => hire({ managerId: 'emp-999' })).toThrow('hr.hire.managerUnknown');
  });
});
