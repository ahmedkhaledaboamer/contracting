import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { z } from 'zod';
import { Building2Icon, BriefcaseIcon, NetworkIcon, PencilLineIcon, PlusIcon } from 'lucide-react';
import type { ColumnDef } from '../../../../lib/table';
import type { Employee } from '../../../../types/domain';
import { departments as baseDepartments } from '../../../../config/departments';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useEmployeeList, useProfileOf } from '../../../../hooks/useLookups';
import { useFormat } from '../../../../lib/format';
import { useCommand } from '../../../../lib/api/useCommand';
import { errorText } from '../../../../lib/api/errorText';
import { page } from '../../../../lib/layout';
import { optionalText, text } from '../../../../lib/validation';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { Tabs } from '../../../../components/ui/Tabs';
import { orgChart, type JobTitle, type OrgChartNode, type OrgChartPerson, type OrgDepartment } from '../../orgEngine';
import { departmentOptions, unitName, useOrg } from '../../orgHooks';
import { hrRepository } from '../../repository';
import { useHrWrite } from './shared';

type Tab = 'chart' | 'departments' | 'titles';

const departmentSchema = z.object({
  code: optionalText(),
  nameEn: text(),
  nameAr: optionalText(),
  parentCode: optionalText(),
  accessDept: optionalText(),
  headId: optionalText(),
  active: z.string()
});

const titleSchema = z.object({
  code: optionalText(),
  nameEn: text(),
  nameAr: optionalText(),
  departmentCode: optionalText(),
  grade: optionalText(),
  active: z.string()
});

/**
 * ROL-02: HR › Organisation. The departments and sub-departments (the ten base departments decide permissions), the
 * job titles, and the org chart by department and manager line (features/hr/orgEngine.ts).
 */
export function OrganisationPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('chart');
  return (
    <div className={page}>
      <PageHeader title={t('hr.org.title')} description={t('hr.org.subtitle')} />
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'chart', label: t('hr.org.tab.chart') },
          { id: 'departments', label: t('hr.org.tab.departments') },
          { id: 'titles', label: t('hr.org.tab.titles') }
        ]}
      />
      {tab === 'chart' && <OrgChartView />}
      {tab === 'departments' && <DepartmentsTable />}
      {tab === 'titles' && <JobTitlesTable />}
    </div>
  );
}

function OrgChartView() {
  const { t } = useTranslation();
  const f = useFormat();
  const staff = useEmployeeList();
  const profileOf = useProfileOf();
  const { deptList, departments } = useOrg();
  const tree = useMemo(
    () => orgChart(deptList, staff as Employee[], (id) => profileOf(id)?.managerId),
    [deptList, staff, profileOf]
  );
  if (departments.isLoading) return <p className="text-sm text-fg-muted">{t('hr.org.loading')}</p>;
  if (!tree.length) return <EmptyState icon={NetworkIcon} title={t('hr.org.emptyChart')} />;
  const person = (p: OrgChartPerson) => (
    <li key={p.employee.id}>
      <span className="font-medium text-fg">{f.l(p.employee.name)}</span>
      <span className="text-fg-muted"> · {f.l(p.employee.title)}</span>
      {p.reports.length > 0 && (
        <ul className="ms-4 mt-1 space-y-1 border-s border-line ps-3">{p.reports.map(person)}</ul>
      )}
    </li>
  );
  const node = (n: OrgChartNode) => (
    <li key={n.department.code} className="space-y-2">
      <div className="flex items-center gap-2">
        <Building2Icon className="size-4 text-fg-muted" aria-hidden />
        <span className="font-semibold text-fg">{f.l(n.department.name)}</span>
        <span className="text-xs text-fg-subtle">{t('hr.org.people', { n: f.number(n.total) })}</span>
        {!n.department.active && <span className="text-xs text-fg-subtle">· {t('hr.org.closed')}</span>}
      </div>
      {n.people.length > 0 && <ul className="ms-6 space-y-1 text-sm">{n.people.map(person)}</ul>}
      {n.children.length > 0 && <ul className="ms-6 space-y-3 border-s border-line ps-4">{n.children.map(node)}</ul>}
    </li>
  );
  return (
    <Card className="p-4">
      <ul className="space-y-4">{tree.map(node)}</ul>
    </Card>
  );
}

