import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../../lib/table';
import { PencilLineIcon, Trash2Icon, CheckIcon, PlusIcon, GraduationCapIcon } from 'lucide-react';
import type { TrainingRecord } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { useColumnKit } from '../../../../hooks/useColumnKit';
import { useFormat } from '../../../../lib/format';
import { Button } from '../../../../components/ui/Button';
import { DataTable } from '../../../../components/ui/DataTable';
import { EmptyState } from '../../../../components/ui/EmptyState';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { useTraining } from '../../../backoffice/api';
import { page } from '../../../../lib/layout';
import { useCommand } from '../../../../lib/api/useCommand';
import { hrRepository } from '../../repository';
import { useEmployeeName } from '../../../../hooks/useLookups';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { errorText } from '../../../../lib/api/errorText';
import { RecordDetails } from '../../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../../components/ui/StatusBadge';
import { useOpenRecord } from '../../../../hooks/useOpenRecord';
import { TrainingDialog, TrainingEditDialog } from '../../components/HrForms';
import { useHrWrite, byId, employeeLink } from './shared';

export function TrainingPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = usePermission();
  const k = useColumnKit<TrainingRecord>();
  const { data, isLoading, isError, refetch } = useTraining();
  const done = useCommand(hrRepository.completeTraining, (id: string) => ({ id }));
  const remove = useCommand(hrRepository.deleteTraining, (id: string) => ({ id }));
  const hrWrite = useHrWrite();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TrainingRecord | null>(null);
  const [deleting, setDeleting] = useState<TrainingRecord | null>(null);
  const editBlocked = hrWrite('updateTraining') ? undefined : t('hr.onlyHrManager');
  const name = useEmployeeName();
  const { record: viewing, open, close } = useOpenRecord(data, byId);

  const columns = useMemo<ColumnDef<TrainingRecord>[]>(
    () => [
      k.employee('employee', t('hr.col.employee'), (r) => r.employeeId),
      k.text('course', t('hr.tr.course'), (r) => f.l(r.course), true),
      k.text('provider', t('hr.tr.provider'), (r) => r.provider),
      k.date('date', t('hr.tr.date'), (r) => r.date),
      k.number('hours', t('hr.tr.hours'), (r) => r.hours),
      k.status('status', t('finance.inv.status'), (r) => r.status),
      k.actions((r) =>
        r.status === 'planned' ? (
          <div className="flex justify-end gap-1">
            <Button
              size="xs"
              variant="ghost"
              icon={<PencilLineIcon />}
              disabledReason={editBlocked}
              onClick={() => setEditing(r)}
            >
              {t('hr.trn.edit')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<Trash2Icon />}
              disabledReason={editBlocked}
              onClick={() => setDeleting(r)}
            >
              {t('hr.trn.delete')}
            </Button>
            <Button
              size="xs"
              icon={<CheckIcon />}
              disabledReason={hrWrite('completeTraining') ? undefined : t('hr.onlyHrManager')}
              loading={done.pendingInputs.includes(r.id)}
              onClick={() =>
                done.mutate(r.id, {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (error) => toast.error(errorText(t, error))
                })
              }
            >
              {t('hr.tr.complete')}
            </Button>
          </div>
        ) : null
      )
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t]
  );

  return (
    <div className={page}>
      <PageHeader
        title={t('hr.tr.title')}
        description={t('hr.tr.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            disabledReason={hrWrite('addTraining') ? undefined : t('hr.onlyHrManager')}
            onClick={() => setAdding(true)}
          >
            {t('hr.trn.add')}
          </Button>
        }
      />
      <DataTable<TrainingRecord>
        data={data ?? []}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        importEntity="trainingRecords"
        exportName="training"
        exportTitle={t('hr.tr.title')}
        canExport={can('hr', 'export')}
        searchPlaceholder={t('hr.tr.search')}
        onRowClick={open}
        filters={[
          {
            columnId: 'status',
            label: t('finance.inv.status'),
            options: ['planned', 'completed'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          }
        ]}
        emptyState={<EmptyState icon={GraduationCapIcon} title={t('hr.tr.emptyTitle')} />}
      />
      <RecordDetails
        open={viewing !== null}
        onClose={close}
        title={viewing ? `${f.l(viewing.course)} · ${name(viewing.employeeId, f.l) || viewing.employeeId}` : ''}
        subtitle={viewing && <StatusBadge status={viewing.status} />}
        fields={
          viewing
            ? [
                { label: t('hr.col.employee'), value: name(viewing.employeeId, f.l) || viewing.employeeId },
                { label: t('hr.tr.course'), value: f.l(viewing.course) },
                { label: t('hr.tr.provider'), value: viewing.provider },
                { label: t('hr.tr.date'), value: f.date(viewing.date) },
                { label: t('hr.tr.hours'), value: f.number(viewing.hours) }
              ]
            : []
        }
        links={viewing ? [employeeLink(viewing.employeeId, name(viewing.employeeId, f.l) || viewing.employeeId)] : []}
        actions={
          viewing?.status === 'planned' && (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2Icon />}
                disabledReason={editBlocked}
                onClick={() => {
                  setDeleting(viewing);
                  close();
                }}
              >
                {t('hr.trn.delete')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<PencilLineIcon />}
                disabledReason={editBlocked}
                onClick={() => {
                  setEditing(viewing);
                  close();
                }}
              >
                {t('hr.trn.edit')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<CheckIcon />}
                disabledReason={hrWrite('completeTraining') ? undefined : t('hr.onlyHrManager')}
                loading={done.pendingInputs.includes(viewing.id)}
                onClick={() =>
                  done.mutate(viewing.id, {
                    onSuccess: () => toast.success(t('common.updated')),
                    onError: (error) => toast.error(errorText(t, error))
                  })
                }
              >
                {t('hr.tr.complete')}
              </Button>
            </>
          )
        }
      />
      <TrainingDialog open={adding} onClose={() => setAdding(false)} />
      <TrainingEditDialog training={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('hr.trn.deleteTitle')}
        description={t('hr.trn.deleteBody', { course: deleting ? f.l(deleting.course) : '' })}
        confirmLabel={t('hr.trn.delete')}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(t('hr.trn.deleted'));
              setDeleting(null);
            },
            onError: (error) => toast.error(errorText(t, error))
          })
        }
      />
    </div>
  );
}
