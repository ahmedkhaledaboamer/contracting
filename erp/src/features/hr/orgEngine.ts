import type { DeptId, Employee, L } from '../../types/domain';
import { departments as baseDepartments } from '../../config/departments';
import { roles } from '../../lib/permissions';
import { auditSensitive } from '../security/audit';

/**
 * ROL-02: the departments, sub-departments and job titles HR keeps (HR › Organisation). The backend keeps the same
 * rules in app/Modules/HR/Services/OrgService.php (seeded by config/org.php).
 *
 *   - the ten fixed departments are the base departments: they stay at the top, keep their code and cannot be closed;
 *     a sub-department follows the permissions of the base department above it, and another top department names the
 *     base department whose permissions apply (`accessDept`)
 *   - a code is set once; a parent must be an open department and never the department itself or one under it
 *   - a department with staff, or with open sub-departments, is not closed; nor is the base department of one moved
 *     while it has staff (that would change their access)
 *   - a job title belongs to an open department (or to none) and may carry a grade
 *
 * An employee picks a department (`unit`) and a job title from these lists; `dept` stays the base department whose
 * permissions apply, so every rule written for the fixed departments keeps working.
 */

export interface OrgDepartment {
  code: string;
  name: L;
  parentCode?: string;
  /** The base department whose permissions its staff follow. */
  accessDept: DeptId;
  headId?: string;
  active: boolean;
  /** One of the ten permission departments. */
  base: boolean;
  /** Employees placed in it (as read from the API). */
  staff?: number;
}

export interface JobTitle {
  code: string;
  name: L;
  departmentCode?: string;
  grade?: string;
  active: boolean;
  staff?: number;
}

export interface DepartmentInput {
  code?: string;
  nameEn: string;
  nameAr?: string;
  parentCode?: string;
  accessDept?: DeptId;
  headId?: string;
  active?: boolean;
}

export interface JobTitleInput {
  code?: string;
  nameEn: string;
  nameAr?: string;
  departmentCode?: string;
  grade?: string;
  active?: boolean;
}

export const ORG_MAX_DEPTH = 4;
const CODE = /^[a-z][A-Za-z0-9_-]{1,39}$/;
const GRADE = /^[A-Za-z0-9 .-]{1,20}$/;
const BASE_IDS = baseDepartments.map((d) => d.id);
export const isBaseDept = (code: string): code is DeptId => (BASE_IDS as string[]).includes(code);

/** Departments of each role's job title at the start (config/org.php base_job_titles). */
const titleDept: Record<string, DeptId> = {
  ceo: 'management',
  gm: 'management',
  salesManager: 'sales',
  salesEngineer: 'sales',
  marketingManager: 'marketing',
  presalesEngineer: 'presales',
  technicalManager: 'technical',
  technicalEngineer: 'technical',
  technician: 'technical',
  projectManager: 'projects',
  accountant: 'finance',
  procurementManager: 'procurement',
  procurementOfficer: 'procurement',
  storekeeper: 'procurement',
  hrManager: 'hr',
  maintenanceManager: 'maintenance',
  maintenanceEngineer: 'maintenance',
  customerServiceAgent: 'maintenance',
  systemAdmin: 'management'
};

export function seedDepartments(): OrgDepartment[] {
  return baseDepartments.map((d) => ({ code: d.id, name: { ...d.label }, accessDept: d.id, active: true, base: true }));
}

