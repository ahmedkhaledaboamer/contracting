import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { ColumnDef } from '../../../lib/table';
import { CheckIcon, PencilLineIcon, PhoneCallIcon, PlusIcon } from 'lucide-react';
import type { FollowUp } from '../../../types/records';

import { usePermission } from '../../../hooks/usePermission';
import { useDataScope } from '../../../hooks/useDataScope';
import { useColumnKit } from '../../../hooks/useColumnKit';
import { useFormat } from '../../../lib/format';
import { PageHeader } from '../../../components/ui/PageHeader';
import { DataTable } from '../../../components/ui/DataTable';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { StatTiles } from '../../../components/ui/StatTiles';
import { FollowUpDialog } from '../components/FollowUpDialog';
import { channels } from '../followUpChannels';
import { useCompleteFollowUps, useFollowUps } from '../recordsApi';
import { useClientById, useEmployeeById, useSalesEngineerList } from '../../../hooks/useLookups';
import { useOpenRecord, useRecordLinks } from '../../../hooks/useOpenRecord';
import { RecordDetails } from '../../../components/ui/RecordDetails';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { usePendingForm } from '../../../hooks/usePendingForm';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { salesRepository } from '../repository';
import { bulkCloseFollowUpSchema, closeFollowUpSchema, followUpChangesSchema } from '../schemas';

const followUpId = (r: FollowUp) => r.id;
const followUpKeys = (r: FollowUp) => [r.code];

