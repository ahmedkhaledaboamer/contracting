import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { TriangleAlertIcon } from 'lucide-react';
import type { ColumnDef } from '../../../lib/table';
import type { TechTask } from '../../../types/operations';
import { usePermission } from '../../../hooks/usePermission';
import { useColumnKit } from '../../../hooks/useColumnKit';
import {
  useMaterialRequestList,
  useProjectById,
  useProjectCode,
  usePurchaseOrderList,
  usePurchaseRequestList
} from '../../../hooks/useLookups';
import { mayCall } from '../../../lib/accessPolicy';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { cn } from '../../../lib/cn';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { DataTable } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useTasks } from '../../operations/api';
import { finishVariance, plannedFinishOf, startVariance } from '../delays';
import { DelayRecordDialog } from './DelayRecordDialog';
import { useVarianceText } from '../useVarianceText';
import { useOpenRecord } from '../useOpenRecord';
import { TaskPlanDetails } from './TaskPlanDetails';

/**
 * Planned against actual dates per task, with the variance in days, the linked MR / PR / PO and the delay record.
 * Clicking a row sets `?open=<task id>`. With `ownDetails` (the default inside a project) this table shows the task's
 * plan details itself; the task list page that embeds it (`showProject`) opens the task with its own details dialog.
 */
export function PlannedVsActualTable({
  tasks,
  showProject = false,
  ownDetails = !showProject,
  isLoading,
  isError,
  onRetry
}: {
  tasks: TechTask[];
  showProject?: boolean;
  ownDetails?: boolean;
  /** The task list is still loading, or failed: the table says so instead of "no tasks". */
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const opened = useOpenRecord(tasks);
  const k = useColumnKit<TechTask>();
  const f = useFormat();
  const { role } = usePermission();
  const projectCode = useProjectCode();
  const projectById = useProjectById();
  const materialRequests = useMaterialRequestList();
  const purchaseRequests = usePurchaseRequestList();
  const purchaseOrders = usePurchaseOrderList();
  const variance = useVarianceText();
  const [editing, setEditing] = useState<TechTask>();
  const canRecord = mayCall(role, 'projects', 'setDelayRecord', false);
  const now = useMemo(() => new Date(currentTime()), []);

  const columns = useMemo<ColumnDef<TechTask>[]>(() => {
    const recordOf = (x: TechTask) => projectById(x.projectId)?.delayRecords?.find((r) => r.taskId === x.id);
    const links = (x: TechTask) =>
      [
        { code: materialRequests.find((m) => m.id === x.materialRequestId)?.code, to: '/technical/material-requests' },
        { code: purchaseRequests.find((p) => p.id === x.purchaseRequestId)?.code, to: '/procurement/requests' },
        { code: purchaseOrders.find((p) => p.id === x.purchaseOrderId)?.code, to: '/procurement/orders', po: true }
      ].filter((l): l is { code: string; to: string; po?: boolean } => Boolean(l.code));
    return [
      k.code(t('projects.plan.code'), (x) => x.code),
      k.text('title', t('tech.tasks.titleField'), (x) => f.l(x.title), true),
      ...(showProject ? [k.code(t('projects.delay.project'), (x) => projectCode(x.projectId), 'project')] : []),
      k.employee('assignee', t('tech.tasks.assignee'), (x) => x.assigneeId),
      k.date('plannedStart', t('projects.plan.plannedStart'), (x) => x.plannedStart),
      k.date('plannedFinish', t('projects.plan.plannedFinish'), (x) => plannedFinishOf(x)),
      k.date('actualStart', t('projects.plan.actualStart'), (x) => x.actualStart),
      k.date('actualFinish', t('projects.plan.actualFinish'), (x) => x.actualFinish),
      {
        id: 'startVariance',
        accessorFn: (x) => startVariance(x) ?? 0,
        header: t('projects.plan.startVariance'),
        meta: { label: t('projects.plan.startVariance'), exportValue: (x) => startVariance(x) ?? '' },
        cell: ({ row }) => <span className="text-fg-muted">{variance(startVariance(row.original))}</span>
      },
      {
        id: 'variance',
        accessorFn: (x) => finishVariance(x, now) ?? 0,
        header: t('projects.plan.variance'),
        meta: { label: t('projects.plan.variance'), exportValue: (x) => finishVariance(x, now) ?? '' },
        cell: ({ row }) => {
          const days = finishVariance(row.original, now);
          return (
            <span
              className={cn(
                'tabular-nums',
                days && days > 0 ? 'font-medium text-danger' : days && days < 0 ? 'text-success' : 'text-fg-muted'
              )}
            >
              {variance(days)}
            </span>
          );
        }
      },
      {
        id: 'links',
        header: t('projects.plan.links'),
        enableSorting: false,
        meta: {
          label: t('projects.plan.links'),
          exportValue: (x) =>
            links(x)
              .map((l) => l.code)
              .join(', ')
        },
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1.5">
            {links(row.original).map((l) => (
              <Link
                key={l.code}
                to={l.to}
                search={l.po ? { po: l.code } : undefined}
                className="font-mono text-xs text-accent hover:underline"
              >
                {l.code}
              </Link>
            ))}
          </span>
        )
      },
      k.actions((x) => {
        const record = recordOf(x);
        const late = (finishVariance(x, now) ?? 0) > 0;
        if (!record && !late) return null;
        return (
          <span className="flex items-center gap-2">
            {record && <StatusBadge status={record.status} />}
            <Button
              size="xs"
              variant="ghost"
              icon={<TriangleAlertIcon />}
              disabledReason={canRecord ? undefined : t('common.noPermission')}
              onClick={() => setEditing(x)}
            >
              {record ? t('projects.delay.edit') : t('projects.delay.create')}
            </Button>
          </span>
        );
      })
    ];
  }, [
    k,
    t,
    f,
    showProject,
    projectCode,
    projectById,
    materialRequests,
    purchaseRequests,
    purchaseOrders,
    variance,
    canRecord,
    now
  ]);

  return (
    <>
      <DataTable<TechTask>
        flush
        data={tasks}
        columns={columns}
        getRowId={(x) => x.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        exportName="planned-vs-actual"
        exportTitle={t('projects.plan.title')}
        onRowClick={opened.open}
      />
      {ownDetails && (
        <TaskPlanDetails
          task={opened.record}
          onClose={opened.close}
          onRecordDelay={(task) => {
            opened.close();
            setEditing(task);
          }}
        />
      )}
      <DelayRecordDialog task={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}

/** The project's tasks, planned against actual. */
export function PlannedVsActualCard({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, isError, refetch } = useTasks();
  const tasks = useMemo(() => (data ?? []).filter((x) => x.projectId === projectId), [data, projectId]);
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t('projects.plan.title')} subtitle={t('projects.plan.subtitle')} />
      <PlannedVsActualTable tasks={tasks} isLoading={isLoading} isError={isError} onRetry={() => void refetch()} />
    </Card>
  );
}
