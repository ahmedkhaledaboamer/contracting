import { describe, expect, it } from 'vitest';
import {
  checkOrgRow,
  createDepartment,
  createJobTitle,
  orgChart,
  placement,
  seedDepartments,
  seedJobTitles,
  updateDepartment
} from './orgEngine';
import type { Employee } from '../../types/domain';

const staff = [{ id: 'emp-1', dept: 'sales' as const }];
const setup = () => ({ list: seedDepartments(), titles: seedJobTitles() });

describe('ROL-02 org structure', () => {
  it('seeds the base departments and the role titles from the old lists', () => {
    const { list, titles } = setup();
    expect(list.every((d) => d.base && d.accessDept === d.code)).toBe(true);
    expect(list.map((d) => d.code)).toContain('sales');
    expect(titles.find((t) => t.code === 'salesEngineer')?.departmentCode).toBe('sales');
  });

  it('adds a sub-department that follows its parent’s permissions, and refuses bad ones', () => {
    const { list } = setup();
    const b2b = createDepartment({ code: 'salesB2b', nameEn: 'B2B sales', parentCode: 'sales' }, 'emp-9', staff, list);
    expect(b2b.accessDept).toBe('sales');
    expect(() =>
      createDepartment({ code: 'salesB2b', nameEn: 'Again', parentCode: 'sales' }, 'x', staff, list)
    ).toThrow('hr.org.err.codeTaken');
    expect(() => createDepartment({ code: 'Bad code', nameEn: 'X', parentCode: 'sales' }, 'x', staff, list)).toThrow(
      'hr.org.err.code'
    );
    expect(() => createDepartment({ code: 'lonely', nameEn: 'Top' }, 'x', staff, list)).toThrow(
      'hr.org.err.accessDept'
    );
    expect(() => updateDepartment('sales', { nameEn: 'Sales', parentCode: 'salesB2b' }, 'x', staff, list)).toThrow(
      'hr.org.err.base'
    );
    createDepartment({ code: 'l3', nameEn: 'L3', parentCode: 'salesB2b' }, 'x', staff, list);
    createDepartment({ code: 'l4', nameEn: 'L4', parentCode: 'l3' }, 'x', staff, list);
    expect(() => createDepartment({ code: 'l5', nameEn: 'L5', parentCode: 'l4' }, 'x', staff, list)).toThrow(
      'hr.org.err.depth'
    );
    expect(() => updateDepartment('salesB2b', { nameEn: 'B2B sales', parentCode: 'l4' }, 'x', staff, list)).toThrow(
      'hr.org.err.cycle'
    );
  });

  it('places an employee: base department for permissions, unit and title from the masters', () => {
    const { list, titles } = setup();
    createDepartment({ code: 'salesB2b', nameEn: 'B2B sales', parentCode: 'sales' }, 'x', staff, list);
    createJobTitle({ code: 'kam', nameEn: 'Key Account Manager', departmentCode: 'salesB2b' }, 'x', titles, list);
    expect(placement('salesB2b', 'kam', undefined, list, titles)).toMatchObject({
      dept: 'sales',
      unit: 'salesB2b',
      titleCode: 'kam',
      title: { en: 'Key Account Manager' }
    });
    // A title of the parent department fits its sub-departments; one of another department does not.
    expect(placement('salesB2b', 'salesEngineer', undefined, list, titles).dept).toBe('sales');
    expect(() => placement('sales', 'accountant', undefined, list, titles)).toThrow('hr.org.err.titleDept');
    expect(() => placement('nowhere', undefined, undefined, list, titles)).toThrow('hr.org.err.unknownDept');
    expect(placement('hr', undefined, undefined, list, titles)).toEqual({ dept: 'hr', unit: undefined });
  });

  it('draws the chart by department and manager line', () => {
    const { list } = setup();
    createDepartment({ code: 'salesB2b', nameEn: 'B2B sales', parentCode: 'sales' }, 'x', staff, list);
    const people = [
      { id: 'a', dept: 'sales', name: { en: 'A', ar: 'A' } },
      { id: 'b', dept: 'sales', unit: 'salesB2b', name: { en: 'B', ar: 'B' } },
      { id: 'c', dept: 'sales', unit: 'salesB2b', name: { en: 'C', ar: 'C' } }
    ] as unknown as Employee[];
    const tree = orgChart(list, people, (id) => (id === 'c' ? 'b' : undefined));
    const sales = tree.find((n) => n.department.code === 'sales')!;
    expect(sales.total).toBe(3);
    const b2b = sales.children[0];
    expect(b2b.people.map((p) => p.employee.id)).toEqual(['b']);
    expect(b2b.people[0].reports[0].employee.id).toBe('c');
  });

  it('checks import rows: parent earlier in the file, head by code or email', () => {
    const context = {
      departments: seedDepartments(),
      employees: [{ id: 'emp-1', code: 'EMP-001', email: 'head@example.com' }]
    };
    const row = { code: 'salesB2b', name: 'B2B', parent: 'salesNew', head: 'HEAD@example.com' };
    const errors: string[] = [];
    checkOrgRow('departments', row, errors, context, ['salesNew']);
    expect(errors).toEqual([]);
    expect(row).toMatchObject({ parentCode: 'salesNew', headId: 'emp-1' });
    const bad: string[] = [];
    checkOrgRow('departments', { code: 'x1', name: 'X', parent: 'ghost', head: 'nobody' }, bad, context, []);
    expect(bad).toEqual(['hr.org.err.parent', 'hr.org.err.head']);
    const titleErrors: string[] = [];
    checkOrgRow('jobTitles', { code: 'kam', name: 'KAM', department: 'ghost' }, titleErrors, context, []);
    expect(titleErrors).toEqual(['hr.org.err.unknownDept']);
  });
});
