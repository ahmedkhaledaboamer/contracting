import { useMemo } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { usePermission } from '../../../hooks/usePermission';
import type { ColumnDef } from '../../../lib/table';
import { departments, departmentById } from '../../../config/departments';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import type { DashboardData } from '../api';

type Row = DashboardData['employees'][number];

/** Spec item: performance of every employee, not only sales engineers. */
export function EmployeePerformance({ data }: { data: DashboardData }) {
  const { t } = useTranslation();
  const f = useFormat();
  const k = useColumnKit<Row>();
  const { canNav } = usePermission();
  const router = useRouter();
  // HR keeps the full profile; without HR access a sales engineer opens on Sales Engineers.
  const openEmployee = (r: Row) => {
    if (canNav('employees')) router.history.push(`/hr/employees/${r.id}`);
    else if (r.dept === 'sales' && canNav('sales-engineers')) router.history.push(`/sales/engineers?open=${r.id}`);
  };

  const columns = useMemo<ColumnDef<Row>[]>(
    () => [
      k.employee('employee', t('dashboard.employee'), (r) => r.id),
      k.label(
        'dept',
        t('dashboard.department'),
        (r) => r.dept,
        (r) => f.l(departmentById[r.dept].label)
      ),
      k.text('title', t('dashboard.jobTitle'), (r) => f.l(r.title)),
      k.number('tasks', t('dashboard.tasksDone'), (r) => r.tasks),
      k.percent('onTime', t('dashboard.onTime'), (r) => r.onTime),
      k.number('score', t('dashboard.score'), (r) => r.score)
    ],

    [k, f, t]
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader title={t('dashboard.employeesTitle')} subtitle={t('dashboard.thisMonth')} />
      <DataTable<Row>
        flush
        data={data.employees}
        columns={columns}
        getRowId={(r) => r.id}
        exportName="employee-performance"
        exportTitle={t('dashboard.employeesTitle')}
        searchPlaceholder={t('dashboard.searchEmployees')}
        initialSorting={[{ id: 'score', desc: true }]}
        onRowClick={openEmployee}
        filters={[
          {
            columnId: 'dept',
            label: t('dashboard.department'),
            options: departments.map((d) => ({ value: d.id, label: f.l(d.label) }))
          }
        ]}
      />
    </Card>
  );
}
