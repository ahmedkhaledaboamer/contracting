import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { PencilLineIcon, IdCardIcon } from 'lucide-react';
import type { EmployeeProfile } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useProfiles } from '../../../backoffice/api';
import { SalaryChangeDialog } from '../../components/SalaryChangeDialog';
import { page } from '../../../../lib/layout';
import { useEmployeeName } from '../../../../hooks/useLookups';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { useHrWrite, byEmployee, employeeLink } from './shared';

export function SalariesPage() {
  const name = useEmployeeName();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, role, user } = usePermission();
  const k = useColumnKit<EmployeeProfile>();
  const { data, isLoading, isError, refetch } = useProfiles();
  const hrWrite = useHrWrite();
  const [editing, setEditing] = useState<EmployeeProfile | null>(null);
  const rows = data ?? [];
  const total = rows.reduce((s, p) => s + p.basic + p.allowances, 0);
  const canEdit = hrWrite('setSalary');
  const { record: viewing, open, close } = useOpenRecord(data, byEmployee);

  const columns = useMemo<ColumnDef<EmployeeProfile>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.money('basic', t('finance.payroll.basic'), (r) => r.basic),
      k.money('allowances', t('finance.payroll.allowances'), (r) => r.allowances),
      k.money('total', t('common.total'), (r) => r.basic + r.allowances),
      k.actions((r) => (
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          disabledReason={!canEdit ? t('hr.onlyHrManager') : r.employeeId === user.id ? t('hr.sal.own') : undefined}
          onClick={() => setEditing(r)}
        >
          {t('hr.sal.edit')}
        </Button>
      ))
    ],

    [k, t, canEdit, user.id]
  );

  return (
    <div className={page}>
      <PageHeader title={t('hr.sal.title')} description={t('hr.sal.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('hr.sal.monthly'), value: f.money(total, { compact: true }) },
          {
            label: t('hr.sal.average'),
            value: f.money(rows.length ? total / rows.length : 0, { compact: true })
          },
          { label: t('hr.emp.headcount'), value: f.number(rows.length) },
          { label: t('hr.sal.annual'), value: f.money(total * 12, { compact: true }) }
        ]}
      />

      <DataTable<EmployeeProfile>
        data={rows}
        columns={columns}
        getRowId={(r) => r.employeeId}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="salaries"
        exportTitle={t('hr.sal.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        onRowClick={open}
        emptyState={<EmptyState icon={IdCardIcon} title={t('hr.emp.emptyTitle')} />}
      />

      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? name(viewing.employeeId, f.l) || viewing.employeeId : ''}
        subtitle={viewing ? t(`hr.contract.${viewing.contractType}`) : undefined}
        fields={
          viewing
            ? [
                { label: t('finance.payroll.basic'), value: f.money(viewing.basic) },
                { label: t('finance.payroll.allowances'), value: f.money(viewing.allowances) },
                { label: t('hr.f.salary'), value: f.money(viewing.basic + viewing.allowances) },
                { label: t('hr.sal.annual'), value: f.money((viewing.basic + viewing.allowances) * 12) },
                { label: t('hr.col.hired'), value: f.date(viewing.hireDate) },
                // The salary account only for HR and Accounts (WPS).
                ...(role === 'hrManager' || role === 'accountant'
                  ? [{ label: t('hr.edit.iban'), value: viewing.bankIban ?? t('hr.details.manualPay') }]
                  : [])
              ]
            : []
        }
        links={viewing ? [employeeLink(viewing.employeeId, name(viewing.employeeId, f.l) || viewing.employeeId)] : []}
        actions={
          viewing && (
            <Button
              size="sm"
              icon={<PencilLineIcon />}
              disabledReason={
                !canEdit ? t('hr.onlyHrManager') : viewing.employeeId === user.id ? t('hr.sal.own') : undefined
              }
              onClick={() => {
                setEditing(viewing);
                close();
              }}
            >
              {t('hr.sal.edit')}
            </Button>
          )
        }
      />

      {editing && (
        <SalaryChangeDialog profile={editing} name={name(editing.employeeId, f.l)} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
