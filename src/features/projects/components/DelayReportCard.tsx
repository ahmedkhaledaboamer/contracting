import { useMemo, useState } from 'react';
import { useListLabel } from '../../../hooks/useFixedLists';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PencilIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { TechTask } from '../../../types/operations';
import type { DelayReport } from '../../alerts/engine';
import { alertsLogKeys } from '../../../lib/api/queryKeys';
import { useList } from '../../../lib/api/useCommand';
import { mayCall } from '../../../lib/accessPolicy';
import { insightsRepository } from '../../insights/repository';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { usePermission } from '../../../hooks/usePermission';
import {
  useEmployeeById,
  useMaterialRequestList,
  useProjectById,
  useProjectCode,
  usePurchaseOrderList
} from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useTasks } from '../../operations/api';
import { DelayRecordDialog } from './DelayRecordDialog';
import { useVarianceText } from '../useVarianceText';
import { useRecordParam } from '../../../hooks/useRecordParam';
import { TaskPlanDetails } from './TaskPlanDetails';

/**
 * Delayed tasks with the PM's delay record: cause, owner, corrective action and escalation. Tasks still delayed
 * three days after the planned finish are escalated to the Technical Manager. The check runs in the mock layer
 * whenever this is read; a backend scheduler would run it on its own and send the notifications.
 */
export function DelayReportCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const delayCause = useListLabel('delayCauses');
  const k = useColumnKit<DelayReport>();
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const projectCode = useProjectCode();
  const projectById = useProjectById();
  const materialRequests = useMaterialRequestList();
  const purchaseOrders = usePurchaseOrderList();
  const tasks = useTasks();
  const variance = useVarianceText();
  const [editing, setEditing] = useState<TechTask>();
  const canEdit = mayCall(role, 'projects', 'setDelayRecord', false);
  // Only read by the roles the delay log is for, so no one else sees a failed load in its place.
  const delays = useList(alertsLogKeys.list(), insightsRepository.alertsLog, {
    enabled: mayCall(role, 'insights', 'alertsLog', true)
  });
  const { data } = delays;
  // Only projects this user can see; a Project Manager sees their own projects' delays.
  const rows = (data?.delays ?? []).filter((r) => projectById(r.projectId));
  // `?open=<task id or code>` opens a delayed task's plan and delay record (from an escalation notification).
  const [openId, setOpen] = useRecordParam();
  const openRow = openId ? rows.find((r) => r.taskId === openId || r.taskCode === openId) : undefined;
  const openTask = openRow ? (tasks.data?.find((x) => x.id === openRow.taskId) ?? null) : null;

  const columns = useMemo<ColumnDef<DelayReport>[]>(() => {
    const taskOf = (r: DelayReport) => tasks.data?.find((x) => x.id === r.taskId);
    return [
      k.code(t('projects.delay.project'), (r) => projectCode(r.projectId), 'project'),
      k.code(t('projects.plan.task'), (r) => r.taskCode ?? '', 'task'),
      k.label(
        'cause',
        t('projects.delay.cause'),
        (r) => r.cause ?? '',
        (r) => (r.cause ? delayCause(r.cause) : '—')
      ),
      k.text('reason', t('projects.delay.reason'), (r) => f.l(r.reason), true),
      k.text('owner', t('projects.delay.owner'), (r) => f.l(employeeById(r.ownerId)?.name)),
      k.text('action', t('projects.delay.action'), (r) => f.l(r.correctiveAction)),
      k.date('targetDate', t('projects.delay.targetDate'), (r) => r.targetDate),
      k.text('late', t('projects.plan.variance'), (r) => variance(r.lateDays)),
      {
        id: 'status',
        accessorFn: (r) => r.status,
        header: t('projects.delay.status'),
        meta: {
          label: t('projects.delay.status'),
          exportValue: (r) => (r.status === 'unrecorded' ? t('projects.delay.unrecorded') : t(`status.${r.status}`))
        },
        cell: ({ row }) =>
          row.original.status === 'unrecorded' ? (
            <Badge tone="warning" dot>
              {t('projects.delay.unrecorded')}
            </Badge>
          ) : (
            <StatusBadge status={row.original.status} />
          )
      },
      k.label(
        'escalation',
        t('projects.delay.escalation'),
        (r) => r.escalation,
        (r) => t(`projects.delay.levels.${r.escalation}`)
      ),
      {
        id: 'links',
        header: t('projects.plan.links'),
        enableSorting: false,
        meta: { label: t('projects.plan.links') },
        cell: ({ row }) => {
          const mr = materialRequests.find((m) => m.id === row.original.materialRequestId);
          const po = purchaseOrders.find((p) => p.id === row.original.purchaseOrderId);
          return (
            <span className="flex flex-wrap gap-1.5">
              {mr && (
                <Link to="/technical/material-requests" className="font-mono text-xs text-accent hover:underline">
                  {mr.code}
                </Link>
              )}
              {po && (
                <Link
                  to="/procurement/orders"
                  search={{ po: po.code }}
                  className="font-mono text-xs text-accent hover:underline"
                >
                  {po.code}
                </Link>
              )}
            </span>
          );
        }
      },
      k.date('escalatedAt', t('projects.delay.escalated'), (r) => r.escalatedAt),
      k.actions((r) => {
        const task = taskOf(r);
        if (!task) return null;
        return (
          <Button
            size="xs"
            variant="ghost"
            icon={<PencilIcon />}
            disabledReason={canEdit ? undefined : t('common.noPermission')}
            onClick={() => setEditing(task)}
          >
            {r.recordId ? t('projects.delay.edit') : t('projects.delay.create')}
          </Button>
        );
      })
    ];
  }, [k, f, t, employeeById, projectCode, tasks.data, materialRequests, purchaseOrders, variance, canEdit, delayCause]);

  if (!rows.length && !delays.isLoading && !delays.isError) return null;
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t('projects.delay.title')} subtitle={t('projects.delay.subtitle')} />
      <DataTable<DelayReport>
        flush
        data={rows}
        columns={columns}
        getRowId={(r) => r.taskId}
        isLoading={delays.isLoading}
        isError={delays.isError}
        onRetry={() => void delays.refetch()}
        exportName="delay-report"
        exportTitle={t('projects.delay.title')}
        onRowClick={(r) => setOpen(r.taskId)}
      />
      <TaskPlanDetails
        task={openTask}
        report={openRow}
        onClose={() => setOpen(null)}
        onRecordDelay={(task) => {
          setOpen(null);
          setEditing(task);
        }}
      />
      <DelayRecordDialog task={editing} onClose={() => setEditing(undefined)} />
    </Card>
  );
}
