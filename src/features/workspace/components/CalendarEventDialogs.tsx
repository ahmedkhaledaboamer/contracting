import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PencilLineIcon, Trash2Icon } from 'lucide-react';
import { calendarEventTypes, type CalendarEvent } from '../../../types/records';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { usePermission } from '../../../hooks/usePermission';
import { useEmployeeById, useEmployeeList } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { calendarEventKeys } from '../../../lib/api/queryKeys';
import { useCommand, useList } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { workspaceRepository } from '../repository';
import { calendarEventSchema } from '../schemas';

interface Props {
  /** The event to show, by id; null when none is open. */
  openId: string | null;
  onCloseOpen: () => void;
  creating: boolean;
  onCloseCreate: () => void;
}

/** Staff calendar events: the event card (edit / delete for its creator, CEO or GM) and the create / edit form. */
export function CalendarEventDialogs({ openId, onCloseOpen, creating, onCloseCreate }: Props) {
  const { t } = useTranslation();
  const f = useFormat();
  const { user, role } = usePermission();
  const employees = useEmployeeList();
  const employeeById = useEmployeeById();
  const { data } = useList(calendarEventKeys.list(), workspaceRepository.listEvents);
  const create = useCommand(workspaceRepository.createEvent);
  const update = useCommand(workspaceRepository.updateEvent);
  const remove = useCommand(workspaceRepository.deleteEvent);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState<CalendarEvent | null>(null);
  const opened = openId ? (data ?? []).find((e) => e.id === openId || e.code === openId) : undefined;
  const missing = Boolean(openId && data && !opened);
  useEffect(() => {
    if (!missing) return;
    toast.error(t('records.notFound'), { id: 'record-not-found' });
    onCloseOpen();
  }, [missing, onCloseOpen, t]);
  const mayChange = (e: CalendarEvent) => e.createdBy === user.id || role === 'ceo' || role === 'gm';
  const typeLabel = (type: string) => t(`calendar.event.types.${type}`);
  const formOpen = creating || editing !== null;
  const closeForm = () => (editing ? setEditing(null) : onCloseCreate());
  const busy = create.isPending || update.isPending;
  const when = (e: CalendarEvent) =>
    e.start
      ? `${f.date(e.date)} · ${e.start}${e.end ? `–${e.end}` : ''}`
      : `${f.date(e.date)} · ${t('calendar.allDay')}`;

  return (
    <>
      <Dialog
        open={opened !== undefined && editing === null && deleting === null}
        onClose={onCloseOpen}
        title={opened?.title ?? ''}
        description={opened ? `${opened.code} · ${typeLabel(opened.type)}` : undefined}
        footer={
          opened && (
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2Icon />}
                disabledReason={mayChange(opened) ? undefined : t('calendar.event.ownerOnly')}
                onClick={() => setDeleting(opened)}
              >
                {t('calendar.event.delete')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<PencilLineIcon />}
                disabledReason={mayChange(opened) ? undefined : t('calendar.event.ownerOnly')}
                onClick={() => setEditing(opened)}
              >
                {t('calendar.event.edit')}
              </Button>
            </>
          )
        }
      >
        {opened && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
            <div>
              <dt className="text-xs text-fg-subtle">{t('calendar.event.when')}</dt>
              <dd className="font-medium">{when(opened)}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t('calendar.event.createdBy')}</dt>
              <dd>{f.l(employeeById(opened.createdBy)?.name)}</dd>
            </div>
            {opened.location && (
              <div className="col-span-2">
                <dt className="text-xs text-fg-subtle">{t('calendar.event.location')}</dt>
                <dd>{opened.location}</dd>
              </div>
            )}
            <div className="col-span-2">
              <dt className="text-xs text-fg-subtle">{t('calendar.event.attendees')}</dt>
              <dd>
                {opened.attendeeIds.length
                  ? opened.attendeeIds.map((id) => f.l(employeeById(id)?.name)).join(t('calendar.event.separator'))
                  : '—'}
              </dd>
            </div>
            {opened.notes && (
              <div className="col-span-2">
                <dt className="text-xs text-fg-subtle">{t('calendar.event.notes')}</dt>
                <dd className="whitespace-pre-line">{opened.notes}</dd>
              </div>
            )}
          </dl>
        )}
      </Dialog>

      <FormDialog
        key={formOpen ? `event-${editing?.id ?? 'new'}` : 'closed'}
        schema={calendarEventSchema}
        serverError={editing ? update.error : create.error}
        open={formOpen}
        onClose={closeForm}
        size="lg"
        title={editing ? t('calendar.event.editTitle') : t('calendar.event.new')}
        description={editing?.code ?? t('calendar.event.hint')}
        submitLabel={editing ? t('common.save') : t('common.add')}
        busy={busy}
        initial={
          editing
            ? {
                title: editing.title,
                type: editing.type,
                date: editing.date,
                start: editing.start ?? '',
                end: editing.end ?? '',
                location: editing.location ?? '',
                attendeeIds: editing.attendeeIds,
                notes: editing.notes ?? ''
              }
            : { date: new Date().toISOString().slice(0, 10), type: 'meeting' }
        }
        fields={[
          { name: 'title', label: t('calendar.event.title'), required: true, full: true },
          {
            name: 'type',
            label: t('calendar.event.type'),
            type: 'select',
            required: true,
            options: calendarEventTypes.map((v) => ({ value: v, label: typeLabel(v) }))
          },
          { name: 'date', label: t('calendar.event.date'), type: 'date', required: true },
          { name: 'start', label: t('calendar.event.start'), placeholder: '09:30', hint: t('calendar.event.timeHint') },
          { name: 'end', label: t('calendar.event.end'), placeholder: '10:30' },
          { name: 'location', label: t('calendar.event.location'), full: true },
          {
            name: 'attendeeIds',
            label: t('calendar.event.attendees'),
            type: 'multiselect',
            full: true,
            hint: t('calendar.event.attendeesHint'),
            options: employees.filter((e) => e.id !== user.id).map((e) => ({ value: e.id, label: f.l(e.name) }))
          },
          { name: 'notes', label: t('calendar.event.notes'), type: 'textarea' }
        ]}
        onSubmit={(v) => {
          const input = {
            title: v.title,
            type: v.type,
            date: v.date.slice(0, 10),
            start: v.start || undefined,
            end: v.end || undefined,
            location: v.location || undefined,
            attendeeIds: v.attendeeIds,
            notes: v.notes || undefined
          };
          const handlers = {
            onSuccess: () => {
              toast.success(editing ? t('common.updated') : t('calendar.event.created'));
              closeForm();
            },
            onError: (error: unknown) => toast.error(errorText(t, error))
          };
          if (editing) update.mutate({ id: editing.id, ...input }, handlers);
          else create.mutate(input, handlers);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('calendar.event.deleteTitle', { title: deleting?.title ?? '' })}
        description={t('calendar.event.deleteBody')}
        confirmLabel={t('calendar.event.delete')}
        onConfirm={() =>
          deleting &&
          remove.mutate(
            { id: deleting.id },
            {
              onSuccess: () => {
                toast.success(t('calendar.event.deleted'));
                setDeleting(null);
                onCloseOpen();
              },
              onError: (error) => toast.error(errorText(t, error))
            }
          )
        }
      />
    </>
  );
}
