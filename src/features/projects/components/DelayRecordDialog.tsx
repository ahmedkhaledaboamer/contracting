import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { delayStatuses, type DelayRecord, type TechTask } from '../../../types/operations';
import { daysFromNow } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import {
  useEmployeeList,
  useMaterialRequestList,
  useProjectById,
  usePurchaseOrderList
} from '../../../hooks/useLookups';
import { useListOptions } from '../../../hooks/useFixedLists';
import { FormDialog } from '../../../components/ui/FormDialog';
import { projectsRepository } from '../repository';
import { delayRecordSchema } from '../schemas';

interface DelayRecordDialogProps {
  task?: TechTask;
  record?: DelayRecord;
  onClose: () => void;
}

/** Creates or edits the delay record of a late task. Open while `task` is set. */
export function DelayRecordDialog({ task, record, onClose }: DelayRecordDialogProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const projectById = useProjectById();
  const employees = useEmployeeList();
  const materialRequests = useMaterialRequestList();
  const purchaseOrders = usePurchaseOrderList();
  const save = useCommand(projectsRepository.setDelayRecord);
  const project = task ? projectById(task.projectId) : undefined;
  const existing = record ?? project?.delayRecords?.find((r) => r.taskId === task?.id);
  // Active causes from Settings › Fixed lists, plus the record's own cause if it was switched off since.
  const causeOptions = useListOptions('delayCauses', existing?.cause);
  const owners = employees.filter((e) => e.dept === 'projects' || e.dept === 'technical');
  const none = { value: '', label: t('projects.delay.noLink') };

  return (
    <FormDialog
      schema={delayRecordSchema}
      serverError={save.error}
      open={Boolean(task)}
      onClose={onClose}
      size="lg"
      title={existing ? t('projects.delay.edit') : t('projects.delay.create')}
      description={task ? `${task.code} · ${f.l(task.title)}` : undefined}
      submitLabel={t('common.save')}
      busy={save.isPending}
      initial={{
        cause: existing?.cause ?? 'materialShortage',
        detail: existing ? f.l(existing.detail) : '',
        ownerId: existing?.ownerId ?? project?.pmId ?? '',
        correctiveAction: existing ? f.l(existing.correctiveAction) : '',
        targetDate: (existing?.targetDate ?? daysFromNow(3)).slice(0, 10),
        status: existing?.status ?? 'open',
        materialRequestId: existing?.materialRequestId ?? task?.materialRequestId ?? '',
        purchaseOrderId: existing?.purchaseOrderId ?? task?.purchaseOrderId ?? ''
      }}
      fields={[
        {
          name: 'cause',
          label: t('projects.delay.cause'),
          type: 'select',
          required: true,
          options: causeOptions
        },
        {
          name: 'status',
          label: t('projects.delay.status'),
          type: 'select',
          required: true,
          options: delayStatuses.map((s) => ({ value: s, label: t(`status.${s}`) }))
        },
        { name: 'detail', label: t('projects.delay.detail'), type: 'textarea', required: true, full: true },
        {
          name: 'ownerId',
          label: t('projects.delay.owner'),
          type: 'select',
          required: true,
          options: owners.map((e) => ({ value: e.id, label: f.l(e.name) }))
        },
        { name: 'targetDate', label: t('projects.delay.targetDate'), type: 'date', required: true },
        { name: 'correctiveAction', label: t('projects.delay.action'), type: 'textarea', required: true, full: true },
        {
          name: 'materialRequestId',
          label: t('projects.delay.materialRequest'),
          type: 'select',
          options: [
            none,
            ...materialRequests
              .filter((m) => m.projectId === task?.projectId)
              .map((m) => ({ value: m.id, label: m.code }))
          ]
        },
        {
          name: 'purchaseOrderId',
          label: t('projects.delay.purchaseOrder'),
          type: 'select',
          options: [
            none,
            ...purchaseOrders
              .filter((p) => p.projectId === task?.projectId)
              .map((p) => ({ value: p.id, label: p.code }))
          ]
        }
      ]}
      onSubmit={(v) => {
        if (!task) return;
        save.mutate(
          {
            id: task.projectId,
            taskId: task.id,
            ...v,
            targetDate: new Date(v.targetDate).toISOString(),
            materialRequestId: v.materialRequestId || undefined,
            purchaseOrderId: v.purchaseOrderId || undefined
          },
          {
            onSuccess: () => {
              toast.success(t('common.updated'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        );
      }}
    />
  );
}
