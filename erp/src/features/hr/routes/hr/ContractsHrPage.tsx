import { useEffect, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '../../../../lib/table';
import { FileSignatureIcon } from 'lucide-react';
import type { EmployeeProfile } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { StatTiles } from '../../../../components/ui/StatTiles';
import { useProfiles } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { byEmployee, expiryState } from './shared';

export function ContractsHrPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const { can } = usePermission();
  const k = useColumnKit<EmployeeProfile>();
  const { data, isLoading, isError, refetch } = useProfiles();
  const rows = data ?? [];
  const fixed = rows.filter((p) => p.contractType === 'fixedTerm');
  // The contract is shown and edited on the employee's Job tab: `?open=<employeeId>` goes there.
  const opened = useOpenRecord(data, byEmployee).record;
  useEffect(() => {
    if (opened)
      void navigate({
        to: '/hr/employees/$employeeId',
        params: { employeeId: opened.employeeId },
        search: { tab: 'job' } as never,
        replace: true
      });
  }, [opened, navigate]);

  const columns = useMemo<ColumnDef<EmployeeProfile>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.label(
        'type',
        t('hr.f.contract'),
        (r) => r.contractType,
        (r) => t(`hr.contract.${r.contractType}`)
      ),
      k.date('hired', t('hr.col.hired'), (r) => r.hireDate),
      k.date('end', t('hr.f.contractEnd'), (r) => (r.contractType === 'fixedTerm' ? r.contractEnd : undefined)),
      k.status('state', t('finance.inv.status'), (r) =>
        r.contractType === 'permanent' ? 'valid' : expiryState(r.contractEnd)
      )
    ],

    [k, t]
  );

  return (
    <div className={page}>
      <PageHeader title={t('hr.con.title')} description={t('hr.con.subtitle')} />
      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('hr.contract.permanent'), value: f.number(rows.length - fixed.length) },
          { label: t('hr.contract.fixedTerm'), value: f.number(fixed.length) },
          {
            label: t('status.expiring'),
            value: f.number(fixed.filter((p) => expiryState(p.contractEnd) === 'expiring').length)
          },
          {
            label: t('status.expired'),
            value: f.number(fixed.filter((p) => expiryState(p.contractEnd) === 'expired').length)
          }
        ]}
      />

      <DataTable<EmployeeProfile>
        data={rows}
        columns={columns}
        getRowId={(r) => r.employeeId}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        exportName="employee-contracts"
        exportTitle={t('hr.con.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.emp.search')}
        // The contract is edited on the employee's Job tab (Edit profile).
        onRowClick={(r) =>
          void navigate({
            to: '/hr/employees/$employeeId',
            params: { employeeId: r.employeeId },
            search: { tab: 'job' } as never
          })
        }
        filters={[
          {
            columnId: 'type',
            label: t('hr.f.contract'),
            options: ['permanent', 'fixedTerm'].map((v) => ({ value: v, label: t(`hr.contract.${v}`) }))
          },
          {
            columnId: 'state',
            label: t('finance.inv.status'),
            options: ['valid', 'expiring', 'expired'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={FileSignatureIcon} title={t('hr.emp.emptyTitle')} />}
      />
    </div>
  );
}
