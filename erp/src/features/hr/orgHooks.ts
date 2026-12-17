import { useList } from '../../lib/api/useCommand';
import type { L } from '../../types/domain';
import { ancestorsOf, type JobTitle, type OrgDepartment } from './orgEngine';
import { hrRepository, orgKeys } from './repository';

const NONE: never[] = [];

/** ROL-02: the departments and job titles of HR › Organisation. */
export function useOrg() {
  const departments = useList(orgKeys.departments, hrRepository.listDepartments);
  const titles = useList(orgKeys.jobTitles, hrRepository.listJobTitles);
  return { departments, titles, deptList: departments.data ?? NONE, titleList: titles.data ?? NONE };
}

/**
 * The departments to pick from (open ones, and `keep` even if closed since), each under its parent, indented by
 * level.
 */
export function departmentOptions(list: OrgDepartment[], label: (l: L) => string, keep?: string) {
  const out: { value: string; label: string }[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    for (const d of list.filter((x) => x.parentCode === parent && (x.active || x.code === keep))) {
      out.push({ value: d.code, label: `${'— '.repeat(depth)}${label(d.name)}` });
      walk(d.code, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

/** The open job titles, with their department; those of `dept` and the departments above it first. */
export function jobTitleOptions(
  titles: JobTitle[],
  list: OrgDepartment[],
  label: (l: L) => string,
  dept?: string,
  keep?: string
) {
  const above = dept ? ancestorsOf(list, dept) : [];
  const deptName = (code?: string) => {
    const d = list.find((x) => x.code === code);
    return d ? ` · ${label(d.name)}` : '';
  };
  return titles
    .filter((t) => t.active || t.code === keep)
    .sort((a, b) => Number(above.includes(b.departmentCode ?? '')) - Number(above.includes(a.departmentCode ?? '')))
    .map((t) => ({
      value: t.code,
      label: `${label(t.name)}${t.grade ? ` (${t.grade})` : ''}${deptName(t.departmentCode)}`
    }));
}

/** The department an employee is in: its sub-department when it has one. */
export const unitName = (list: OrgDepartment[], code: string, label: (l: L) => string) => {
  const d = list.find((x) => x.code === code);
  return d ? label(d.name) : code;
};