export function seedJobTitles(): JobTitle[] {
  return roles
    .filter((r) => titleDept[r.id])
    .map((r) => ({ code: r.id, name: { ...r.label }, departmentCode: titleDept[r.id], active: true }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** The mock's lists. Screens read them through the API. */
export const orgDepartments: OrgDepartment[] = seedDepartments();
export const jobTitles: JobTitle[] = seedJobTitles();

const lower = (v: string) => v.trim().toLowerCase();
const fail = (key: string): never => {
  throw new Error(key);
};

/** The department and every one under it. */
export function subtreeOf(list: OrgDepartment[], code: string): string[] {
  const out = [code];
  for (let next = [code]; next.length;) {
    next = list.filter((d) => d.parentCode && next.includes(d.parentCode) && !out.includes(d.code)).map((d) => d.code);
    out.push(...next);
  }
  return out;
}

/** The department and those above it. */
export function ancestorsOf(list: OrgDepartment[], code: string): string[] {
  const out: string[] = [];
  for (let at: string | undefined = code; at && out.length < 50; at = list.find((d) => d.code === at)?.parentCode)
    out.push(at);
  return out;
}

/** Employees in each department: picked as their unit, or in a base department without one. */
export function staffCounts(staff: Pick<Employee, 'dept' | 'unit'>[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const e of staff) {
    const code = e.unit ?? e.dept;
    counts[code] = (counts[code] ?? 0) + 1;
  }
  return counts;
}

function heightBelow(list: OrgDepartment[], code: string): number {
  let height = 0;
  for (let next = [code]; height < 50; height++) {
    next = list.filter((d) => d.parentCode && next.includes(d.parentCode)).map((d) => d.code);
    if (!next.length) break;
  }
  return height;
}

/** Applies a department's editable fields with the checks; the new values, not yet saved. */
function checkDepartment(
  list: OrgDepartment[],
  staff: Pick<Employee, 'id' | 'dept' | 'unit'>[],
  current: OrgDepartment,
  input: DepartmentInput,
  exists: boolean
): OrgDepartment {
  const en = (input.nameEn ?? current.name.en ?? '').trim();
  const ar = input.nameAr?.trim() || current.name.ar || en;
  if (!en || en.length > 120 || ar.length > 120) fail('hr.org.err.name');
  const parent = 'parentCode' in input ? input.parentCode?.trim() || undefined : current.parentCode;
  const head = 'headId' in input ? input.headId?.trim() || undefined : current.headId;
  const active = input.active ?? current.active;
  if (head && !staff.some((e) => e.id === head)) fail('hr.org.err.head');
  let access: DeptId;
  if (current.base) {
    // The permission departments stay at the top, with their own permissions, and stay open.
    if (parent || !active || (input.accessDept ?? current.accessDept) !== current.accessDept) fail('hr.org.err.base');
    access = current.accessDept;
  } else if (parent) {
    const up = list.find((d) => d.code === parent);
    if (!up || !up.active) fail('hr.org.err.parent');
    if (exists && subtreeOf(list, current.code).includes(parent)) fail('hr.org.err.cycle');
    const depth = ancestorsOf(list, parent).length + 1 + (exists ? heightBelow(list, current.code) : 0);
    if (depth > ORG_MAX_DEPTH) fail('hr.org.err.depth');
    access = up!.accessDept;
  } else {
    const wanted = input.accessDept ?? current.accessDept;
    if (!wanted || !isBaseDept(wanted)) fail('hr.org.err.accessDept');
    access = wanted;
  }
  return { ...current, name: { en, ar }, parentCode: parent, accessDept: access, headId: head, active };
}

export function createDepartment(
  input: DepartmentInput,
  actorId: string,
  staff: Pick<Employee, 'id' | 'dept' | 'unit'>[],
  list: OrgDepartment[] = orgDepartments
): OrgDepartment {
  const code = (input.code ?? '').trim();
  if (!CODE.test(code)) fail('hr.org.err.code');
  if (list.some((d) => lower(d.code) === lower(code))) fail('hr.org.err.codeTaken');
  // No base department yet: a top department must name one.
  const blank: OrgDepartment = { code, name: { en: '', ar: '' }, accessDept: '' as DeptId, active: true, base: false };
  const saved = checkDepartment(list, staff, blank, input, false);
  list.push(saved);
  auditSensitive(actorId, 'employee', 'added a department', code);
  return saved;
}

export function updateDepartment(
  code: string,
  input: DepartmentInput,
  actorId: string,
  staff: Pick<Employee, 'id' | 'dept' | 'unit'>[],
  list: OrgDepartment[] = orgDepartments
): OrgDepartment {
  const current = list.find((d) => d.code === code) ?? fail('hr.org.err.unknownDept');
  const next = checkDepartment(list, staff, current, input, true);
  const counts = staffCounts(staff);
  const staffIn = (codes: string[]) => codes.reduce((n, c) => n + (counts[c] ?? 0), 0);
  if (current.active && !next.active) {
    const open = list.some((d) => d.parentCode === code && d.active);
    if (open || staffIn([code]) > 0) fail('hr.org.err.inUse');
  }
  const below = subtreeOf(list, code);
  if (next.accessDept !== current.accessDept) {
    if (staffIn(below) > 0) fail('hr.org.err.inUse');
    // The departments below follow the permissions of their new base department.
    for (const d of list) if (below.includes(d.code)) d.accessDept = next.accessDept;
  }
  Object.assign(current, next);
  auditSensitive(actorId, 'employee', 'changed a department', code);
  return current;
}

function checkTitle(current: JobTitle, input: JobTitleInput, list: OrgDepartment[]): JobTitle {
  const en = (input.nameEn ?? current.name.en ?? '').trim();
  const ar = input.nameAr?.trim() || current.name.ar || en;
  if (!en || en.length > 120 || ar.length > 120) fail('hr.org.err.name');
  const dept = 'departmentCode' in input ? input.departmentCode?.trim() || undefined : current.departmentCode;
  if (dept && dept !== current.departmentCode && !list.some((d) => d.code === dept && d.active))
    fail('hr.org.err.unknownDept');
  const grade = 'grade' in input ? input.grade?.trim() || undefined : current.grade;
  if (grade && !GRADE.test(grade)) fail('hr.org.err.grade');
  return { ...current, name: { en, ar }, departmentCode: dept, grade, active: input.active ?? current.active };
}

export function createJobTitle(
  input: JobTitleInput,
  actorId: string,
  titles: JobTitle[] = jobTitles,
  list: OrgDepartment[] = orgDepartments
): JobTitle {
  const code = (input.code ?? '').trim();
  if (!CODE.test(code)) fail('hr.org.err.code');
  if (titles.some((t) => lower(t.code) === lower(code))) fail('hr.org.err.codeTaken');
  const saved = checkTitle({ code, name: { en: '', ar: '' }, active: true }, input, list);
  titles.push(saved);
  auditSensitive(actorId, 'employee', 'added a job title', code);
  return saved;
}

export function updateJobTitle(
  code: string,
  input: JobTitleInput,
  actorId: string,
  titles: JobTitle[] = jobTitles,
  list: OrgDepartment[] = orgDepartments
): JobTitle {
  const current = titles.find((t) => t.code === code) ?? fail('hr.org.err.unknownTitle');
  Object.assign(current, checkTitle(current, input, list));
  auditSensitive(actorId, 'employee', 'changed a job title', code);
  return current;
}

export interface Placement {
  dept: DeptId;
  unit?: string;
  titleCode?: string;
  title?: L;
}

/**
 * The department an employee is put in (any open one, a base department too): the base department whose permissions
 * apply as `dept`, and the department itself as `unit` when it is not a base one. A job title, when picked, must be
 * open and of that department or one above it; its names become the employee's title. A department closed since
 * keeps the staff already in it (`currentUnit`).
 */
export function placement(
  unit: string,
  titleCode: string | undefined,
  currentUnit?: string,
  list: OrgDepartment[] = orgDepartments,
  titles: JobTitle[] = jobTitles
): Placement {
  const dept = list.find((d) => d.code === unit);
  if (!dept || (!dept.active && unit !== currentUnit)) fail('hr.org.err.unknownDept');
  const out: Placement = { dept: dept!.accessDept, unit: dept!.base ? undefined : dept!.code };
  if (!titleCode) return out;
  const title = titles.find((t) => t.code === titleCode);
  if (!title || !title.active) fail('hr.org.err.unknownTitle');
  if (title!.departmentCode && !ancestorsOf(list, unit).includes(title!.departmentCode)) fail('hr.org.err.titleDept');
  return { ...out, titleCode: title!.code, title: { ...title!.name } };
}

/* ---------- org chart ---------- */

export interface OrgChartPerson {
  employee: Employee;
  reports: OrgChartPerson[];
}

export interface OrgChartNode {
  department: OrgDepartment;
  children: OrgChartNode[];
  /** The people of the department, as a manager line: those whose manager is not in the department are at the top. */
  people: OrgChartPerson[];
  /** People in it and in every department below. */
  total: number;
}

/**
 * The org chart: the departments as a tree (sub-departments under their parent) and, in each, its people by manager
 * line. Closed departments without staff are left out.
 */
export function orgChart(
  list: OrgDepartment[],
  staff: Employee[],
  managerOf: (employeeId: string) => string | undefined
): OrgChartNode[] {
  const unitOf = (e: Employee) => e.unit ?? e.dept;
  const build = (d: OrgDepartment): OrgChartNode | null => {
    const children = list
      .filter((c) => c.parentCode === d.code)
      .map(build)
      .filter((n): n is OrgChartNode => n !== null);
    const members = staff.filter((e) => unitOf(e) === d.code);
    const ids = new Set(members.map((e) => e.id));
    const person = (e: Employee, seen: Set<string>): OrgChartPerson => ({
      employee: e,
      reports: members
        .filter((r) => managerOf(r.id) === e.id && !seen.has(r.id))
        .map((r) => person(r, new Set([...seen, r.id])))
    });
    const tops = members.filter((e) => {
      const m = managerOf(e.id);
      return !m || !ids.has(m) || m === e.id;
    });
    // Put the head first.
    tops.sort((a, b) => Number(b.id === d.headId) - Number(a.id === d.headId));
    const people = tops.map((e) => person(e, new Set([e.id])));
    const total = members.length + children.reduce((n, c) => n + c.total, 0);
    if (!d.active && total === 0) return null;
    return { department: d, children, people, total };
  };
  return list
    .filter((d) => !d.parentCode)
    .map(build)
    .filter((n): n is OrgChartNode => n !== null);
}

/* ---------- import (features/migration) ---------- */

export interface OrgImportContext {
  departments: Pick<OrgDepartment, 'code' | 'active'>[];
  /** Employee code or email → id, for the head. */
  employees: Pick<Employee, 'id' | 'code' | 'email'>[];
  /** Codes on file, refused as already there. */
  known?: Partial<Record<'departments' | 'jobTitles', string[]>>;
}

export const orgImportContext = (staff: Pick<Employee, 'id' | 'code' | 'email'>[]): OrgImportContext => ({
  departments: orgDepartments,
  employees: staff,
  known: { departments: orgDepartments.map((d) => d.code), jobTitles: jobTitles.map((t) => t.code) }
});

/**
 * One row of the departments or job titles import (the backend's OrgRows). A department may sit under one on file or
 * under one earlier in the same file; a top department names the base department whose permissions it follows.
 */
export function checkOrgRow(
  entity: 'departments' | 'jobTitles',
  values: Record<string, string>,
  errors: string[],
  context: OrgImportContext,
  earlierCodes: string[]
) {
  if (values.code && !CODE.test(values.code)) errors.push('hr.org.err.code');
  const known = (code: string) => context.departments.find((d) => lower(d.code) === lower(code) && d.active)?.code;
  if (entity === 'jobTitles') {
    if (values.department) {
      const found = known(values.department);
      if (found) values.departmentCode = found;
      else errors.push('hr.org.err.unknownDept');
    }
    if (values.grade && !GRADE.test(values.grade)) errors.push('hr.org.err.grade');
    return;
  }
  if (values.parent) {
    const parent =
      known(values.parent) ?? (earlierCodes.map(lower).includes(lower(values.parent)) ? values.parent : undefined);
    if (parent) values.parentCode = parent;
    else errors.push('hr.org.err.parent');
  } else if (!isBaseDept(values.accessDept ?? '')) errors.push('hr.org.err.accessDept');
  if (values.head) {
    const head = context.employees.find(
      (e) => lower(e.code) === lower(values.head) || lower(e.email ?? '') === lower(values.head)
    );
    if (head) values.headId = head.id;
    else errors.push('hr.org.err.head');
  }
}

export function applyOrgRow(
  entity: 'departments' | 'jobTitles',
  values: Record<string, string>,
  actorId: string,
  staff: Pick<Employee, 'id' | 'dept' | 'unit'>[]
) {
  const base = { code: values.code, nameEn: values.name, nameAr: values.nameAr || values.name };
  if (entity === 'jobTitles')
    createJobTitle({ ...base, departmentCode: values.departmentCode, grade: values.grade || undefined }, actorId);
  else
    createDepartment(
      {
        ...base,
        parentCode: values.parentCode,
        accessDept: (values.accessDept || undefined) as DeptId | undefined,
        headId: values.headId
      },
      actorId,
      staff
    );
}