function DepartmentsTable() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<OrgDepartment>();
  const hrWrite = useHrWrite();
  const staff = useEmployeeList();
  const { departments, deptList } = useOrg();
  const create = useCommand(hrRepository.createDepartment);
  const update = useCommand(hrRepository.updateDepartment);
  const [editing, setEditing] = useState<OrgDepartment | 'new' | null>(null);
  const blocked = hrWrite('createDepartment') ? undefined : t('hr.onlyHrManager');
  const columns = useMemo<ColumnDef<OrgDepartment>[]>(
    () => [
      k.code(t('hr.org.code'), (r) => r.code),
      k.text('name', t('hr.org.name'), (r) => f.l(r.name), true),
      k.text('parent', t('hr.org.parent'), (r) => (r.parentCode ? unitName(deptList, r.parentCode, f.l) : '')),
      k.text('access', t('hr.org.accessDept'), (r) => unitName(deptList, r.accessDept, f.l)),
      k.employee('head', t('hr.org.head'), (r) => r.headId ?? ''),
      k.number('staff', t('hr.org.staff'), (r) => r.staff ?? 0),
      k.status('status', t('finance.inv.status'), (r) => (r.active ? 'active' : 'inactive')),
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          disabledReason={blocked}
          onClick={() => setEditing(r)}
        >
          {t('hr.org.edit')}
        </Button>
      ))
    ],
    [k, f, t, deptList, blocked]
  );
  const current = editing && editing !== 'new' ? editing : null;
  const busy = create.isPending || update.isPending;
  return (
    <>
      <DataTable<OrgDepartment>
        data={deptList}
        columns={columns}
        getRowId={(r) => r.code}
        isLoading={departments.isLoading}
        isError={departments.isError}
        onRetry={() => void departments.refetch()}
        importEntity="departments"
        exportName="departments"
        exportTitle={t('hr.org.tab.departments')}
        searchPlaceholder={t('hr.org.search')}
        toolbar={
          <Button
            size="sm"
            variant="primary"
            icon={<PlusIcon />}
            disabledReason={blocked}
            onClick={() => setEditing('new')}
          >
            {t('hr.org.addDept')}
          </Button>
        }
        emptyState={<EmptyState icon={Building2Icon} title={t('hr.org.emptyDepts')} />}
      />
      <FormDialog
        key={current?.code ?? (editing ? 'new-dept' : 'none')}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? t('hr.org.editDept') : t('hr.org.addDept')}
        submitLabel={t('common.save')}
        busy={busy}
        schema={departmentSchema}
        serverError={current ? update.error : create.error}
        initial={
          current
            ? {
                code: current.code,
                nameEn: current.name.en,
                nameAr: current.name.ar,
                parentCode: current.parentCode ?? '',
                accessDept: current.accessDept,
                headId: current.headId ?? '',
                active: current.active ? 'yes' : 'no'
              }
            : { active: 'yes' }
        }
        fields={[
          ...(current ? [] : [{ name: 'code', label: t('hr.org.code'), required: true, hint: t('hr.org.codeHint') }]),
          { name: 'nameEn', label: t('hr.org.nameEn'), required: true },
          { name: 'nameAr', label: t('hr.org.nameAr') },
          {
            name: 'parentCode',
            label: t('hr.org.parent'),
            type: 'select',
            hint: t('hr.org.parentHint'),
            options: [
              { value: '', label: t('hr.org.topLevel') },
              ...departmentOptions(deptList, f.l).filter((o) => o.value !== current?.code)
            ]
          },
          {
            name: 'accessDept',
            label: t('hr.org.accessDept'),
            type: 'select',
            hint: t('hr.org.accessDeptHint'),
            options: baseDepartments.map((d) => ({ value: d.id, label: f.l(d.label) })),
            showWhen: (v) => !v.parentCode
          },
          {
            name: 'headId',
            label: t('hr.org.head'),
            type: 'select',
            options: [
              { value: '', label: t('hr.org.noHead') },
              ...staff.map((e) => ({ value: e.id, label: f.l(e.name) }))
            ]
          },
          {
            name: 'active',
            label: t('finance.inv.status'),
            type: 'select',
            options: [
              { value: 'yes', label: t('status.active') },
              { value: 'no', label: t('status.inactive') }
            ]
          }
        ]}
        onSubmit={(v) => {
          const input = {
            nameEn: v.nameEn,
            nameAr: v.nameAr || undefined,
            parentCode: v.parentCode || undefined,
            accessDept: v.parentCode ? undefined : (v.accessDept as OrgDepartment['accessDept']) || undefined,
            headId: v.headId || undefined,
            active: v.active === 'yes'
          };
          const done = {
            onSuccess: () => {
              toast.success(t('common.updated'));
              setEditing(null);
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (current) update.mutate({ code: current.code, ...input }, done);
          else create.mutate({ code: v.code, ...input }, done);
        }}
      />
    </>
  );
}