export function FollowUpsPage() {
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const { can, ownDataOnly } = usePermission();
  const inScope = useDataScope();
  const k = useColumnKit<FollowUp>();
  const { data, isLoading, isError, refetch } = useFollowUps();
  const complete = useCompleteFollowUps();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<FollowUp | null>(null);
  const [closing, setClosing] = useState<FollowUp | null>(null);
  const update = useCommand(salesRepository.updateFollowUp);
  const close = useCommand(salesRepository.closeFollowUp);
  // Quick New → Follow-up opens the form here.
  usePendingForm('followUp', () => setAdding(true));
  // Pre-Sales survey tasks share the record but live on the engineer's My Work page, not in Sales follow-ups.
  const rows = useMemo(
    () => (data ?? []).filter((r) => (r.kind ?? 'followUp') === 'followUp' && inScope(r)),
    [data, inScope]
  );
  const canEdit = can('sales', 'edit');
  const details = useOpenRecord(data ? rows : undefined, followUpId, { keys: followUpKeys });
  const recordLinks = useRecordLinks();
  const employeeById = useEmployeeById();
  const clientById = useClientById();
  const noAccess = t('common.noPermission');
  const count = (s: string) => f.number(rows.filter((r) => r.status === s).length);

  /** Bulk "mark done": the open follow-ups chosen, closed together with one outcome once it is entered. */
  const [bulkClosing, setBulkClosing] = useState<{ rows: FollowUp[]; clear: () => void } | null>(null);

  const rowActions = (r: FollowUp) =>
    r.status === 'done' ? null : (
      <>
        <Button
          size="xs"
          variant="ghost"
          icon={<PencilLineIcon />}
          aria-label={t('crmForms.followUp.edit')}
          disabledReason={canEdit ? undefined : noAccess}
          onClick={() => setEditing(r)}
        />
        <Button
          size="xs"
          icon={<CheckIcon />}
          disabledReason={canEdit ? undefined : noAccess}
          onClick={() => setClosing(r)}
        >
          {t('crmForms.followUp.close')}
        </Button>
      </>
    );

  const columns = useMemo<ColumnDef<FollowUp>[]>(
    () => [
      k.code(t('followups.col.code'), (r) => r.code),
      k.client(t('followups.col.client'), (r) => r.clientId),
      k.clientPhone((r) => r.clientId),
      k.text('subject', t('followups.col.subject'), (r) => f.l(r.subject)),
      k.label(
        'channel',
        t('followups.col.channel'),
        (r) => r.channel,
        (r) => t(`followups.channel.${r.channel}`)
      ),
      k.date('due', t('followups.col.due'), (r) => r.dueDate),
      k.employee('owner', t('followups.col.owner'), (r) => r.ownerId),
      k.status('status', t('followups.col.status'), (r) => r.status),
      k.text('outcome', t('crmForms.followUp.outcome'), (r) =>
        r.outcomeNote ? `${r.outcome ?? ''} · ${r.outcomeNote}` : (r.outcome ?? '')
      ),
      k.actions(rowActions)
    ],

    // eslint-disable-next-line react-hooks/exhaustive-deps
    [k, f, t, canEdit]
  );

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title={t('followups.title')}
        description={ownDataOnly ? t('followups.subtitleOwn') : t('followups.subtitle')}
        actions={
          <Button
            variant="primary"
            size="sm"
            icon={<PlusIcon />}
            onClick={() => setAdding(true)}
            disabledReason={can('sales', 'create') ? undefined : noAccess}
          >
            {t('followups.new')}
          </Button>
        }
      />

      <StatTiles
        isLoading={isLoading}
        tiles={[
          { label: t('status.overdue'), value: count('overdue') },
          { label: t('status.pending'), value: count('pending') },
          { label: t('status.done'), value: count('done') },
          { label: t('common.total'), value: f.number(rows.length) }
        ]}
      />

      <DataTable<FollowUp>
        data={rows}
        columns={columns}
        getRowId={(r) => r.id}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => void refetch()}
        pinned={['code']}
        importEntity="followUps"
        exportName="follow-ups"
        exportTitle={t('followups.title')}
        canExport={can('sales', 'export')}
        searchPlaceholder={t('followups.search')}
        initialSorting={[{ id: 'due', desc: false }]}
        onRowClick={details.open}
        filters={[
          {
            columnId: 'status',
            label: t('followups.col.status'),
            options: ['pending', 'overdue', 'done'].map((v) => ({ value: v, label: t(`status.${v}`) }))
          },
          {
            columnId: 'channel',
            label: t('followups.col.channel'),
            options: channels.map((v) => ({ value: v, label: t(`followups.channel.${v}`) }))
          },
          ...(ownDataOnly
            ? []
            : [
                {
                  columnId: 'owner',
                  label: t('followups.col.owner'),
                  options: salesEngineers.map((e) => ({ value: e.id, label: f.l(e.name) }))
                }
              ])
        ]}
        bulkActions={(selected, clear) => {
          const open = selected.filter((s) => s.status !== 'done');
          return (
            <Button
              size="xs"
              icon={<CheckIcon />}
              disabledReason={!canEdit ? noAccess : open.length === 0 ? t('crmForms.followUp.bulkNoneOpen') : undefined}
              onClick={() => setBulkClosing({ rows: open, clear })}
            >
              {t('followups.done')}
            </Button>
          );
        }}
        emptyState={
          <EmptyState icon={PhoneCallIcon} title={t('followups.emptyTitle')} description={t('followups.emptyBody')} />
        }
      />

      <FollowUpDialog open={adding} onClose={() => setAdding(false)} />

      {details.record && (
        <RecordDetails
          open
          onClose={details.close}
          title={`${details.record.code} · ${f.l(details.record.subject)}`}
          subtitle={<StatusBadge status={details.record.status} />}
          fields={[
            { label: t('followups.col.client'), value: f.l(clientById(details.record.clientId)?.name) },
            { label: t('followups.col.owner'), value: f.l(employeeById(details.record.ownerId)?.name) },
            { label: t('followups.col.channel'), value: t(`followups.channel.${details.record.channel}`) },
            { label: t('followups.col.due'), value: f.date(details.record.dueDate) },
            ...(details.record.status === 'done'
              ? [
                  {
                    label: t('recSales.closedBy'),
                    value: details.record.closedBy
                      ? f.l(employeeById(details.record.closedBy)?.name) || details.record.closedBy
                      : t('recSales.notRecorded')
                  },
                  {
                    label: t('recSales.closedAt'),
                    value: details.record.closedAt
                      ? f.dateWith(details.record.closedAt, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })
                      : t('recSales.notRecorded')
                  }
                ]
              : []),
            ...(details.record.outcome
              ? [
                  {
                    label: t('crmForms.followUp.outcome'),
                    value: details.record.outcomeNote
                      ? `${details.record.outcome} · ${details.record.outcomeNote}`
                      : details.record.outcome,
                    full: true
                  }
                ]
              : [])
          ]}
          links={recordLinks([
            { nav: 'clients', label: t('recSales.client'), to: `/clients/${details.record.clientId}` },
            {
              nav: 'pipeline',
              label: t('recSales.deal'),
              to: details.record.dealId && `/sales/pipeline?open=${details.record.dealId}`
            }
          ])}
          actions={rowActions(details.record)}
        />
      )}

      <FormDialog
        key={`edit-${editing?.id ?? 'none'}`}
        schema={followUpChangesSchema}
        serverError={update.error}
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('crmForms.followUp.editTitle')}
        description={editing?.code}
        submitLabel={t('common.save')}
        busy={update.isPending}
        initial={{
          channel: editing?.channel ?? '',
          dueDate: editing?.dueDate.slice(0, 10) ?? '',
          subject: editing ? f.l(editing.subject) : ''
        }}
        fields={[
          {
            name: 'channel',
            label: t('followups.col.channel'),
            type: 'select',
            required: true,
            options: channels.map((c) => ({ value: c, label: t(`followups.channel.${c}`) }))
          },
          { name: 'dueDate', label: t('followups.col.due'), type: 'date', required: true },
          { name: 'subject', label: t('followups.col.subject'), required: true, full: true }
        ]}
        onSubmit={(v) =>
          editing &&
          update.mutate(
            { id: editing.id, channel: v.channel, subject: v.subject, dueDate: new Date(v.dueDate).toISOString() },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setEditing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={`close-${closing?.id ?? 'none'}`}
        schema={closeFollowUpSchema}
        serverError={close.error}
        open={closing !== null}
        onClose={() => setClosing(null)}
        title={t('crmForms.followUp.closeTitle')}
        description={closing ? `${closing.code} · ${f.l(closing.subject)}` : undefined}
        submitLabel={t('crmForms.followUp.close')}
        busy={close.isPending}
        fields={[
          {
            name: 'outcome',
            label: t('crmForms.followUp.outcome'),
            type: 'textarea',
            required: true,
            hint: t('crmForms.followUp.outcomeHint')
          }
        ]}
        onSubmit={(v) =>
          closing &&
          close.mutate(
            { id: closing.id, outcome: v.outcome },
            {
              onSuccess: () => {
                toast.success(t('crmForms.followUp.closed'));
                setClosing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />

      <FormDialog
        key={`bulk-close-${bulkClosing ? bulkClosing.rows.map((r) => r.id).join('-') : 'none'}`}
        schema={bulkCloseFollowUpSchema}
        serverError={complete.error}
        open={bulkClosing !== null}
        onClose={() => setBulkClosing(null)}
        title={t('crmForms.followUp.bulkTitle', { count: bulkClosing?.rows.length ?? 0 })}
        description={bulkClosing?.rows.map((r) => r.code).join(' · ')}
        submitLabel={t('crmForms.followUp.close')}
        busy={complete.isPending}
        fields={[
          {
            name: 'outcome',
            label: t('crmForms.followUp.outcome'),
            type: 'textarea',
            required: true,
            hint: t('crmForms.followUp.bulkOutcomeHint')
          },
          { name: 'note', label: t('crmForms.followUp.note'), type: 'textarea' }
        ]}
        onSubmit={(v) =>
          bulkClosing &&
          complete.mutate(
            { ids: bulkClosing.rows.map((r) => r.id), outcome: v.outcome, note: v.note || undefined },
            {
              onSuccess: () => {
                toast.success(t('crmForms.followUp.bulkClosed', { count: bulkClosing.rows.length }));
                bulkClosing.clear();
                setBulkClosing(null);
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </div>
  );
}
