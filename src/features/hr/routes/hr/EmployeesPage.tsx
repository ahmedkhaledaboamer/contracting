import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { PlusIcon, IdCardIcon } from 'lucide-react';
import type { Employee, BranchId } from '../../../../types/domain';
import { branches } from '../../../../config/cities';
import { departmentById, departments } from '../../../../config/departments';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { FormDialog } from '../../../../components/ui/FormDialog';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useEmployees } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useProfileOf, useFeature } from '../../../../hooks/useLookups';
import { employeeSchema } from '../../schemas';
import { departmentOptions, jobTitleOptions, unitName, useOrg } from '../../orgHooks';
import { errorText } from '../../../../lib/api/errorText';
import { usePendingForm } from '../../../../hooks/usePendingForm';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useHrWrite, byId } from './shared';

export function EmployeesPage() {
  const profileOf = useProfileOf();
  const { t } = useTranslation();
  const f = useFormat();
  const branchesOn = useFeature('multiBranch');
  const navigate = useNavigate();
  const { can } = usePermission();
  const hrWrite = useHrWrite();
  const k = useColumnKit<Employee>();
  const { data, isLoading, isError, refetch } = useEmployees();
  const hire = useCommand(hrRepository.hire);
  const { deptList, titleList } = useOrg();
  const [adding, setAdding] = useState(false);
  const rows = data ?? [];
  const canHire = hrWrite('hire');
  // Quick New › New employee.
  usePendingForm('employee', () => (canHire ? setAdding(true) : toast.error(t('hr.onlyHrManager'))));
  // An employee's details are their profile page: `?open=<id>` goes there.
  const opened = useOpenRecord(data, byId).record;
  useEffect(() => {
    if (opened) void navigate({ to: '/hr/employees/$employeeId', params: { employeeId: opened.id }, replace: true });
  }, [opened, navigate]);

  const columns = useMemo<ColumnDef<Employee>[]>(
    () => [
      k.code(t('hr.col.code'), (r) => r.code),
      k.employee('name', t('hr.col.employee'), (r) => r.id),
      k.text('title', t('hr.col.title'), (r) => f.l(r.title)),
      k.label(
        'dept',
        t('hr.col.dept'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept].label)
      ),
      // ROL-02: the sub-department or other department picked from HR › Organisation.
      k.text('unit', t('hr.org.unit'), (r) => (r.unit ? unitName(deptList, r.unit, f.l) : '')),
      k.text('email', t('lead.email'), (r) => r.email),
      k.phone('phone', t('partners.col.phone'), (r) => r.phone),
      k.date('hired', t('hr.col.hired'), (r) => profileOf(r.id)?.hireDate)
    ],

    [k, f, t, profileOf, deptList]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.emp.title')}
        description={t('hr.emp.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={canHire ? undefined : t('hr.onlyHrManager')}
          >
            {t('hr.emp.new')}
          </Button>
        }
      />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('hr.emp.headcount'), value: f.number(rows.length) },
          { label: t('hr.emp.departments'), value: f.number(new Set(rows.map((e) => e.dept)).size) },
          // GEN-02: per-branch counts only while Settings › Features has several branches on.
          ...(branchesOn
            ? [
                { label: t('hr.emp.dubai'), value: f.number(rows.filter((e) => e.branch === 'dubai').length) },
                {
                  label: t('hr.emp.abuDhabi'),
                  value: f.number(rows.filter((e) => e.branch === 'abuDhabi').length)
                }
              ]
            : [])
        ]}
      />

      <DataTable<Employee>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pageSize={20}
        importEntity="employees"
        exportName="employees"
        exportTitle={t('hr.emp.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        onRowClick={(r) => navigate({ to: '/hr/employees/$employeeId', params: { employeeId: r.id } })}
        filters={[
          {
            columnId: 'dept',
            label: t('hr.col.dept'),
            options: departments.map((d) => ({ value: d.id, label: f.l(d.label) }))
          }
        ]}
        emptyState={<EmptyState icon={IdCardIcon} title={t('hr.emp.emptyTitle')} />}
      />
      <FormDialog
        schema={employeeSchema}
        serverError={hire.error}
        open={adding}
        onClose={() => setAdding(false)}
        title={t('hr.emp.new')}
        submitLabel={t('common.add')}
        busy={hire.isPending}
        // GEN-02: one branch unless Settings › Features has several on; a new employee joins the head office.
        initial={{ branch: 'dubai' }}
        fields={[
          { name: 'name', label: t('hr.col.employee'), required: true, full: true },
          // ROL-02: a department (or sub-department) and a job title from HR › Organisation.
          {
            name: 'dept',
            label: t('hr.col.dept'),
            type: 'select',
            required: true,
            options: departmentOptions(deptList, f.l)
          },
          {
            name: 'titleCode',
            label: t('hr.org.jobTitle'),
            type: 'select',
            hint: t('hr.org.jobTitleHint'),
            options: [{ value: '', label: t('hr.org.typedTitle') }, ...jobTitleOptions(titleList, deptList, f.l)]
          },
          { name: 'title', label: t('hr.col.title'), showWhen: (v) => !v.titleCode },
          {
            name: 'branch',
            label: t('targets.col.branch'),
            type: 'select',
            required: true,
            options: branches.map((b) => ({ value: b.id, label: f.l(b.name) })),
            showWhen: () => branchesOn
          },
          { name: 'basic', label: t('finance.payroll.basic'), type: 'amount', required: true },
          { name: 'email', label: t('lead.email'), required: true },
          { name: 'phone', label: t('partners.col.phone'), required: true },
          {
            name: 'managerId',
            label: t('hr.hire.manager'),
            type: 'select',
            full: true,
            hint: t('hr.hire.managerHint'),
            options: [
              { value: '', label: t('hr.edit.noManager') },
              ...rows.map((e) => ({ value: e.id, label: `${f.l(e.name)} · ${f.l(departmentById[e.dept].label)}` }))
            ]
          }
        ]}
        onSubmit={(v) =>
          hire.mutate(
            {
              name: v.name,
              title: v.titleCode ? undefined : v.title,
              titleCode: v.titleCode || undefined,
              dept: v.dept,
              branch: v.branch as BranchId,
              email: v.email,
              phone: v.phone,
              basic: v.basic,
              managerId: v.managerId || undefined
            },
            {
              onSuccess: () => {
                toast.success(t('common.created'));
                setAdding(false);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