function JobTitlesTable() {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<JobTitle>();
  const hrWrite = useHrWrite();
  const { titles, titleList, deptList } = useOrg();
  const create = useCommand(hrRepository.createJobTitle);
  const update = useCommand(hrRepository.updateJobTitle);
  const [editing, setEditing] = useState<JobTitle | 'new' | null>(null);
  const blocked = hrWrite('createJobTitle') ? undefined : t('hr.onlyHrManager');
  const columns = useMemo<ColumnDef<JobTitle>[]>(
    () => [
      k.code(t('hr.org.code'), (r) => r.code),
      k.text('name', t('hr.org.name'), (r) => f.l(r.name), true),
      k.text('dept', t('hr.col.dept'), (r) => (r.departmentCode ? unitName(deptList, r.departmentCode, f.l) : '')),
      k.text('grade', t('hr.org.grade'), (r) => r.grade ?? ''),
      k.number('staff', t('hr.org.staff'), (r) => r.staff ?? 0),
      k.status('status', t('finance.inv.status'), (r) => (r.active ? 'active' : 'inactive')),
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          disabledReason={blocked}
          onClick={() => setEditing(r)}
        >
          {t('hr.org.edit')}
        </Button>
      ))
    ],
    [k, f, t, deptList, blocked]
  );
  const current = editing && editing !== 'new' ? editing : null;
  return (
    <>
      <DataTable<JobTitle>
        data={titleList}
        columns={columns}
        getRowId={(r) => r.code}
        isLoading={titles.isLoading}
        isError={titles.isError}
        onRetry={() => void titles.refetch()}
        importEntity="jobTitles"
        exportName="job-titles"
        exportTitle={t('hr.org.tab.titles')}
        searchPlaceholder={t('hr.org.search')}
        toolbar={
          <Button
            size="sm"
            variant="primary"
            icon={<PlusIcon />}
            disabledReason={blocked}
            onClick={() => setEditing('new')}
          >
            {t('hr.org.addTitle')}
          </Button>
        }
        emptyState={<EmptyState icon={BriefcaseIcon} title={t('hr.org.emptyTitles')} />}
      />
      <FormDialog
        key={current?.code ?? (editing ? 'new-title' : 'none')}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={current ? t('hr.org.editTitle') : t('hr.org.addTitle')}
        submitLabel={t('common.save')}
        busy={create.isPending || update.isPending}
        schema={titleSchema}
        serverError={current ? update.error : create.error}
        initial={
          current
            ? {
                code: current.code,
                nameEn: current.name.en,
                nameAr: current.name.ar,
                departmentCode: current.departmentCode ?? '',
                grade: current.grade ?? '',
                active: current.active ? 'yes' : 'no'
              }
            : { active: 'yes' }
        }
        fields={[
          ...(current ? [] : [{ name: 'code', label: t('hr.org.code'), required: true, hint: t('hr.org.codeHint') }]),
          { name: 'nameEn', label: t('hr.org.nameEn'), required: true },
          { name: 'nameAr', label: t('hr.org.nameAr') },
          {
            name: 'departmentCode',
            label: t('hr.col.dept'),
            type: 'select',
            options: [
              { value: '', label: t('hr.org.anyDept') },
              ...departmentOptions(deptList, f.l, current?.departmentCode)
            ]
          },
          { name: 'grade', label: t('hr.org.grade'), placeholder: 'G7' },
          {
            name: 'active',
            label: t('finance.inv.status'),
            type: 'select',
            options: [
              { value: 'yes', label: t('status.active') },
              { value: 'no', label: t('status.inactive') }
            ]
          }
        ]}
        onSubmit={(v) => {
          const input = {
            nameEn: v.nameEn,
            nameAr: v.nameAr || undefined,
            departmentCode: v.departmentCode || undefined,
            grade: v.grade || undefined,
            active: v.active === 'yes'
          };
          const done = {
            onSuccess: () => {
              toast.success(t('common.updated'));
              setEditing(null);
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (current) update.mutate({ code: current.code, ...input }, done);
          else create.mutate({ code: v.code, ...input }, done);
        }}
      />
    </>
  );
}
