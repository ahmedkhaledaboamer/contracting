import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { SystemId } from '../../../types/domain';
import type { Ticket, TicketNoteKind } from '../../../types/backoffice';
import type { TicketPriority } from '../../../types/records';
import { systems } from '../../../config/systems';
import { FormDialog } from '../../../components/ui/FormDialog';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { useDevices } from '../../backoffice/api';
import { serviceRepository } from '../repository';
import { ticketCommentSchema, ticketEditSchema, visitReportSchema } from '../schemas';

const priorities: TicketPriority[] = ['low', 'medium', 'high', 'critical'];

/** Corrects subject, description, system and device of an open ticket; the Maintenance Manager also sets priority. */
export function TicketEditDialog({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const devices = useDevices();
  const save = useCommand(serviceRepository.updateTicket, undefined, { editing: ticket?.id });
  const isManager = role === 'maintenanceManager';
  // Only the client's own installed devices can be linked.
  const own = (devices.data ?? []).filter((d) => !ticket?.projectId || d.projectId === ticket.projectId);
  return (
    <FormDialog
      key={ticket?.id ?? 'ticket-none'}
      open={ticket !== null}
      onClose={onClose}
      title={ticket ? t('svc.ticketEdit.title', { code: ticket.code }) : ''}
      description={t('svc.ticketEdit.hint')}
      submitLabel={t('common.save')}
      busy={save.isPending}
      schema={ticketEditSchema}
      serverError={save.error}
      initial={
        ticket
          ? {
              subject: f.l(ticket.subject),
              description: ticket.description ? f.l(ticket.description) : '',
              system: ticket.system,
              serial: ticket.serial ?? '',
              priority: ticket.priority
            }
          : undefined
      }
      fields={[
        { name: 'subject', label: t('svc.col.subject'), required: true, full: true },
        {
          name: 'description',
          label: t('svc.ticketEdit.description'),
          type: 'textarea',
          full: true,
          placeholder: t('svc.ticketEdit.descriptionPlaceholder')
        },
        {
          name: 'system',
          label: t('materials.col.system'),
          type: 'select',
          required: true,
          options: systems.map((s) => ({ value: s.id, label: f.l(s.label) }))
        },
        {
          name: 'serial',
          label: t('svc.device.label'),
          type: 'select',
          hint: t('svc.device.hint'),
          options: [
            { value: '', label: t('svc.device.none') },
            ...own.map((d) => ({ value: d.serial, label: `${d.serial} · ${d.model}` }))
          ]
        },
        ...(isManager
          ? [
              {
                name: 'priority',
                label: t('design.col.priority'),
                type: 'select' as const,
                options: priorities.map((p) => ({ value: p, label: t(`status.${p}`) }))
              }
            ]
          : [])
      ]}
      onSubmit={(v) =>
        ticket &&
        save.mutate(
          {
            id: ticket.id,
            subject: { en: v.subject, ar: v.subject },
            description: v.description ? { en: v.description, ar: v.description } : undefined,
            system: v.system as SystemId,
            serial: v.serial || undefined,
            priority: isManager && v.priority ? (v.priority as TicketPriority) : undefined
          },
          {
            onSuccess: (x) => {
              toast.success(t('svc.ticketEdit.saved', { code: x.code }));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** A comment, or the technician's visit report (findings, work done, parts used). */
export function TicketNoteDialog({
  ticket,
  kind,
  onClose
}: {
  ticket: Ticket | null;
  kind: TicketNoteKind;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const add = useCommand(serviceRepository.addTicketNote);
  const visit = kind === 'visit';
  const done = {
    onSuccess: () => {
      toast.success(t(visit ? 'svc.notes.visitAdded' : 'svc.notes.added'));
      onClose();
    },
    onError: (error: unknown) => toast.error(errorText(t, error))
  };
  const common = {
    open: ticket !== null,
    onClose,
    busy: add.isPending,
    serverError: add.error,
    submitLabel: t('common.save'),
    // UX-01: a report written on site survives a lost signal.
    draft: ticket ? `${kind}-${ticket.id}` : undefined
  };
  return visit ? (
    <FormDialog
      {...common}
      title={ticket ? t('svc.notes.visitTitle', { code: ticket.code }) : ''}
      description={t('svc.notes.visitHint')}
      schema={visitReportSchema}
      fields={[
        { name: 'text', label: t('svc.notes.findings'), type: 'textarea', required: true, full: true },
        { name: 'workDone', label: t('svc.notes.workDone'), type: 'textarea', required: true, full: true },
        { name: 'partsUsed', label: t('svc.notes.partsUsed'), full: true, placeholder: t('svc.notes.partsHint') }
      ]}
      onSubmit={(v) => ticket && add.mutate({ id: ticket.id, kind: 'visit', ...v }, done)}
    />
  ) : (
    <FormDialog
      {...common}
      title={ticket ? t('svc.notes.commentTitle', { code: ticket.code }) : ''}
      schema={ticketCommentSchema}
      fields={[{ name: 'text', label: t('svc.notes.text'), type: 'textarea', required: true, full: true }]}
      onSubmit={(v) => ticket && add.mutate({ id: ticket.id, kind: 'comment', text: v.text }, done)}
    />
  );
}
