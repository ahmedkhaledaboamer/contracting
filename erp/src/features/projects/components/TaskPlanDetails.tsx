import { useMemo } from 'react';
import { useListLabel } from '../../../hooks/useFixedLists';
import { useTranslation } from 'react-i18next';
import { TriangleAlertIcon } from 'lucide-react';
import type { TechTask } from '../../../types/operations';
import type { DelayReport } from '../../alerts/engine';
import { mayCall } from '../../../lib/accessPolicy';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import {
  useEmployeeById,
  useMaterialRequestList,
  useProjectById,
  usePurchaseOrderList,
  usePurchaseRequestList
} from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { RecordDetails, type RecordField, type RecordLink } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { finishVariance, plannedFinishOf, startVariance } from '../delays';
import { useVarianceText } from '../useVarianceText';
import { MissingRecord } from './RecordBits';

interface TaskPlanDetailsProps {
  /** The task whose plan is open, or null. */
  task: TechTask | null;
  /** True when `?open=` names a task this list does not have. */
  missing?: boolean;
  /** The delay report row, when the details open from the delay report (late days, escalation date). */
  report?: DelayReport;
  onClose: () => void;
  /** Opens the delay record form for the task. */
  onRecordDelay: (task: TechTask) => void;
}

/** A task's plan against actual dates, its delay record and the material it waits for. */
export function TaskPlanDetails({ task, missing, report, onClose, onRecordDelay }: TaskPlanDetailsProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const delayCause = useListLabel('delayCauses');
  const { role } = usePermission();
  const employeeById = useEmployeeById();
  const projectById = useProjectById();
  const materialRequests = useMaterialRequestList();
  const purchaseRequests = usePurchaseRequestList();
  const purchaseOrders = usePurchaseOrderList();
  const variance = useVarianceText();
  const now = useMemo(() => new Date(currentTime()), []);
  const canRecord = mayCall(role, 'projects', 'setDelayRecord', false);

  if (!task) return <MissingRecord open={Boolean(missing)} onClose={onClose} />;

  const project = projectById(task.projectId);
  const record = project?.delayRecords?.find((r) => r.taskId === task.id);
  const late = (finishVariance(task, now) ?? 0) > 0;
  const mr = materialRequests.find((m) => m.id === (task.materialRequestId ?? record?.materialRequestId));
  const pr = purchaseRequests.find((p) => p.id === task.purchaseRequestId);
  const po = purchaseOrders.find((p) => p.id === (task.purchaseOrderId ?? record?.purchaseOrderId));

  const fields: RecordField[] = [
    {
      label: t('projects.delay.project'),
      value: project ? `${project.code} · ${f.l(project.title)}` : '—',
      full: true
    },
    { label: t('tech.tasks.assignee'), value: f.l(employeeById(task.assigneeId)?.name) },
    { label: t('projects.plan.plannedStart'), value: task.plannedStart ? f.date(task.plannedStart) : '—' },
    { label: t('projects.plan.plannedFinish'), value: f.date(plannedFinishOf(task)) },
    { label: t('projects.plan.actualStart'), value: task.actualStart ? f.date(task.actualStart) : '—' },
    { label: t('projects.plan.actualFinish'), value: task.actualFinish ? f.date(task.actualFinish) : '—' },
    { label: t('projects.plan.startVariance'), value: variance(startVariance(task)) },
    { label: t('projects.plan.variance'), value: variance(report?.lateDays ?? finishVariance(task, now)) }
  ];
  if (record || report) {
    const cause = record?.cause ?? report?.cause;
    const targetDate = record?.targetDate ?? report?.targetDate;
    fields.push(
      {
        label: t('projects.delay.status'),
        value:
          (record?.status ?? report?.status) === 'unrecorded' || !(record?.status ?? report?.status) ? (
            t('projects.delay.unrecorded')
          ) : (
            <StatusBadge status={(record?.status ?? report?.status) as string} />
          )
      },
      { label: t('projects.delay.cause'), value: cause ? delayCause(cause) : '—' },
      {
        label: t('projects.delay.reason'),
        value: f.l(record?.detail ?? report?.reason),
        full: true
      },
      { label: t('projects.delay.owner'), value: f.l(employeeById(record?.ownerId ?? report?.ownerId ?? '')?.name) },
      {
        label: t('projects.delay.targetDate'),
        value: targetDate ? f.date(targetDate) : '—'
      },
      {
        label: t('projects.delay.action'),
        value: f.l(record?.correctiveAction ?? report?.correctiveAction),
        full: true
      },
      {
        label: t('projects.delay.escalation'),
        value: t(`projects.delay.levels.${record?.escalation ?? report?.escalation ?? 'projectManager'}`)
      },
      ...(report?.escalatedAt ? [{ label: t('projects.delay.escalated'), value: f.date(report.escalatedAt) }] : [])
    );
  }

  const links: RecordLink[] = [
    { label: `${t('projects.plan.task')} ${task.code}`, to: `/technical/tasks?open=${task.id}` },
    ...(project ? [{ label: project.code, to: `/projects/${project.id}?tab=schedule` }] : []),
    ...(mr ? [{ label: mr.code, to: `/technical/material-requests?open=${mr.id}` }] : []),
    ...(pr ? [{ label: pr.code, to: `/procurement/requests?pr=${pr.id}` }] : []),
    ...(po ? [{ label: po.code, to: `/procurement/orders?po=${po.id}` }] : [])
  ];

  return (
    <RecordDetails
      open
      onClose={onClose}
      title={`${task.code} · ${f.l(task.title)}`}
      subtitle={<StatusBadge status={task.status} />}
      fields={fields}
      links={links}
      actions={
        record || late ? (
          <Button
            size="sm"
            icon={<TriangleAlertIcon />}
            disabledReason={canRecord ? undefined : t('common.noPermission')}
            onClick={() => onRecordDelay(task)}
          >
            {record ? t('projects.delay.edit') : t('projects.delay.create')}
          </Button>
        ) : undefined
      }
    />
  );
}
